// Test-only AppKit processes. This file is outside Sources/ and never shipped.
// Each process talks to the parent through private stdio pipes. No TCP control port.
import AppKit
import ApplicationServices
import ScreenCaptureKit
import Vision

let role = Bundle.main.object(forInfoDictionaryKey: "GEFixtureRole") as? String ?? ""
let app = NSApplication.shared
let desktop = Desktop()
let links = Links()
var windows: [NSWindow] = []
var entered = 0, exited = 0, spaces = 0
let observer = role == "Probe"
let fixture = role == "Notes" || role == "Editor"

func reply(_ value: JSON) {
    guard var bytes = try? JSONSerialization.data(withJSONObject:value) else { exit(70) }
    bytes.append(10)
    FileHandle.standardOutput.write(bytes)
}
func front() -> Int32 { NSWorkspace.shared.frontmostApplication?.processIdentifier ?? -1 }

func setupWindows() {
    for i in 0..<3 {
        let w = NSWindow(contentRect:NSRect(x:CGFloat(70+i*45),y:CGFloat(100+i*40),width:460,height:260),
                         styleMask:[.titled,.resizable,.closable,.miniaturizable],
                         backing:.buffered,defer:false)
        w.isReleasedWhenClosed = false
        w.title = "\(role)-\(i)"
        w.collectionBehavior = [.fullScreenPrimary]
        let text = NSTextField(labelWithString:"Fixture \(role) · window \(i)")
        text.font = .systemFont(ofSize:22)
        text.frame = NSRect(x:32,y:90,width:380,height:50)
        w.contentView?.addSubview(text)
        windows.append(w)
        w.orderFront(nil)
    }
    // Observe native transitions rather than assuming toggleFullScreen succeeded.
    let nc = NotificationCenter.default
    _ = nc.addObserver(forName:NSWindow.didEnterFullScreenNotification,object:windows[0],queue:.main) { _ in entered += 1 }
    _ = nc.addObserver(forName:NSWindow.didExitFullScreenNotification,object:windows[0],queue:.main) { _ in exited += 1 }
    windows[0].makeKeyAndOrderFront(nil)
}

func ownState() -> JSON {
    let w = windows[0]
    return ["active":app.isActive, "front":front(),
            "key":windows.firstIndex(where:{$0.isKeyWindow}) ?? -1,
            "main":windows.firstIndex(where:{$0.isMainWindow}) ?? -1,
            "mini":windows.map{$0.isMiniaturized},"renamed":windows.map{$0.title=="Untitled"},
            "onSpace":w.isOnActiveSpace, "visible":w.occlusionState.contains(.visible),
            "full":w.styleMask.contains(.fullScreen), "entered":entered, "exited":exited]
}

// Only return the synthetic window's metadata. Never log a desktop title.
func panels(_ pid:Int32) -> [(CGWindowID, CGRect)] {
    let options: CGWindowListOption = [.optionOnScreenOnly,.excludeDesktopElements]
    let rows = CGWindowListCopyWindowInfo(options,kCGNullWindowID) as? [JSON] ?? []
    return rows.compactMap { row -> (CGWindowID,CGRect)? in
        guard row[kCGWindowOwnerPID as String] as? Int32 == pid,
              let number = row[kCGWindowNumber as String] as? UInt32,
              let bounds = row[kCGWindowBounds as String] as? JSON,
              let rect = CGRect(dictionaryRepresentation:bounds as CFDictionary),
              rect.width >= 50, rect.height >= 54 else { return nil }
        return (number,rect)
    }
}
func demo(_ pid:Int32) -> Bool {
    guard let running = NSRunningApplication(processIdentifier:pid),
          let expected = ProcessInfo.processInfo.environment["GE_DEMO_APP"] else {return false}
    return running.bundleIdentifier == "local.goldeneye.rail" &&
        running.bundleURL?.resolvingSymlinksInPath().path == URL(fileURLWithPath:expected).resolvingSymlinksInPath().path
}

func panelState(_ pid:Int32) -> JSON {
    guard demo(pid), let (_,r) = panels(pid).max(by:{$0.1.height < $1.1.height}),
          let screen = NSScreen.screens.first else { return ["found":false] }
    let usable = screen.visibleFrame
    return ["found":true,"width":r.width,"height":r.height,
            "anchored":abs(r.maxX-usable.maxX)<2 && abs(r.midY-(screen.frame.maxY-usable.midY))<2,
            "railHeight":abs(r.height-usable.height)<2]
}

func clickEye(_ pid:Int32) -> Bool {
    guard demo(pid), CGPreflightPostEventAccess(),
          let (id,rect) = panels(pid).first(where:{abs($0.1.width-52)<1 && abs($0.1.height-56)<1}) else { return false }
    return click(pid,id,CGPoint(x:rect.midX,y:rect.midY))
}

func click(_ pid:Int32,_ id:CGWindowID,_ point:CGPoint) -> Bool {
    // Refuse to click through an overlay into anything else.
    let rows = CGWindowListCopyWindowInfo([.optionOnScreenOnly,.excludeDesktopElements],kCGNullWindowID) as? [JSON] ?? []
    let hit = rows.first { row in
        guard let b = row[kCGWindowBounds as String] as? JSON,
              let r = CGRect(dictionaryRepresentation:b as CFDictionary) else {return false}
        return r.contains(point)
    }
    // A transparent system overlay can cover the point without receiving
    // pointer events. Prefer the actual AX hit-test owner when available.
    if AXIsProcessTrusted() {
        var element:AXUIElement?
        var owner:pid_t = 0
        let result = AXUIElementCopyElementAtPosition(AXUIElementCreateSystemWide(),
                                                     Float(point.x),Float(point.y),&element)
        guard result == .success, let target = element,
              AXUIElementGetPid(target,&owner) == .success, owner == pid else {return false}
    } else if hit?[kCGWindowNumber as String] as? UInt32 != id {return false}
    guard demo(pid),
          let down = CGEvent(mouseEventSource:nil,mouseType:.leftMouseDown,mouseCursorPosition:point,mouseButton:.left),
          let up = CGEvent(mouseEventSource:nil,mouseType:.leftMouseUp,mouseCursorPosition:point,mouseButton:.left) else { return false }
    down.post(tap:.cghidEventTap)
    up.post(tap:.cghidEventTap)
    return true
}

// Capture only a specific demo window in memory, never a display or disk image.
@MainActor func readLabels(_ pid:Int32,openChrome:Bool) async -> JSON {
    guard demo(pid),CGPreflightScreenCaptureAccess(),
          let (id,rect) = panels(pid).max(by:{$0.1.height < $1.1.height}) else {return ["available":false]}
    do {
        let list = try await SCShareableContent.excludingDesktopWindows(true,onScreenWindowsOnly:true)
        guard let window = list.windows.first(where:{$0.windowID == id && $0.owningApplication?.processID == pid}) else {return ["available":false]}
        let filter = SCContentFilter(desktopIndependentWindow:window)
        let conf = SCStreamConfiguration()
        conf.width = Int(window.frame.width * 2)
        conf.height = Int(window.frame.height * 2)
        conf.showsCursor = false
        conf.ignoreShadowsSingleWindow = true
        let image = try await SCScreenshotManager.captureImage(contentFilter:filter,configuration:conf)
        let req = VNRecognizeTextRequest()
        req.recognitionLevel = .accurate
        req.minimumTextHeight = 0.004
        req.usesLanguageCorrection = false
        try VNImageRequestHandler(cgImage:image,options:[:]).perform([req])
        let words = req.results ?? []
        let text = words.compactMap{$0.topCandidates(1).first?.string.lowercased()}.joined(separator:" ")
        let allowed = ["search","recents","watch","guide","t21","t22","active","selected","quick switch","w12"]
        var sent = false
        var chrome = words.first { observation in
            observation.topCandidates(3).contains { candidate in
                candidate.string.lowercased().split(whereSeparator:{!$0.isLetter}).contains("chrome")
            }
        }
        // The 64-point rail can wrap a word at any character. Join only
        // contiguous lines whose letters spell the complete target label.
        if chrome == nil && openChrome {
            let ordered = words.sorted { $0.boundingBox.midY > $1.boundingBox.midY }
            for (a,b) in zip(ordered,ordered.dropFirst()) {
                let dy = (a.boundingBox.midY - b.boundingBox.midY) * rect.height
                guard dy > 0, dy < 22 else {continue}
                let top = a.topCandidates(1).first?.string.lowercased() ?? ""
                let bottom = b.topCandidates(1).first?.string.lowercased() ?? ""
                if !top.isEmpty && !bottom.isEmpty && top+bottom == "chrome" {chrome = a; break}
            }
        }
        if openChrome, rect.width == 64, CGPreflightPostEventAccess(), demo(pid),
           let word = chrome,
           panels(pid).contains(where:{$0.0 == id && $0.1 == rect}) {
            let box = word.boundingBox
            let target = CGPoint(x:rect.minX + rect.width * box.midX, y:rect.maxY - rect.height * box.midY)
            if rect.contains(target) { sent = click(pid,id,target) }
        }
        return ["available":true,"matched":allowed.filter{text.contains($0)},"chrome":chrome != nil,"sent":sent]
    } catch {return ["available":false]}
}

func dispatch(_ m:JSON) {
    let cmd = m["cmd"] as? String ?? ""
    let pid = m["pid"] as? Int32 ?? -1
    if cmd == "quit" { exit(0) }
    if fixture {
        let i = m["index"] as? Int ?? 0
        guard windows.indices.contains(i) else {return reply(["error":"index"])}
        switch cmd {
        case "front":
            app.activate(ignoringOtherApps:true)
            windows[i].makeKeyAndOrderFront(nil)
        case "rename": windows[i].title = "Untitled"
        case "minimize": windows[i].miniaturize(nil)
        case "close": windows[i].close()
        case "single":
            for other in windows.dropFirst() where other.isVisible || other.isMiniaturized { other.close() }
            windows[0].makeKeyAndOrderFront(nil)
        case "fullscreen": windows[0].toggleFullScreen(nil)
        case "state": break
        default: return reply(["error":"unknown fixture operation"])
        }
        return reply(ownState())
    }
    switch cmd {
    case "capabilities":
        let session = CGSessionCopyCurrentDictionary() as? JSON
        let browser = ProcessInfo.processInfo.environment["GE_CFT_APP"] ?? ""
        let running = NSWorkspace.shared.runningApplications.contains {
            $0.bundleURL?.resolvingSymlinksInPath().path == URL(fileURLWithPath:browser).resolvingSymlinksInPath().path
        }
        reply(["gui":!NSScreen.screens.isEmpty && session != nil,
               "displays":NSScreen.screens.count, "ax":AXIsProcessTrusted(),
               "post":CGPreflightPostEventAccess(),"capture":CGPreflightScreenCaptureAccess(),
               "chromePresent": running || !NSRunningApplication.runningApplications(withBundleIdentifier:"com.google.Chrome").isEmpty,
               "demoPresent": !NSRunningApplication.runningApplications(withBundleIdentifier:"local.goldeneye.rail").isEmpty])
    case "front": reply(["pid":front(),"spaces":spaces])
    case "scan":
        let ids = m["pids"] as? [Int] ?? []
        DispatchQueue.global(qos:.userInitiated).async {
            let data = desktop.scan(linked:false)
            let allowed = (data["apps"] as? [JSON] ?? []).filter { ids.contains($0["pid"] as? Int ?? -1) }
            // Do not forward icons or names for non-fixture processes.
            let rows: [JSON] = allowed.map { row in
                ["pid":row["pid"]!,"id":row["id"]!,"windows":row["windows"] as? [JSON] ?? []]
            }
            DispatchQueue.main.async {reply(["apps":rows])}
        }
    case "select":
        let origin = NSWorkspace.shared.frontmostApplication
        let id = m["id"] as? String ?? ""
        DispatchQueue.global(qos:.userInitiated).async {
            let result = desktop.select(id,origin:origin)
            // Only expose a known failure category, never a title from the success message.
            let reason = ["Could not restore","Focus not confirmed","Activation refused","Another app took focus",
                          "Target closed","Window closed or unreachable","Window closed during activation",
                          "Window focus changed","App closed","Window access revoked","Accessibility access"]
                .first(where:{result.1.hasPrefix($0)}) ?? "other"
            DispatchQueue.main.async {reply(["ok":result.0,"front":front(),"reason":reason])}
        }
    case "listen": reply(["ok":links.start()])
    case "profiles": reply(["profiles":links.profiles])
    case "refresh": links.refresh(); reply(["ok":true])
    case "browser":
        guard let target = m["target"] as? JSON,
              let browser = NSRunningApplication(processIdentifier:pid),
              let path = ProcessInfo.processInfo.environment["GE_CFT_APP"],
              browser.bundleURL?.resolvingSymlinksInPath().path == URL(fileURLWithPath:path).resolvingSymlinksInPath().path,
              !browser.isTerminated else {return reply(["error":"test browser identity"])}
        // CfT only. Bypass the production com.google.Chrome resolver, never spoof it.
        links.select(target,app:browser) { ok,_ in reply(["ok":ok,"front":front()]) }
    case "panel": reply(panelState(pid))
    case "eye": reply(["sent":clickEye(pid)])
    case "ocr": Task { @MainActor in
        let result = await readLabels(pid,openChrome:m["openChrome"] as? Bool == true)
        reply(result)
    }
    case "summon":
        guard CGPreflightPostEventAccess(), demo(pid), front() == (m["origin"] as? Int32),
              let down = CGEvent(keyboardEventSource:nil,virtualKey:5,keyDown:true),
              let up = CGEvent(keyboardEventSource:nil,virtualKey:5,keyDown:false) else {return reply(["sent":false])}
        for e in [down,up] { e.flags = [.maskControl,.maskAlternate,.maskCommand]; e.post(tap:.cghidEventTap) }
        reply(["sent":true])
    default: reply(["error":"unknown probe operation"])
    }
}

guard ProcessInfo.processInfo.environment["GE_RUNNER_ENVIRONMENT"] == "github-hosted",
      ProcessInfo.processInfo.environment["GITHUB_ACTIONS"] == "true",
      observer || fixture else {exit(64)}
_ = app.setActivationPolicy(observer ? .accessory : .regular)
_ = NSWorkspace.shared.notificationCenter.addObserver(forName:NSWorkspace.activeSpaceDidChangeNotification,object:nil,queue:.main) { _ in spaces += 1 }
if fixture { setupWindows() }
DispatchQueue.global(qos:.userInitiated).async {
    while let line = readLine() {
        guard let object = try? JSONSerialization.jsonObject(with:Data(line.utf8)) as? JSON else {exit(65)}
        DispatchQueue.main.async {dispatch(object)}
    }
    exit(0)
}
app.run()
