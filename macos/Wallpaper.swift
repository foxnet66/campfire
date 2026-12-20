import AppKit
import AVFoundation

// Screen coordinates include the Dock and menu bar. Never become the target
// of a click, a keyboard shortcut or a window-switching command.
final class DesktopWindow: NSWindow {
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
    override func constrainFrameRect(_ frameRect: NSRect, to screen: NSScreen?) -> NSRect { frameRect }
    #if CHECK_WALLPAPER
    var simulatedVisibility: Bool? {
        didSet { NotificationCenter.default.post(name: NSWindow.didChangeOcclusionStateNotification, object: self) }
    }
    override var occlusionState: NSWindow.OcclusionState {
        guard let simulatedVisibility else { return super.occlusionState }
        return simulatedVisibility ? .visible : []
    }
    #endif
}

@MainActor
final class Wallpaper {
    let window: DesktopWindow
    let player = AVQueuePlayer()
    let video: AVPlayerLayer
    let looper: AVPlayerLooper
    private var ready: NSKeyValueObservation?
    private var paused = false

    init(asset: AVAsset, frame: NSRect, start: CMTime) {
        window = DesktopWindow(contentRect: frame, styleMask: .borderless, backing: .buffered, defer: false)
        window.level = .init(rawValue: Int(CGWindowLevelForKey(.desktopWindow)) + 1)
        window.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle, .fullScreenNone]
        window.ignoresMouseEvents = true
        window.isReleasedWhenClosed = false
        window.isMovable = false
        window.hasShadow = false
        window.animationBehavior = .none
        window.backgroundColor = .black
        window.setFrame(frame, display: false)

        // Each display can independently stop decoding when it is covered.
        player.isMuted = true
        player.preventsDisplaySleepDuringVideoPlayback = false
        looper = AVPlayerLooper(player: player, templateItem: AVPlayerItem(asset: asset))
        video = AVPlayerLayer(player: player)
        video.videoGravity = .resizeAspectFill
        let content = NSView(frame: NSRect(origin: .zero, size: frame.size))
        content.layer = video
        content.wantsLayer = true
        window.contentView = content

        if start.isNumeric && start > .zero {
            player.seek(to: start, toleranceBefore: .zero, toleranceAfter: .zero)
        }
        // Preserve the user's wallpaper until there is a decoded frame.
        ready = video.observe(\.isReadyForDisplay, options: [.initial, .new]) { [weak self] layer, _ in
            guard layer.isReadyForDisplay else { return }
            Task { @MainActor in
                guard let self, self.ready != nil else { return }
                self.ready = nil
                self.window.orderFrontRegardless()
                // Ordering an already covered window may not change its occlusion state.
                self.updatePlayback(paused: self.paused)
            }
        }
    }

    func updatePlayback(paused: Bool) {
        self.paused = paused
        if paused || (window.isVisible && !window.occlusionState.contains(.visible)) {
            player.pause()
        } else {
            player.play()
        }
    }

    func stop() {
        ready = nil
        player.pause()
        looper.disableLooping()
        video.player = nil
        window.close()
    }
}
