import AppKit
import WebKit
import ApplicationServices

final class RailContent: WKWebView {
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
}

final class RailPanel: NSPanel {
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { false }
}

final class GoldenEye: NSObject, NSApplicationDelegate, WKScriptMessageHandler, WKNavigationDelegate {
    private let checkUI = CommandLine.arguments.contains("--check-ui")
    private var demo: Bool { checkUI || CommandLine.arguments.contains("--demo") }
    private let desktop = Desktop()
    private let ax = DispatchQueue(label:"local.goldeneye.desktop",qos:.userInitiated)
    private let actions = DispatchQueue(label:"local.goldeneye.focus",qos:.userInteractive)
    private var switching = false
    private let links = Links()
    private var panel: RailPanel!
    private var web: WKWebView!
    private var status: NSStatusItem!
    private var display: NSNumber?
    private var level: Int32 = 0
    private var wide = false
    private var scanning = false
    private var rescan = false
    private var loaded = false
    private var linkWarning = ""
    private let letters = ["G","J","K","F"]
    private var summonLetter = ""
    private var summonWarning = ""
    private var fixedWarning = ""
    private var keysReady = false
    private var keyWarning: String { fixedWarning + summonWarning }
    private var queuedView: (String,Bool)?
    private var timer: Timer?
    private var last: JSON?
    private var refreshing: DispatchWorkItem?
    private var file: URL!

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.accessory)
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.add(self,name:"goldeneye")
        web = RailContent(frame:.zero,configuration:config)
        web.navigationDelegate = self
        panel = RailPanel(contentRect:NSRect(x:0,y:0,width:52,height:56),
                          styleMask:[.borderless,.nonactivatingPanel],backing:.buffered,defer:false)
        panel.isFloatingPanel = true
        panel.level = .floating
        panel.hidesOnDeactivate = false
        panel.becomesKeyOnlyIfNeeded = false
        panel.isReleasedWhenClosed = false
        panel.backgroundColor = NSColor(calibratedRed:0.06,green:0.09,blue:0.13,alpha:1)
        panel.animationBehavior = .none
        panel.collectionBehavior = [.canJoinAllSpaces,.fullScreenAuxiliary,.canJoinAllApplications,.ignoresCycle]
        panel.contentView = web
        status = NSStatusBar.system.statusItem(withLength:NSStatusItem.variableLength)
        status.button?.image = NSImage(systemSymbolName:"eye",accessibilityDescription:"GoldenEye")
        display = NSScreen.main.flatMap { screenID($0) }
        var failed: Int32 = 0
        if !checkUI {
            failed = ge_keys { number in
                DispatchQueue.main.async { (NSApp.delegate as? GoldenEye)?.hotkey(number) }
            }
            keysReady = (failed & 2) == 0
            let saved = UserDefaults.standard.string(forKey:"summonLetter") ?? "G"
            configureSummon(saved,persist:false)
        } else {
            // A failed page load or missing GUI session cannot silently pass CI.
            DispatchQueue.main.asyncAfter(deadline:.now()+45) {
                self.finishCheck(false,"Timed out waiting for the fixture UI.")
            }
        }
        for (index,name) in ["Watch","Search","Recents"].enumerated() where failed & (1 << index) != 0 {
            fixedWarning += name + " shortcut unavailable. "
        }
        rebuildMenu()
        NotificationCenter.default.addObserver(self,selector:#selector(changedScreen),
            name:NSApplication.didChangeScreenParametersNotification,object:nil)
        let nc = NSWorkspace.shared.notificationCenter
        nc.addObserver(self,selector:#selector(spaceChanged),name:NSWorkspace.activeSpaceDidChangeNotification,object:nil)
        if !demo {
            nc.addObserver(self,selector:#selector(activated),name:NSWorkspace.didActivateApplicationNotification,object:nil)
            links.changed = { [weak self] in self?.browserChanged() }
            if !links.start() { linkWarning = "Chrome link unavailable. Check for a second GoldenEye process or a long home path." }
            timer = Timer.scheduledTimer(withTimeInterval:6,repeats:true) { [weak self] _ in self?.refresh() }
        }
        file = Bundle.main.resourceURL!.appendingPathComponent("Rail/index.html")
        place()
        web.loadFileURL(file,allowingReadAccessTo:file.deletingLastPathComponent())
        panel.orderFrontRegardless()
    }
    private func finishCheck(_ passed: Bool,_ message: String) {
        guard checkUI else {return}
        let line = (passed ? "PASS " : "FAIL ") + message + "\n"
        FileHandle.standardOutput.write(Data(line.utf8))
        exit(passed ? EXIT_SUCCESS : EXIT_FAILURE)
    }

    private func screenID(_ screen:NSScreen) -> NSNumber? {
        screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber
    }
    private func place() {
        guard let screen = NSScreen.screens.first(where:{screenID($0)==display}) ?? NSScreen.main else {return}
        display = screenID(screen)
        let r = screen.visibleFrame
        let f = ge_frame(r.minX,r.minY,r.width,r.height,level,wide ? 1 : 0)
        panel.setFrame(NSRect(x:f.x,y:f.y,width:f.width,height:f.height),display:true,animate:false)
    }
    private func configureSummon(_ letter:String,persist:Bool) {
        if keysReady, let index = letters.firstIndex(of:letter), ge_summon(Int32(index)) == 1 {
            summonLetter = letter
            summonWarning = ""
            if persist { UserDefaults.standard.set(letter,forKey:"summonLetter") }
        } else {
            summonWarning = "Shortcut unavailable or reserved. Pick another in Guide. "
        }
        if loaded {
            rebuildMenu()
            call("shortcuts",[keyWarning,summonLetter])
            if !demo { scheduleScan() }
        }
    }
    @objc private func changeShortcut(_ sender:NSMenuItem) {
        configureSummon(letters[sender.tag],persist:true)
        if !summonWarning.isEmpty { guide() }
    }
    private func rebuildMenu() {
        let menu = NSMenu()
        func item(_ name:String,_ action:Selector) -> NSMenuItem {
            let b = NSMenuItem(title:name,action:action,keyEquivalent:"")
            b.target = self
            menu.addItem(b)
            return b
        }
        _ = item("Show rail",#selector(showRail))
        _ = item(summonLetter.isEmpty ? "Search" : "Search   ⌃⌥⌘"+summonLetter,#selector(search))
        let options = NSMenu()
        for (index,letter) in letters.enumerated() {
            let choice = NSMenuItem(title:"⌃⌥⌘"+letter,action:#selector(changeShortcut(_:)),keyEquivalent:"")
            choice.tag = index
            choice.target = self
            choice.state = letter == summonLetter ? .on : .off
            options.addItem(choice)
        }
        let picker = NSMenuItem(title:"Summon shortcut",action:nil,keyEquivalent:"")
        picker.submenu = options
        menu.addItem(picker)
        _ = item("Recents   ⌃⌥⌘R",#selector(recent))
        _ = item("Watch list",#selector(watchList))
        _ = item("Skydive guide",#selector(guide))
        _ = item("Close to eye",#selector(fold))
        _ = item("Hide completely",#selector(hide))
        menu.addItem(.separator())
        for (index,screen) in NSScreen.screens.enumerated() {
            let c = item("Display \(index+1) · "+screen.localizedName,#selector(movePanel(_:)))
            c.representedObject = screenID(screen)
            c.state = screenID(screen)==display ? .on : .off
        }
        menu.addItem(.separator())
        _ = item("Quit GoldenEye",#selector(quit))
        status.menu = menu
    }
    @objc private func movePanel(_ item:NSMenuItem) {
        display = item.representedObject as? NSNumber
        place();rebuildMenu();panel.orderFrontRegardless()
    }
    @objc private func changedScreen(_ n:Notification) { place();rebuildMenu() }
    @objc private func spaceChanged(_ n:Notification) {
        place()
        if panel.isVisible { panel.orderFrontRegardless() }
        refresh()
    }
    @objc private func activated(_ n:Notification) { scheduleScan() }
    @objc private func quit(){ NSApp.terminate(nil) }
    @objc private func hide(){ panel.orderOut(nil) }
    @objc private func guide(){ show("guide") }
    @objc private func showRail(){ show("rail",key:false) }
    @objc private func watchList(){ show("watch") }
    @objc private func search(){ show("search") }
    @objc private func recent(){ show("recent") }
    @objc private func fold(){ show("closed",key:false) }

    private func call(_ method:String,_ args:[Any] = []) {
        guard loaded, let bytes = try? JSONSerialization.data(withJSONObject:args),
              let values = String(data:bytes,encoding:.utf8) else { return }
        // Method names are internal constants. Arguments are always JSON values.
        web.evaluateJavaScript("window.GoldenEye."+method+"(..."+values+")",completionHandler:nil)
    }
    private func show(_ name:String,key:Bool=true) {
        panel.orderFrontRegardless()
        if key { panel.makeKey();panel.makeFirstResponder(web) }
        else if panel.isKeyWindow { releaseKeyboard() }
        if loaded { call("open",[name,key]) }
        else { queuedView = (name,key) }
    }
    private func hotkey(_ key:Int32) {
        if key == -1 {
            summonLetter = ""
            summonWarning = "Shortcut is now reserved. Pick another in Guide. "
            rebuildMenu()
            call("shortcuts",[keyWarning,summonLetter])
            return
        }
        if key == 1 { search();return }
        if key == 2 { recent();return }
        if demo { panel.orderFrontRegardless();call("watch");return }
        guard !switching else {return}
        guard let app = NSWorkspace.shared.frontmostApplication,app.processIdentifier != getpid() else {
            panel.orderFrontRegardless()
            call("result",[false,"Focus the work first."]);return
        }
        func finish(_ target:JSON?) {
            self.panel.orderFrontRegardless()
            guard app.isActive,!app.isTerminated,let t = target,t["changed"] == nil else {
                self.call("result",[false,"Focus changed or target unavailable. Refresh and retry."])
                self.refresh();return
            }
            self.call("pin",[t])
        }
        func nativeCapture() {
            self.actions.async {
                let id = self.desktop.capture(app)
                DispatchQueue.main.async { finish(id.map { ["id":$0] }) }
            }
        }
        if app.bundleIdentifier == "com.google.Chrome", desktop.chromeOwner()?.isEqual(app) == true {
            links.capture { target in
                if target == nil { nativeCapture() } else { finish(target) }
            }
        } else { nativeCapture() }
    }

    private func refresh() {
        guard loaded,!demo else { return }
        links.refresh()
        scan()
    }
    private func scheduleScan() {
        guard loaded,!demo else {return}
        refreshing?.cancel()
        let work = DispatchWorkItem { [weak self] in self?.scan() }
        refreshing = work
        DispatchQueue.main.asyncAfter(deadline:.now()+0.14,execute:work)
    }
    private func browserChanged() {
        guard loaded,!demo else {return}
        if var old = last, let prior = old["profiles"] as? [JSON], prior.isEmpty == links.profiles.isEmpty {
            old["profiles"] = links.profiles
            old["warning"] = linkWarning + links.warning + keyWarning
            last = old
            call("receive",[old])
        } else {scheduleScan()}
    }
    private func scan() {
        if scanning { rescan=true;return }
        scanning = true
        let linked = !links.profiles.isEmpty
        ax.async {
            let content = self.desktop.scan(linked:linked)
            DispatchQueue.main.async {
                var data = content
                data["profiles"] = self.links.profiles
                data["warning"] = self.linkWarning + self.links.warning + self.keyWarning
                self.last = data
                self.call("receive",[data])
                self.scanning = false
                if self.rescan || linked == self.links.profiles.isEmpty {
                    self.rescan = false
                    self.scan()
                }
            }
        }
    }
    // Give up keyboard focus even if the destination was already the foreground app.
    private func releaseKeyboard() {
        guard panel.isKeyWindow else { return }
        panel.orderOut(nil)
        panel.orderFrontRegardless()
    }
    private func choose(_ t:JSON) {
        guard !switching else {return}
        switching = true
        releaseKeyboard()
        let origin = NSWorkspace.shared.frontmostApplication
        func done(_ ok:Bool,_ message:String) {
            self.switching = false
            let confirmed = ok && !self.panel.isKeyWindow
            let text = ok && !confirmed ? "Rail still has keyboard focus. Check the destination." : message
            self.call("result",[confirmed,text])
            self.refresh()
        }
        if let id = t["id"] as? String {
            actions.async {
                let result = self.desktop.select(id,origin:origin)
                DispatchQueue.main.async { done(result.0,result.1) }
            }
        } else if let chrome = desktop.chromeOwner() {
            links.select(t,app:chrome,completion:done)
        } else {
            done(false,"Cannot identify a single running Chrome process. Refresh.")
        }
    }
    func userContentController(_ userContentController:WKUserContentController,didReceive message:WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let m = message.body as? JSON else { return }
        switch m["action"] as? String {
        case "ready":
            loaded = true
            call("shortcuts",[keyWarning,summonLetter])
            if demo {
                call("demo")
                if checkUI { call("check") }
            } else { refresh() }
            if let queued = queuedView { queuedView = nil; show(queued.0,key:queued.1) }
        case "shortcut" where !checkUI:
            if let letter = m["letter"] as? String { configureSummon(letter,persist:true) }
        case "checked" where checkUI:
            finishCheck(m["ok"] as? Bool == true,m["message"] as? String ?? "Missing test result")
        case "layout":
            switch m["state"] as? String {
            case "closed": level=0
            case "rail": level=1
            default: level=2+Int32(min(12,max(0,m["depth"] as? Int ?? 0)))
            }
            wide = m["wide"] as? Bool == true
            place()
            if level < 2 && panel.isKeyWindow { releaseKeyboard() }
        case "access" where !demo:
            let key = kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String
            _ = AXIsProcessTrustedWithOptions([key:true] as CFDictionary)
        case "refresh": refresh()
        case "select" where !demo:
            if let t = m["target"] as? JSON { choose(t) }
        default: break
        }
    }
    func webView(_ webView:WKWebView,decidePolicyFor action:WKNavigationAction,
                 decisionHandler:@escaping (WKNavigationActionPolicy)->Void) {
        decisionHandler(action.request.url?.standardizedFileURL == file.standardizedFileURL && action.targetFrame?.isMainFrame == true ? .allow : .cancel)
    }
    func webViewWebContentProcessDidTerminate(_ webView:WKWebView) {
        loaded=false
        level=0;place()
        webView.loadFileURL(file,allowingReadAccessTo:file.deletingLastPathComponent())
    }
}
let application = NSApplication.shared
let delegate = GoldenEye()
application.delegate = delegate
application.run()
