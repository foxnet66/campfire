#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
movie=.dream-loop/Campfire.mp4
if [[ ! -s "$movie" ]]; then
  echo "Render the scene with npm run wallpaper:render first." >&2
  exit 1
fi
app=release/Campfire.app
sources=(macos/App.swift macos/Wallpaper.swift)
if [[ ${1:-} == --check ]]; then
  app=.dream-loop/Check.app
  sources+=(-D CHECK_WALLPAPER macos/Verify.swift)
fi
contents=$app/Contents
mkdir -p "$contents/MacOS" "$contents/Resources"
cp macos/Info.plist "$contents/"
if [[ ${1:-} == --check ]]; then
  plutil -replace CFBundleIdentifier -string local.campfire.wallpaper.check "$contents/Info.plist"
fi
plutil -lint "$contents/Info.plist"
swift -module-cache-path .dream-loop/swift-cache macos/make-icon.swift .dream-loop/Campfire.iconset
iconutil -c icns -o "$contents/Resources/Campfire.icns" .dream-loop/Campfire.iconset
cp -c "$movie" "$contents/Resources/Campfire.mp4" || cp "$movie" "$contents/Resources/Campfire.mp4"
swiftc -parse-as-library -O -module-cache-path .dream-loop/swift-cache \
  -target "$(uname -m)-apple-macosx13.0" "${sources[@]}" -o "$contents/MacOS/Campfire"
codesign --force --sign - --timestamp=none "$app"
codesign --verify --strict --verbose=2 "$app"
if [[ ${1:-} == --check ]]; then
  "$contents/MacOS/Campfire" "${@:2}"
else
  echo "Built $app"
fi
