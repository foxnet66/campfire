# Campfire

**[Explore the live scene](https://lazyluigi.github.io/campfire/)** · [Run locally](#run-locally) · [Rendering and performance](docs/rendering.md) · [Fire, weather and sound](docs/effects.md)

**[Mac 动态壁纸 / macOS wallpaper](macos/README.md)** · `npm run wallpaper` builds a silent menu bar app and a time-based HEIC in `release/`.

Three days pass in **143.2 seconds** on an alpine ridge. Hail knocks the fire down to a single ember. On the second night, the northern lights sweep across fresh snow. By the third morning, sunlight catches the ice as it melts.

Three.js renders the scene in real time using WebGL 2. Pause anywhere, move around the fire and look back across the valley. Each image below opens the scene at the instant it was captured.

[![Sunrise behind the peaks, with mist lifting from the ground beside the fire](docs/sunrise.png)](https://lazyluigi.github.io/campfire/?t=4)

| [Storm · 0:23](https://lazyluigi.github.io/campfire/?t=23.68) | [Aurora · 1:22](https://lazyluigi.github.io/campfire/?t=82) | [Thaw · 1:39](https://lazyluigi.github.io/campfire/?t=99) |
| --- | --- | --- |
| [![Lightning over the valley](docs/storm.png)](https://lazyluigi.github.io/campfire/?t=23.68) | [![Green light over the snow](docs/aurora.png)](https://lazyluigi.github.io/campfire/?t=82) | [![Sunlight on fresh snow](docs/thaw.png)](https://lazyluigi.github.io/campfire/?t=99) |

The storm contains bright lightning flashes and thunder.

## Controls

Tap or click anywhere in the scene to enable sound and reveal the playback bar. The “Tap for sound” hint fades when the audio starts. The bar fades after 3.5 seconds. Drag the playhead backwards to hear the stereo mix rewind.

| Input | Action |
| --- | --- |
| Drag on the landscape | Orbit the fire and adjust camera height |
| Pinch or scroll | Zoom in or out |
| Double-click or press `R` | Reset the camera |
| `Space` | Play or pause |
| `←` or `→` | Seek five seconds back or forward |
| `M` / `F` / `Esc` | Toggle sound / toggle fullscreen / hide the bar |

### Details to look for

- [0:30 · The last ember](https://lazyluigi.github.io/campfire/?t=30) — Zoom in between the logs. The last glow sits low in the fire pit. Press play to watch the fire recover while the hailstones stay frozen until [morning](https://lazyluigi.github.io/campfire/?t=52).
- [1:12 · Snow on the lens](https://lazyluigi.github.io/campfire/?t=72.25) — Orbit the paused scene. Soft patches of snow stay fixed on the glass while airborne flakes shift against the rocks.
- [2:19 · The loop](https://lazyluigi.github.io/campfire/?t=139) — Press play and watch the grass to the left of the fire. Reflections on the dew turn from blue to gold as the music loops and the mist rises.

## Run locally

Use Node.js 22.18, npm and a browser with hardware-accelerated WebGL 2. The repository includes all six textures and the stereo mix.

```sh
git clone https://github.com/LazyLuigi/campfire.git
cd campfire
npm ci
npm run dev
```

Open the URL Vite prints, usually `http://127.0.0.1:5173/`. Append `?t=52` to start paused at 52 seconds.

```sh
npm run build
npm run preview
```

The build produces two versions of the scene.

- **Web** — Serve the whole `dist/` directory. The entry point is `dist/index.html`. Relative URLs keep the assets under the same path as the page.
- **Offline** — Open `dist/campfire.html` directly or save the [standalone page](https://lazyluigi.github.io/campfire/campfire.html). The file contains the renderer, textures and soundtrack.

## How it works

The hard part of scrubbing backwards is deciding what stays on the ground. Jump from the thaw to the first night and the snow must disappear, the hailstones must return and the fire must go quiet. [The timeline](src/score.js) computes those states from playback time. A separate continuous clock keeps the flames and turbulence moving across the loop boundary.

| Rendering problem | Approach | Implementation notes |
| --- | --- | --- |
| Keep grass and distant peaks sharp | Render two depth ranges into one HDR image | [Terrain](docs/rendering.md#terrain) |
| Fill the view at both ends of the orbit | Extend eroded ridge profiles into curved slopes and cull strips of terrain | [Mountain meshes](src/mountains.js) |
| Draw 33,595 spruces on the slopes | Sample terrain triangles, check visibility against ridges and instance trees in three batches | [Vegetation](docs/rendering.md#vegetation) |
| Carry light across the valley | Share 3D noise across clouds and shadows and switch between sun and moon | [Sky](docs/rendering.md#sky) · [Lighting](docs/rendering.md#lighting) |
| Animate the fire between logs | Bake heat and velocity into an atlas and interpolate along the flow | [Fire](docs/effects.md#fire) |
| Make hail bounce and snow accumulate | Share a height map across impacts and deformable drifts | [Weather](docs/effects.md#weather) |
| Keep dew attached to moving grass | Give droplets and stems the same wind deformation | [Dawn](docs/effects.md#dawn) |
| Keep the view clear through rain and snow | Refract the scene under drops and blur only the snow on the lens | [Lens](docs/effects.md#lens) · [Post-processing](docs/rendering.md#post-processing) |
| Synchronize thunder, wind and wood cracks | Drive offline synthesis and real-time animation from shared cues | [Sound](docs/effects.md#sound) |
| Control GPU cost | Budget pixels, shadow resolution, geometry density and samples per pass | [Profiling](docs/rendering.md#profiling) |

## Tools

The browser checks use an installed copy of Chrome. Set `CHROME_PATH` to use another compatible Chromium executable. See the [tuning guide](docs/effects.md#tuning) for scene parameters and optional exports.

| Command | Result |
| --- | --- |
| `npm run check` | Build and test the offline scene, weather cycle, orbit limits, lens effects, touch controls, Web Audio graph and loop |
| `npm test -- 4 23.68 82` | Capture three stills from the development server in `.dream-loop/` |
| `OFFLINE=1 PERF=1 W=1280 H=516 npm test -- 4` | Measure frame intervals in the standalone build |
| `npm run fire` | Rebuild the fire atlas without a browser |
| `node scripts/ambience.mjs` | Synthesize the environmental sounds with FFmpeg and libmp3lame |
| `npm run ambience` | Rebuild the ambience and stereo mix when the original music track is available locally |

## Deployment

The [Pages workflow](.github/workflows/pages.yml) runs on pushes to `main` and on manual dispatch. It installs the locked dependencies, builds the demo and publishes `dist/`. To deploy a fork, select [GitHub Actions as the Pages source](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

## Credits

Created by [LazyLuigi](https://github.com/LazyLuigi) · [@thelazyluigi](https://x.com/thelazyluigi) with [Three.js r187](https://github.com/mrdoob/three.js). The fire simulation grew out of work on Yslandia.

The opening hint uses [Pinyon Script](https://github.com/SorkinType/Pinyon) under the [SIL Open Font License](src/fonts/OFL.txt).

Music by **smartpolyphony410** — **Rubato 晨光**. The project includes the stereo mix. The original music track stays local. The [ambience generator](scripts/ambience.mjs) synthesizes the environmental sounds.
