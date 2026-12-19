import AppKit
import Darwin
import Foundation

struct NowPlaying: Decodable {
    let playing: Bool
    let paused: Bool?
    let title: String?
    let channel: String?
    let source: String?
    let url: String?
    let pid: Int32?
    let socketPath: String?
}

@MainActor
final class SonicBarApp: NSObject, NSApplicationDelegate {
    private let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
    private let menu = NSMenu()
    private var current: NowPlaying?
    private var timer: Timer?

    private let stateURL = FileManager.default.homeDirectoryForCurrentUser
        .appendingPathComponent(".config/sonic/now-playing.json")

    func applicationDidFinishLaunching(_ notification: Notification) {
        item.menu = menu
        refresh()
        timer = Timer.scheduledTimer(withTimeInterval: 1.5, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated { self?.refresh() }
        }
    }

    private func loadState() -> NowPlaying? {
        guard let data = try? Data(contentsOf: stateURL),
              let state = try? JSONDecoder().decode(NowPlaying.self, from: data)
        else { return nil }
        if let pid = state.pid, pid > 0, kill(pid, 0) != 0 { return nil }
        return state
    }

    private func refresh() {
        let state = loadState()
        current = state
        let isPlaying = (state?.playing == true) && (state?.paused != true)
        let isPaused = (state?.playing == true) && (state?.paused == true)

        if let button = item.button {
            button.image = Self.glyph(active: isPlaying, paused: isPaused)
            button.imagePosition = .imageLeading
            if isPlaying, let title = state?.title, !title.isEmpty {
                let short = title.count > 26 ? String(title.prefix(25)) + "…" : title
                button.title = " " + short
            } else {
                button.title = ""
            }
            button.toolTip = state?.title ?? "SONIC"
        }

        rebuildMenu(state: state, isPlaying: isPlaying, isPaused: isPaused)
    }

    private func rebuildMenu(state: NowPlaying?, isPlaying: Bool, isPaused: Bool) {
        menu.removeAllItems()
        if let state, state.playing, let title = state.title {
            let head = NSMenuItem(title: title, action: nil, keyEquivalent: "")
            head.isEnabled = false
            menu.addItem(head)
            if let ch = state.channel, !ch.isEmpty {
                let sub = NSMenuItem(title: ch + (isPaused ? " · Paused" : ""), action: nil, keyEquivalent: "")
                sub.isEnabled = false
                menu.addItem(sub)
            }
            menu.addItem(.separator())
            if let sock = state.socketPath, !sock.isEmpty {
                let toggle = NSMenuItem(title: isPaused ? "Resume" : "Pause", action: #selector(togglePause), keyEquivalent: "")
                toggle.target = self
                menu.addItem(toggle)
            }
            if let url = state.url, !url.isEmpty {
                let open = NSMenuItem(title: "Open in Browser", action: #selector(openTrack), keyEquivalent: "")
                open.target = self
                menu.addItem(open)
            }
        } else {
            let idle = NSMenuItem(title: "Nothing playing · run `sonic`", action: nil, keyEquivalent: "")
            idle.isEnabled = false
            menu.addItem(idle)
        }
        menu.addItem(.separator())
        let quit = NSMenuItem(title: "Hide Sonic Status Bar", action: #selector(quitBar), keyEquivalent: "q")
        quit.target = self
        menu.addItem(quit)
    }

    @objc private func togglePause() {
        guard let path = current?.socketPath else { return }
        Self.sendMPV(socketPath: path, command: "{\"command\":[\"cycle\",\"pause\"]}\n")
    }

    @objc private func openTrack() {
        guard let str = current?.url, let url = URL(string: str) else { return }
        NSWorkspace.shared.open(url)
    }

    @objc private func quitBar() {
        NSApp.terminate(nil)
    }

    private static func sendMPV(socketPath: String, command: String) {
        let fd = socket(AF_UNIX, SOCK_STREAM, 0)
        guard fd >= 0 else { return }
        defer { close(fd) }
        var addr = sockaddr_un()
        addr.sun_family = sa_family_t(AF_UNIX)
        let bytes = Array(socketPath.utf8)
        let maxLen = MemoryLayout.size(ofValue: addr.sun_path) - 1
        guard bytes.count <= maxLen else { return }
        withUnsafeMutableBytes(of: &addr.sun_path) { raw in
            for (i, b) in bytes.enumerated() { raw[i] = b }
            raw[bytes.count] = 0
        }
        let ok = withUnsafePointer(to: &addr) {
            $0.withMemoryRebound(to: sockaddr.self, capacity: 1) {
                connect(fd, $0, socklen_t(MemoryLayout<sockaddr_un>.size))
            }
        }
        guard ok == 0 else { return }
        _ = command.withCString { write(fd, $0, strlen($0)) }
    }

    private static func glyph(active: Bool, paused: Bool) -> NSImage {
        let heights: [CGFloat] = active ? [7, 13, 8] : (paused ? [4, 7, 4] : [3, 3, 3])
        let img = NSImage(size: NSSize(width: 16, height: 18), flipped: false) { rect in
            NSColor.black.setFill()
            let w: CGFloat = 2.6, gap: CGFloat = 1.8
            let total = 3 * w + 2 * gap
            var x = (rect.width - total) / 2
            for h in heights {
                let bar = NSRect(x: x, y: (rect.height - h) / 2, width: w, height: h)
                NSBezierPath(roundedRect: bar, xRadius: w / 2, yRadius: w / 2).fill()
                x += w + gap
            }
            return true
        }
        img.isTemplate = true
        img.accessibilityDescription = active ? "SONIC playing" : "SONIC"
        return img
    }
}

MainActor.assumeIsolated {
    let app = NSApplication.shared
    app.setActivationPolicy(.accessory)
    let delegate = SonicBarApp()
    app.delegate = delegate
    app.run()
}
