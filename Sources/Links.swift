import AppKit

// Read streams on dedicated queues. Own the registry and callbacks on the main queue.
final class Links {
    private final class Peer {
        let id = UUID().uuidString
        let fd: Int32
        let output = DispatchQueue(label:"local.goldeneye.write")
        var snapshot: JSON?
        var incompatible = false
        init(_ fd: Int32) { self.fd = fd }
        func send(_ m: JSON) {
            guard let bytes = try? JSONSerialization.data(withJSONObject:m) else { return }
            output.async { [self] in
                _ = bytes.withUnsafeBytes { ge_send(fd,$0.baseAddress,Int32(bytes.count)) }
            }
        }
        func stop() { output.async { [self] in ge_close(fd) } }
    }
    private var peers: [String:Peer] = [:]
    private final class Switch {
        let peer: Peer
        let app: NSRunningApplication
        let origin = NSWorkspace.shared.frontmostApplication
        let command: JSON
        let label: String
        let done: (Bool,String)->Void
        var verifying = false
        init(peer:Peer,app:NSRunningApplication,command:JSON,label:String,done:@escaping (Bool,String)->Void) {
            self.peer = peer
            self.app = app
            self.command = command
            self.label = label
            self.done = done
        }
    }
    private var requests: [String:Switch] = [:]
    var warning: String {
        if peers.values.contains(where: { $0.incompatible }) { return "Reload the 1.1 Chrome extension. " }
        if peers.values.contains(where: { $0.snapshot == nil }) { return "Waiting for a Chrome profile. " }
        return ""
    }
    var changed: ()->Void = {}
    var profiles: [JSON] {
        peers.values.compactMap { $0.snapshot }.filter {
            now() - ($0["updated"] as? Double ?? 0) < 15000
        }.sorted { ($0["profile"] as? String ?? "") < ($1["profile"] as? String ?? "") }
    }
    func start() -> Bool {
        let listener = ge_listen()
        guard listener >= 0 else { return false }
        DispatchQueue.global(qos:.utility).async {
            while true {
                let fd = ge_accept(listener)
                if fd < 0 { Thread.sleep(forTimeInterval:0.15); continue }
                let peer = Peer(fd)
                DispatchQueue.main.async {
                    self.peers[peer.id] = peer
                    peer.send(["type":"refresh"])
                }
                DispatchQueue.global(qos:.utility).async {
                    var buffer = [UInt8](repeating:0,count:4*1024*1024)
                    while true {
                        let count = buffer.withUnsafeMutableBytes { ge_receive(fd,$0.baseAddress,Int32($0.count)) }
                        guard count > 0,
                              let payload = try? JSONSerialization.jsonObject(with:Data(buffer.prefix(Int(count)))) as? JSON
                        else { break }
                        DispatchQueue.main.async { self.process(payload,peer) }
                    }
                    DispatchQueue.main.async {
                        self.peers.removeValue(forKey:peer.id)
                        for key in self.requests.keys.filter({ self.requests[$0]?.peer === peer }) {
                            self.finish(key,false,"Chrome connection lost. Refresh.")
                        }
                        peer.stop()
                        self.changed()
                    }
                }
            }
        }
        return true
    }
    private func process(_ data: JSON, _ peer: Peer) {
        switch data["type"] as? String {
        case "capture":
            guard let key = data["request"] as? String, var entry = captures[key],
                  entry.waiting.remove(peer.id) != nil else { return }
            if var target = data["target"] as? JSON {
                target["connection"] = peer.id
                entry.matches.append(target)
            }
            captures[key] = entry
            if entry.waiting.isEmpty { finishCapture(key) }
        case "prepared", "result":
            guard let key = data["request"] as? String, let pending = requests[key],
                  pending.peer === peer else { return }
            guard data["ok"] as? Bool == true else {
                finish(key,false,data["reason"] as? String ?? "Chrome refused focus.");return
            }
            guard ["window","tab","revision"].allSatisfy({ (data[$0] as? Int) == (pending.command[$0] as? Int) }),
                  !pending.app.isTerminated, now() < Double(pending.command["expires"] as? Int ?? 0) else {
                finish(key,false,"Chrome target changed or expired.");return
            }
            if data["type"] as? String == "prepared" {
                guard !pending.verifying else {return}
                pending.verifying = true
                let front = NSWorkspace.shared.frontmostApplication
                if front?.isEqual(pending.app) != true {
                    guard front == nil || front?.isEqual(pending.origin) == true else {
                        finish(key,false,"Another app took focus. Check before retrying.");return
                    }
                    // Request activation only after Chrome has selected the exact target.
                    _ = pending.app.activate(options: [])
                }
                verifyWhenFront(key,attempt:0)
            } else {
                let front = NSWorkspace.shared.frontmostApplication
                let verified = pending.verifying && front?.isEqual(pending.app) == true && pending.app.isActive
                finish(key,verified,verified ? "Verified · "+pending.label : "Chrome focus not confirmed.")
            }
        case "snapshot":
            peer.incompatible = data["protocol"] as? Int != 2
            if peer.incompatible {peer.snapshot = nil;changed();return}
            guard let windows = data["windows"] as? [JSON], windows.allSatisfy({ window in
                guard window["id"] is Int, let tabs = window["tabs"] as? [JSON] else { return false }
                return tabs.allSatisfy { $0["id"] is Int && $0["revision"] is Int && $0["title"] is String }
            }), data["profile"] is String, data["name"] is String else { return }
            var snapshot = data
            snapshot["connection"] = peer.id
            snapshot["updated"] = now()
            peer.snapshot = snapshot
            changed()
        case "unavailable":
            peer.snapshot = nil
            changed()
        default: break
        }
    }
    private func finish(_ key:String,_ ok:Bool,_ message:String) {
        guard let pending = requests.removeValue(forKey:key) else {return}
        if !ok && peers[pending.peer.id] === pending.peer {
            pending.peer.send(["type":"cancel","request":key])
        }
        pending.done(ok,message)
    }
    private func verifyWhenFront(_ key:String,attempt:Int) {
        guard let pending = requests[key] else {return}
        guard !pending.app.isTerminated,attempt < 24 else {
            finish(key,false,"Chrome did not come forward. Check the current Space.");return
        }
        if NSWorkspace.shared.frontmostApplication?.isEqual(pending.app) == true && pending.app.isActive {
            var check = pending.command
            check["type"] = "verify"
            pending.peer.send(check)
        } else {
            DispatchQueue.main.asyncAfter(deadline:.now()+0.05) { self.verifyWhenFront(key,attempt:attempt+1) }
        }
    }
    private struct Capture {
        var waiting: Set<String>
        var matches: [JSON] = []
        let done: (JSON?) -> Void
    }
    private var captures: [String:Capture] = [:]
    private func finishCapture(_ key: String) {
        guard let entry = captures.removeValue(forKey:key) else { return }
        if !entry.waiting.isEmpty || entry.matches.count > 1 { entry.done(["changed":true]) }
        else { entry.done(entry.matches.first) }
    }
    func capture(_ done: @escaping (JSON?)->Void) {
        let key = UUID().uuidString
        if peers.isEmpty { done(nil); return }
        captures[key] = Capture(waiting:Set(peers.keys),done:done)
        for peer in peers.values { peer.send(["type":"capture","request":key]) }
        DispatchQueue.main.asyncAfter(deadline:.now()+1.2) { self.finishCapture(key) }
    }
    func refresh() { for peer in peers.values { peer.send(["type":"refresh"]) } }
    func select(_ t: JSON, app:NSRunningApplication, completion: @escaping (Bool,String)->Void) {
        guard let id = t["connection"] as? String, let peer = peers[id],
              let p = profiles.first(where: { $0["connection"] as? String == id }),
              let window = t["window"] as? Int,
              let w = (p["windows"] as? [JSON])?.first(where: { $0["id"] as? Int == window })
        else { completion(false,"Window or profile disconnected. Refresh."); return }
        let key = UUID().uuidString
        var m: JSON = ["type":"prepare","request":key,"window":window,"expires":Int(now())+3500]
        var label = "\(p["name"] as? String ?? "") · \(p["profile"] as? String ?? "") · W\(window)"
        if let tab = t["tab"] as? Int {
            guard let revision = t["revision"] as? Int,
                  (w["tabs"] as? [JSON])?.contains(where: { $0["id"] as? Int == tab && $0["revision"] as? Int == revision }) == true
            else { completion(false,"Tab changed. Refresh.");return }
            m["tab"] = tab
            m["revision"] = revision
            label += " · T\(tab)"
        }
        requests[key] = Switch(peer:peer,app:app,command:m,label:label,done:completion)
        peer.send(m)
        DispatchQueue.main.asyncAfter(deadline:.now()+3.5) {
            self.finish(key,false,"No browser confirmation. Check before retrying.")
        }
    }
}
