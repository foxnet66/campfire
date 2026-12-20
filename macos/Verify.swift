import AppKit
import AVFoundation

// Only included by 'npm run wallpaper:check'. Exercise the same window and
// menu actions as the release app, without changing wallpaper or login items.
extension Campfire {
    func verifyMenusAndQuit() {
        precondition(NSApp.activationPolicy() == .regular)
        let main = NSApp.mainMenu!
        let appMenu = main.items.first!.submenu!
        let quit = appMenu.items.first { $0.action == #selector(NSApplication.terminate(_:)) }
        precondition(quit?.target === NSApp && quit?.keyEquivalent == "q" && quit?.keyEquivalentModifierMask == .command)
        let dock = applicationDockMenu(NSApp)!
        let play = dock.items.first { $0.action == #selector(togglePlayback) }!
        let previous = play.title
        dock.performActionForItem(at: dock.index(of: play))
        let refreshed = applicationDockMenu(NSApp)!
        precondition(refreshed.items.first { $0.action == #selector(togglePlayback) }?.title != previous)
        print("Passed: Dock presence, Dock playback controls and app menu. Testing local Command-Q.")
        let event = NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: .command,
                                     timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: 0,
                                     context: nil, characters: "q", charactersIgnoringModifiers: "q",
                                     isARepeat: false, keyCode: 12)!
        _ = main.performKeyEquivalent(with: event)
        DispatchQueue.main.asyncAfter(deadline: .now() + 2) { fatalError("Command-Q didn't quit") }
    }

    func verifyWallpaper(duration: CMTime) async throws {
        func waitFor(_ message: String, _ condition: () -> Bool) async throws {
            for _ in 0..<160 {
                if condition() { return }
                try await Task.sleep(for: .milliseconds(50))
            }
            throw NSError(domain: "Campfire", code: 1, userInfo: [NSLocalizedDescriptionKey: message])
        }

        precondition(abs(duration.seconds - 143.2) < 0.01)
        precondition(!displays.isEmpty && displays.count == NSScreen.screens.count)
        for wall in displays.values {
            try await waitFor("No decoded frame") { wall.video.isReadyForDisplay && wall.window.isVisible }
            let window = wall.window
            precondition(window.frame == window.screen?.frame)
            precondition(wall.video.bounds.size == window.frame.size)
            precondition(wall.player.status == .readyToPlay && wall.looper.status == .ready)
            precondition(window.ignoresMouseEvents && !window.canBecomeKey && !window.canBecomeMain)
            precondition(window.collectionBehavior.contains([.canJoinAllSpaces, .ignoresCycle, .stationary]))
            precondition(window.level.rawValue > CGWindowLevelForKey(.desktopWindow))
            precondition(window.level.rawValue < CGWindowLevelForKey(.desktopIconWindow))
            precondition(wall.player.isMuted && !wall.player.preventsDisplaySleepDuringVideoPlayback)
            precondition(wall.video.videoGravity == .resizeAspectFill)
            print("Display", window.frame, "level", window.level.rawValue, "visible area:", window.occlusionState.contains(.visible))
            precondition((wall.player.rate != 0) == window.occlusionState.contains(.visible))
            window.simulatedVisibility = false
            precondition(wall.player.rate == 0)
            window.simulatedVisibility = true
            let start = wall.player.currentTime().seconds
            try await waitFor("Uncovered desktop did not resume") { wall.player.currentTime().seconds > start + 0.25 }
        }
        let wall = displays.values.first!
        freezeLightning()
        try await waitFor("Lightning seek failed") {
            self.displays.values.allSatisfy { $0.player.rate == 0 && abs($0.player.currentTime().seconds - 23.68) < 0.04 }
        }
        sessionChanged(Notification(name: NSWorkspace.screensDidSleepNotification))
        sessionChanged(Notification(name: NSWorkspace.screensDidWakeNotification))
        precondition(wall.player.rate == 0)
        togglePlayback()
        sessionChanged(Notification(name: NSWorkspace.screensDidSleepNotification))
        precondition(wall.player.rate == 0)
        sessionChanged(Notification(name: NSWorkspace.screensDidWakeNotification))
        precondition((wall.player.rate != 0) == wall.window.occlusionState.contains(.visible))
        wall.player.pause()
        let count = wall.looper.loopCount
        let end = duration - CMTime(seconds: 0.5, preferredTimescale: 600)
        let landed = await wall.player.seek(to: end, toleranceBefore: .zero, toleranceAfter: .zero)
        precondition(landed)
        wall.player.play()
        try await waitFor("Movie failed to loop") { wall.looper.loopCount > count && wall.player.currentTime().seconds < 3 }
        print("Passed: first frame, desktop level, click-through, occlusion, pause, seek, wake and loop.")
        verifyMenusAndQuit()
    }
}
