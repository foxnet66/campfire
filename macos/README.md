# Campfire · Mac 动态壁纸

两个版本都来自 [LazyLuigi 的 Campfire](https://github.com/LazyLuigi/campfire)，画面分辨率为 2880 × 1800。雷雨片段有明亮的闪电。

## 连续动画

打开 `release/Campfire.app`。**要退出，右键点程序坞中的营火图标，选择「退出」。** 也可以点一下图标，再按 ⌘Q。退出后原来的桌面就会恢复。

程序坞的右键菜单、屏幕顶部的「壁纸」菜单和菜单栏的火焰图标都能控制播放。可以暂停、恢复、跳到极光等场景，或定格在原帖的闪电瞬间。暂停时也能切换静帧。需要登录时自动运行的话，先把 App 放到固定位置，再在菜单里勾选「登录时启动」。

- 本机编译，适用 macOS 13 及以上版本。App 采用本地临时签名，未公证。
- 143.2 秒的 HEVC 视频以 30 fps 静音循环。镜头固定，桌面点击交给 Finder，不提供网页中的拖动视角和声音。
- 每台屏幕单独铺满，宽高比不同时居中裁剪。屏幕休眠、用户会话切走或系统报告某个桌面窗口被完全遮挡时，相应播放器会暂停。
- App 不修改系统墙纸，不会替换锁屏图片，也不需要本地服务器。

## 随时间变化

退出 Campfire，在「系统设置 → 墙纸」中添加 `release/Campfire.heic`，如果提供模式选项，选择「动态」。文件包含 20 张按本地时间排列的静帧，凌晨是极光，清晨开始融雪，16 时出现闪电，傍晚营火亮起。这个版本不需要后台程序。

## Build and verify

From the project root, install dependencies with `npm ci`. Building requires macOS, the Xcode command line tools, a Chrome installation with WebGL 2 and HEVC encoding, and FFmpeg on PATH. Set `CHROME_PATH` to use a compatible Chrome executable. The app itself is self-contained.

| Command | Result |
| --- | --- |
| `npm run wallpaper` | Build the offline web page, render the movie, package the app and generate the HEIC |
| `npm run wallpaper:render` | Rebuild the scene and render 4,296 frames to `.dream-loop/Campfire.mp4` |
| `npm run wallpaper:app` | Repackage the existing movie for the current Mac architecture after a Swift change |
| `npm run wallpaper:check` | Build and briefly show a test app in the current desktop session, check window levels, playback and looping, then quit |
| `npm run wallpaper:check -- --menu-only` | Test the Dock menu and Command-Q without displaying the wallpaper |
| `npm run wallpaper:heic` | Build only the time-based wallpaper and validate all frames and their embedded schedule |

Quit the app before rebuilding it. Build products in `release/` and intermediate files in `.dream-loop/` are ignored by Git.
