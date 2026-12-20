import AppKit
import AVFoundation
import ServiceManagement

private func label(_ zh: String, _ en: String) -> String {
    Bundle.main.preferredLocalizations.first?.hasPrefix("zh") == true ? zh : en
}

@main
@MainActor
final class Campfire: NSObject, NSApplicationDelegate, NSMenuDelegate {
    private var asset: AVURLAsset?
    private var statusItem: NSStatusItem!
    private var sleeping = false
    private var inactiveSession = false
    private var paused = false
    private(set) var displays: [CGDirectDisplayID: Wallpaper] = [:]

    static func main() {
        let delegate = Campfire()
        let app = NSApplication.shared
        app.delegate = delegate
        withExtendedLifetime(delegate) { app.run() }
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        configureMenu()
        #if CHECK_WALLPAPER
        if CommandLine.arguments.contains("--menu-only") {
            DispatchQueue.main.async { self.verifyMenusAndQuit() }
            return
        }
        #endif
        let workspace = NSWorkspace.shared.notificationCenter
        for name in [NSWorkspace.screensDidSleepNotification, NSWorkspace.screensDidWakeNotification,
                     NSWorkspace.sessionDidResignActiveNotification, NSWorkspace.sessionDidBecomeActiveNotification] {
            workspace.addObserver(self, selector: #selector(sessionChanged), name: name, object: nil)
        }
        NotificationCenter.default.addObserver(self, selector: #selector(visibilityChanged),
                                               name: NSWindow.didChangeOcclusionStateNotification, object: nil)
        Task {
            do {
                guard let url = Bundle.main.url(forResource: "Campfire", withExtension: "mp4") else {
                    throw CocoaError(.fileNoSuchFile)
                }
                let movie = AVURLAsset(url: url)
                let (duration, playable) = try await movie.load(.duration, .isPlayable)
                guard duration.isNumeric, duration > .zero, playable else {
                    throw CocoaError(.fileReadCorruptFile)
                }
                asset = movie
                synchronizeDisplays()
                #if CHECK_WALLPAPER
                try await verifyWallpaper(duration: duration)
                #endif
            } catch {
                #if CHECK_WALLPAPER
                fatalError(error.localizedDescription)
                #else
                showError(label("无法播放壁纸", "Couldn’t play the wallpaper"), error)
                NSApp.terminate(nil)
                #endif
            }
        }
    }

    func applicationDidChangeScreenParameters(_ notification: Notification) {
        synchronizeDisplays()
    }

    private func synchronizeDisplays() {
        guard let asset else { return }
        var previous = displays
        let time = previous.values.first?.player.currentTime() ?? .zero
        displays = [:]
        for screen in NSScreen.screens {
            guard let id = screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? CGDirectDisplayID else { continue }
            if let display = previous.removeValue(forKey: id) {
                display.window.setFrame(screen.frame, display: true)
                displays[id] = display
            } else {
                displays[id] = Wallpaper(asset: asset, frame: screen.frame, start: time)
            }
        }
        previous.values.forEach { $0.stop() }
        updatePlayback()
    }

    @objc func sessionChanged(_ note: Notification) {
        switch note.name {
        case NSWorkspace.screensDidSleepNotification: sleeping = true
        case NSWorkspace.screensDidWakeNotification: sleeping = false
        case NSWorkspace.sessionDidResignActiveNotification: inactiveSession = true
        case NSWorkspace.sessionDidBecomeActiveNotification: inactiveSession = false
        default: return
        }
        updatePlayback()
    }

    @objc private func visibilityChanged(_ note: Notification) {
        guard note.object is DesktopWindow else { return }
        updatePlayback()
    }

    private func updatePlayback() {
        displays.values.forEach { $0.updatePlayback(paused: paused || sleeping || inactiveSession) }
    }

    @objc func togglePlayback() {
        paused.toggle()
        updatePlayback()
    }

    @objc func freezeLightning() {
        paused = true
        updatePlayback()
        seek(23.68)
    }

    @objc private func jump(_ item: NSMenuItem) {
        if let time = item.representedObject as? Double { seek(time) }
    }

    func seek(_ seconds: Double) {
        let time = CMTime(seconds: seconds, preferredTimescale: 600)
        for display in displays.values {
            display.player.seek(to: time, toleranceBefore: .zero, toleranceAfter: .zero)
        }
    }

    private func symbol(_ name: String) -> NSImage? {
        NSImage(systemSymbolName: name, accessibilityDescription: nil)
    }

    private func configureMenu() {
        // On a crowded menu bar the status item can fall behind the camera
        // housing. Keep all controls accessible from the Dock and app menu.
        let main = NSMenu()
        let application = NSMenu(title: "Campfire")
        main.addItem(withTitle: "Campfire", action: nil, keyEquivalent: "").submenu = application
        application.addItem(withTitle: label("关于 Campfire", "About Campfire"),
                            action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "").target = NSApp
        application.addItem(.separator())
        addQuit(to: application)
        let wallpaper = label("壁纸", "Wallpaper")
        main.addItem(withTitle: wallpaper, action: nil, keyEquivalent: "").submenu = controlsMenu(title: wallpaper)
        NSApp.mainMenu = main

        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        statusItem.button?.image = symbol("flame.fill")
        statusItem.button?.toolTip = "Campfire"
        statusItem.button?.setAccessibilityLabel("Campfire")
        let menu = controlsMenu()
        menu.addItem(.separator())
        addQuit(to: menu)
        statusItem.menu = menu
    }

    private func addQuit(to menu: NSMenu) {
        let quit = menu.addItem(withTitle: label("退出 Campfire", "Quit Campfire"),
                                action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        quit.keyEquivalentModifierMask = .command
        quit.target = NSApp
    }

    func applicationDockMenu(_ sender: NSApplication) -> NSMenu? {
        // macOS supplies the standard Quit item in the Dock.
        let menu = controlsMenu()
        menuNeedsUpdate(menu)
        return menu
    }

    private func controlsMenu(title: String = "") -> NSMenu {
        let menu = NSMenu(title: title)
        menu.delegate = self
        func item(_ title: String, _ icon: String, _ action: Selector?, in parent: NSMenu? = nil) -> NSMenuItem {
            let entry = (parent ?? menu).addItem(withTitle: title, action: action, keyEquivalent: "")
            entry.target = self
            entry.image = symbol(icon)
            return entry
        }
        _ = item(label("暂停壁纸", "Pause Wallpaper"), "pause.fill", #selector(togglePlayback))
        _ = item(label("定格闪电", "Freeze Lightning"), "bolt.fill", #selector(freezeLightning))
        let scenes = NSMenu()
        item(label("跳至场景", "Jump to Scene"), "photo.on.rectangle", nil).submenu = scenes
        let moments: [(String, String, Double)] = [
            (label("晨雾", "Misty Sunrise"), "sunrise", 4),
            (label("雷雨", "Thunderstorm"), "cloud.bolt.rain", 19),
            (label("余烬", "Last Ember"), "sparkle", 30),
            (label("落雪", "Snowfall"), "snowflake", 72.25),
            (label("极光", "Northern Lights"), "moon.stars", 82),
            (label("融雪", "Thaw"), "sun.max", 99),
            (label("星夜", "Starlight"), "sparkles", 129)
        ]
        for (title, icon, time) in moments {
            item(title, icon, #selector(jump), in: scenes).representedObject = time
        }
        menu.addItem(.separator())
        _ = item(label("登录时启动", "Launch at Login"), "power", #selector(toggleLogin))
        return menu
    }

    func menuNeedsUpdate(_ menu: NSMenu) {
        let toggle = menu.items.first { $0.action == #selector(togglePlayback) }
        toggle?.title = paused ? label("继续播放", "Resume") : label("暂停壁纸", "Pause Wallpaper")
        toggle?.image = symbol(paused ? "play.fill" : "pause.fill")
        let state = SMAppService.mainApp.status
        let login = menu.items.first { $0.action == #selector(toggleLogin) }
        login?.state = state == .enabled ? .on : (state == .requiresApproval ? .mixed : .off)
    }

    @objc private func toggleLogin() {
        let service = SMAppService.mainApp
        do {
            if service.status == .enabled {
                try service.unregister()
            } else {
                if service.status != .requiresApproval { try service.register() }
                if service.status == .requiresApproval { SMAppService.openSystemSettingsLoginItems() }
            }
        } catch {
            showError(label("无法更改登录项", "Couldn’t change login items"), error)
        }
    }

    private func showError(_ title: String, _ error: Error) {
        let alert = NSAlert(error: error)
        alert.messageText = title
        alert.informativeText = error.localizedDescription
        alert.runModal()
    }

    func applicationWillTerminate(_ notification: Notification) {
        displays.values.forEach { $0.stop() }
    }
}
