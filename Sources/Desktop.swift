import AppKit
import ApplicationServices

typealias JSON = [String: Any]
func now() -> Double { Date().timeIntervalSince1970 * 1000 }

// Inventory and user actions have separate queues. Copy the immutable registry
// under a short lock and never hold it across AX or AppKit operations.
final class Desktop {
    private struct Window {
        let id: String
        let code: String
        let element: AXUIElement
    }
    private struct Running {
        let id: String
        let app: NSRunningApplication
        let icon: String?
        var windows: [Window]
    }
    private var previous: [Running] = []
    private let lock = NSLock()
    private var serial = 0
    private func registry() -> [Running] {
        lock.lock()
        defer {lock.unlock()}
        return previous
    }
    func chromeOwner() -> NSRunningApplication? {
        let candidates = registry().map { $0.app }.filter {
            !$0.isTerminated && $0.bundleIdentifier == "com.google.Chrome"
        }
        let running = NSRunningApplication.runningApplications(withBundleIdentifier:"com.google.Chrome")
            .filter { !$0.isTerminated && $0.activationPolicy == .regular }
        guard candidates.count == 1, running.count == 1, candidates[0].isEqual(running[0]) else { return nil }
        return candidates[0]
    }

    private func get(_ object: AXUIElement, _ attribute: String) -> CFTypeRef? {
        var value: CFTypeRef?
        guard AXUIElementCopyAttributeValue(object, attribute as CFString, &value) == .success else { return nil }
        return value
    }
    private func windowRefs(_ root: AXUIElement) -> [AXUIElement]? {
        get(root, kAXWindowsAttribute) as? [AXUIElement]
    }
    private func focused(_ root: AXUIElement, _ window: AXUIElement) -> Bool {
        guard let current = get(root, kAXFocusedWindowAttribute) else { return false }
        return CFEqual(current, window)
    }
    private func image(_ app: NSRunningApplication) -> String? {
        guard let icon = app.icon, let source = icon.cgImage(forProposedRect: nil, context: nil, hints: nil),
              let context = CGContext(data: nil, width: 64, height: 64, bitsPerComponent: 8,
                  bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
        else { return nil }
        context.draw(source, in: CGRect(x: 0, y: 0, width: 64, height: 64))
        guard let result = context.makeImage(),
              let png = NSBitmapImageRep(cgImage: result).representation(using: .png, properties: [:])
        else { return nil }
        return "data:image/png;base64," + png.base64EncodedString()
    }
    func scan(linked: Bool) -> JSON {
        let oldRegistry = registry()
        let trusted = AXIsProcessTrusted()
        var next: [Running] = []
        var rows: [JSON] = []
        let apps = NSWorkspace.shared.runningApplications.filter {
            $0.activationPolicy == .regular && !$0.isTerminated && $0.processIdentifier != getpid()
        }.sorted {
            ($0.localizedName ?? "", $0.processIdentifier) < ($1.localizedName ?? "", $1.processIdentifier)
        }
        let chromeCount = apps.filter { $0.bundleIdentifier == "com.google.Chrome" }.count
        for app in apps {
            let old = oldRegistry.first { $0.app.isEqual(app) && !$0.app.isTerminated }
            let chrome = app.bundleIdentifier == "com.google.Chrome" && chromeCount == 1
            var ref = old ?? Running(id: UUID().uuidString, app: app, icon: image(app), windows: [])
            ref.windows = []
            let name = app.localizedName ?? app.bundleIdentifier ?? "Unnamed app"
            var row: JSON = ["id":ref.id, "title":name, "chrome":chrome, "active":app.isActive,
                             "updated":now(), "pid":Int(app.processIdentifier)]
            row["image"] = ref.icon
            let root = AXUIElementCreateApplication(app.processIdentifier)
            if chrome && linked {
                row["windows"] = [JSON]()
            } else if trusted {
                AXUIElementSetMessagingTimeout(root, 0.22)
                if let refs = windowRefs(root) {
                    var windows: [JSON] = []
                    let front = app.isActive ? get(root, kAXFocusedWindowAttribute) : nil
                    for element in refs {
                        AXUIElementSetMessagingTimeout(element, 0.15)
                        let prior = old?.windows.first { CFEqual($0.element, element) }
                        if prior == nil { serial += 1 }
                        let w = prior ?? Window(id:UUID().uuidString, code:"W\(serial)", element:element)
                        ref.windows.append(w)
                        let title = get(element,kAXTitleAttribute) as? String ?? ""
                        let minimized = get(element,kAXMinimizedAttribute) as? Bool ?? false
                        let edited = get(element,"AXEdited") as? Bool ?? false
                        windows.append(["id":w.id, "code":w.code,"active":front.map { CFEqual($0,element) } ?? false,
                            "title":title.isEmpty ? "Title unavailable" : String(title.prefix(200)),
                            "minimized":minimized,"edited":edited])
                    }
                    row["windows"] = windows
                    if refs.isEmpty { row["issue"] = "No windows exposed" }
                } else { row["issue"] = "Windows unavailable · AX did not respond" }
            } else { row["issue"] = "Windows need Accessibility" }
            if chrome && !linked { row["detail"] = "Tabs unavailable · Connect Chrome" }
            if apps.filter({$0.localizedName == app.localizedName}).count > 1 {
                row["title"] = name + " · PID \(app.processIdentifier)"
            }
            next.append(ref)
            rows.append(row)
        }
        lock.lock()
        previous = next
        lock.unlock()
        return ["ax":trusted,"apps":rows,"updated":now(),"profiles":[JSON]()]
    }

    func capture(_ app: NSRunningApplication) -> String? {
        guard let ref = registry().first(where: { $0.app.isEqual(app) && !$0.app.isTerminated }) else { return nil }
        let root = AXUIElementCreateApplication(app.processIdentifier)
        guard AXIsProcessTrusted() else { return ref.id }
        AXUIElementSetMessagingTimeout(root,0.2)
        if let element = get(root,kAXFocusedWindowAttribute),
           let w = ref.windows.first(where:{ CFEqual($0.element,element) }) { return w.id }
        return ref.id
    }

    private func belongs(_ w: Window,to app: NSRunningApplication,root: AXUIElement) -> Bool {
        var pid: pid_t = 0
        return !app.isTerminated && AXUIElementGetPid(w.element,&pid) == .success &&
            pid == app.processIdentifier && windowRefs(root)?.contains(where: { CFEqual($0,w.element) }) == true
    }

    private func raise(_ w:Window,root:AXUIElement) {
        var writable = DarwinBoolean(false)
        if AXUIElementIsAttributeSettable(root,kAXFocusedWindowAttribute as CFString,&writable) == .success,
           writable.boolValue {
            _ = AXUIElementSetAttributeValue(root,kAXFocusedWindowAttribute as CFString,w.element)
        }
        _ = AXUIElementSetAttributeValue(w.element,kAXMainAttribute as CFString,kCFBooleanTrue)
        _ = AXUIElementPerformAction(w.element,kAXRaiseAction as CFString)
    }

    // Only called on the switch queue. AppKit activation is dispatched to main.
    func select(_ id: String,origin:NSRunningApplication?) -> (Bool,String) {
        guard let owner = registry().first(where: { $0.id == id || $0.windows.contains(where: { $0.id == id }) }),
              !owner.app.isTerminated else { return (false,"Target closed or unavailable. Refresh.") }
        let app = owner.app
        let root = AXUIElementCreateApplication(app.processIdentifier)
        let window = owner.windows.first { $0.id == id }
        var restoring = false
        if let w = window {
            guard AXIsProcessTrusted() else { return (false,"Window access revoked. Check Accessibility.") }
            AXUIElementSetMessagingTimeout(root,0.25)
            guard belongs(w,to:app,root:root) else {
                return (false,"Window closed or unreachable. Refresh.")
            }
            if get(w.element,kAXMinimizedAttribute) as? Bool == true {
                guard AXUIElementSetAttributeValue(w.element,kAXMinimizedAttribute as CFString,kCFBooleanFalse) == .success
                else { return (false,"Could not restore \(w.code).") }
                restoring = true
            }
        }
        let requested = DispatchQueue.main.sync { () -> Bool in
            guard !app.isTerminated else {return false}
            let front = NSWorkspace.shared.frontmostApplication
            if front?.isEqual(app) == true {return true}
            guard front == nil || front?.isEqual(origin) == true else {return false}
            if app.isHidden { _ = app.unhide() }
            return app.activate(options: [])
        }
        guard requested else {return (false,"Activation refused or focus changed. Refresh.")}
        let deadline = ProcessInfo.processInfo.systemUptime + 1.8
        var raised = false
        var stable = false
        var waitingForRestore = false
        while ProcessInfo.processInfo.systemUptime < deadline {
            if app.isTerminated { return (false,"App closed.") }
            let front = NSWorkspace.shared.frontmostApplication
            if front?.isEqual(app) == true && app.isActive {
                guard let w = window else {
                    return (true,"Verified · \(app.localizedName ?? "Application") · PID \(app.processIdentifier)")
                }
                guard AXIsProcessTrusted() else {return (false,"Accessibility access was revoked.")}
                if !raised {
                    // A Dock restore can acknowledge the write before the window
                    // reappears in AXWindows. Poll only the original element,
                    // inside the existing deadline, without repeating the write.
                    let member = belongs(w,to:app,root:root)
                    if restoring && (!member || (get(w.element,kAXMinimizedAttribute) as? Bool) != false) {
                        waitingForRestore = true
                        Thread.sleep(forTimeInterval:0.045)
                        continue
                    }
                    guard member else {return (false,"Window closed during activation.")}
                    guard NSWorkspace.shared.frontmostApplication?.isEqual(app) == true,
                          app.isActive, !app.isTerminated else {return (false,"Another app took focus.")}
                    if !focused(root,w.element) {raise(w,root:root)}
                    raised = true
                }
                let minimized = get(w.element,kAXMinimizedAttribute) as? Bool
                let reached = focused(root,w.element) && (restoring ? minimized == false : minimized != true)
                if reached && stable {
                    let title = get(w.element,kAXTitleAttribute) as? String ?? "Untitled"
                    guard (!restoring || belongs(w,to:app,root:root)),
                          focused(root,w.element), !app.isTerminated,
                          NSWorkspace.shared.frontmostApplication?.isEqual(app) == true
                    else {return (false,"Window focus changed.")}
                    return (true,"Verified · \(app.localizedName ?? "Application") · \(w.code) · \(title.prefix(70))")
                }
                stable = reached
            } else if raised || waitingForRestore || (front != nil && front?.isEqual(origin) != true && front?.isEqual(app) != true) {
                return (false,"Another app took focus. Check before retrying.")
            }
            Thread.sleep(forTimeInterval:0.045)
        }
        return (false,"Focus not confirmed. Check the current Space and refresh.")
    }
}
