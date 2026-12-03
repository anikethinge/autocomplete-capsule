import Cocoa
import ApplicationServices

func emit(_ obj: [String: Any]) {
    if let data = try? JSONSerialization.data(withJSONObject: obj),
       let str = String(data: data, encoding: .utf8) {
        print(str)
        fflush(stdout)
    }
}

let trusted = AXIsProcessTrusted()

final class PasteBridge: @unchecked Sendable {
    let pasteboard = NSPasteboard.general
    let lock = NSLock()
    var typedBuffer = ""
    var lastBundle = ""

    func setTypedBuffer(_ s: String, bundleId: String) {
        lock.lock()
        if bundleId != lastBundle {
            typedBuffer = ""
            lastBundle = bundleId
        }
        typedBuffer = String(s.suffix(120))
        lock.unlock()
    }

    func appendChar(_ ch: String, bundleId: String) -> String {
        lock.lock()
        if bundleId != lastBundle {
            typedBuffer = ""
            lastBundle = bundleId
        }
        typedBuffer = String((typedBuffer + ch).suffix(120))
        let out = typedBuffer
        lock.unlock()
        return out
    }

    func backspace(bundleId: String) -> String {
        lock.lock()
        if bundleId != lastBundle {
            typedBuffer = ""
            lastBundle = bundleId
        }
        if !typedBuffer.isEmpty {
            typedBuffer.removeLast()
        }
        let out = typedBuffer
        lock.unlock()
        return out
    }

    func clearTyped() {
        lock.lock()
        typedBuffer = ""
        lock.unlock()
    }

    func runAppleScript(_ source: String) {
        let proc = Process()
        proc.executableURL = URL(fileURLWithPath: "/usr/bin/osascript")
        proc.arguments = ["-e", source]
        try? proc.run()
    }

    func insertCompletion(deleteCount: Int, text: String) {
        clearTyped()
        let prev = pasteboard.string(forType: .string)
        pasteboard.clearContents()
        pasteboard.setString(text, forType: .string)

        let delCmds = (0..<max(0, deleteCount)).map { _ in "key code 51" }.joined(separator: "\n")
        let script = """
        tell application "System Events"
            \(delCmds)
            delay 0.02
            keystroke "v" using command down
        end tell
        """
        runAppleScript(script)

        if let old = prev {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { [weak self] in
                guard let self = self else { return }
                self.pasteboard.clearContents()
                self.pasteboard.setString(old, forType: .string)
            }
        }
    }
}

let bridge = PasteBridge()

DispatchQueue.global(qos: .userInteractive).async {
    while let line = readLine() {
        guard let data = line.data(using: .utf8),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let cmd = json["cmd"] as? String else { continue }

        if cmd == "insert", let text = json["text"] as? String {
            let del = (json["deleteCount"] as? Int) ?? 0
            DispatchQueue.main.async {
                bridge.insertCompletion(deleteCount: del, text: text)
            }
        }
    }
}

// Track typed characters even when CGEventTap cannot be created
NSEvent.addGlobalMonitorForEvents(matching: .keyDown) { event in
    guard let app = NSWorkspace.shared.frontmostApplication else { return }
    let bundleId = app.bundleIdentifier ?? ""
    if bundleId == "com.omnicomplete.ps07" || bundleId == "com.github.Electron" { return }

    let flags = event.modifierFlags
    if flags.contains(.command) || flags.contains(.control) {
        if event.keyCode == 8 { // Cmd+C or Cmd+V/etc. — keep buffer intact unless pasting
            return
        }
        bridge.clearTyped()
        emit(["type": "hide"])
        return
    }

    var nextSnippet = ""
    if event.keyCode == 51 { // Backspace
        nextSnippet = bridge.backspace(bundleId: bundleId)
    } else if event.keyCode == 36 || event.keyCode == 76 || event.keyCode == 53 { // Return / Enter / Esc
        bridge.clearTyped()
        emit(["type": "hide"])
        return
    } else if let chars = event.characters, !chars.isEmpty {
        let filtered = chars.unicodeScalars.filter { scalar in
            CharacterSet.letters.contains(scalar) ||
            CharacterSet.whitespaces.contains(scalar) ||
            scalar == "'" || scalar == "-" || scalar == "," || scalar == "."
        }
        if filtered.isEmpty { return }
        nextSnippet = bridge.appendChar(String(filtered), bundleId: bundleId)
    } else {
        return
    }

    var x: Double = -1
    var y: Double = -1
    if let mouseLoc = CGEvent(source: nil)?.location {
        x = Double(mouseLoc.x)
        y = Double(mouseLoc.y)
    }

    emit([
        "type": "cursor",
        "snippet": nextSnippet,
        "x": x,
        "y": y,
        "bundleId": bundleId
    ])
}

emit(["type": "ready", "trusted": trusted])

var lastSnippet = ""
var lastBundle = ""
var touchedPids = Set<pid_t>()

Timer.scheduledTimer(withTimeInterval: 0.08, repeats: true) { _ in
    guard let app = NSWorkspace.shared.frontmostApplication else { return }
    let bundleId = app.bundleIdentifier ?? ""
    let pid = app.processIdentifier

    if bundleId == "com.omnicomplete.ps07" || bundleId == "com.github.Electron" {
        if !lastSnippet.isEmpty {
            lastSnippet = ""
            emit(["type": "hide"])
        }
        return
    }

    if !touchedPids.contains(pid) {
        let appEl = AXUIElementCreateApplication(pid)
        AXUIElementSetAttributeValue(appEl, "AXManualAccessibility" as CFString, kCFBooleanTrue)
        AXUIElementSetAttributeValue(appEl, "AXEnhancedUserInterface" as CFString, kCFBooleanTrue)
        touchedPids.insert(pid)
    }

    let sysWide = AXUIElementCreateSystemWide()
    var focusedObj: CFTypeRef?
    var snippet = ""
    var gotAxText = false
    var x: Double = -1
    var y: Double = -1

    if AXUIElementCopyAttributeValue(sysWide, kAXFocusedUIElementAttribute as CFString, &focusedObj) == .success,
       let focused = focusedObj {
        let el = focused as! AXUIElement

        var subroleObj: CFTypeRef?
        AXUIElementCopyAttributeValue(el, kAXSubroleAttribute as CFString, &subroleObj)
        if (subroleObj as? String) == kAXSecureTextFieldSubrole as String {
            bridge.clearTyped()
            if !lastSnippet.isEmpty {
                lastSnippet = ""
                emit(["type": "hide"])
            }
            return
        }

        var valObj: CFTypeRef?
        var rangeObj: CFTypeRef?
        if AXUIElementCopyAttributeValue(el, kAXValueAttribute as CFString, &valObj) == .success,
           let text = valObj as? String,
           !text.isEmpty,
           AXUIElementCopyAttributeValue(el, kAXSelectedTextRangeAttribute as CFString, &rangeObj) == .success,
           let rangeVal = rangeObj {
            var cfRange = CFRange()
            AXValueGetValue(rangeVal as! AXValue, .cfRange, &cfRange)
            if cfRange.length == 0 {
                let nsText = text as NSString
                let cursor = max(0, min(cfRange.location, nsText.length))
                let start = max(0, cursor - 120)
                snippet = nsText.substring(with: NSRange(location: start, length: cursor - start))
                gotAxText = true
                bridge.setTypedBuffer(snippet, bundleId: bundleId)

                var boundsObj: CFTypeRef?
                var caretRange = CFRange(location: max(0, cursor - 1), length: cursor > 0 ? 1 : 0)
                if let caretAX = AXValueCreate(.cfRange, &caretRange),
                   AXUIElementCopyParameterizedAttributeValue(el, kAXBoundsForRangeParameterizedAttribute as CFString, caretAX, &boundsObj) == .success,
                   let bVal = boundsObj {
                    var rect = CGRect.zero
                    AXValueGetValue(bVal as! AXValue, .cgRect, &rect)
                    if rect.origin.x > 0 || rect.origin.y > 0 {
                        x = Double(rect.origin.x)
                        y = Double(rect.origin.y)
                    }
                }
            }
        }
    }

    if !gotAxText { return }

    if x < 0, let mouseLoc = CGEvent(source: nil)?.location {
        x = Double(mouseLoc.x)
        y = Double(mouseLoc.y)
    }

    if snippet != lastSnippet || bundleId != lastBundle {
        lastSnippet = snippet
        lastBundle = bundleId
        emit([
            "type": "cursor",
            "snippet": snippet,
            "x": x,
            "y": y,
            "bundleId": bundleId
        ])
    }
}

RunLoop.main.run()
