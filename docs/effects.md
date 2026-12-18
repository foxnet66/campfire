# From the last ember to the first dew

[Campfire](../README.md) · [Time](#time) · [Fire](#fire) · [Weather](#weather) · [Lens](#lens) · [Dawn](#dawn) · [Sound](#sound) · [Tuning](#tuning)

## Time

At [52 seconds](https://lazyluigi.github.io/campfire/?t=52), the hailstones are melting and the fire has rekindled. You should see the same amount of ice and the same fire intensity whether you play from the beginning or scrub back from the final night. Campfire computes both directly from the playhead position.

- [score.js](../src/score.js) divides the 143.2-second track into three equal days. The curves in `weatherAt` control gusts, rain, hail, snow cover and heat. Each curve can rise and fall over different intervals. Cubic interpolation gives each transition a slope of zero at both ends.
- `solarHour` maps playback time to solar time. It uses Hermite interpolation with shared tangents at each keyframe, so the sun slows smoothly at dawn and dusk. The same solar clock drives surface colors, shadow direction and the appearance of dew.
- [sun.js](../src/sun.js) passes these values to the materials through shared uniforms. The score wraps to zero at the end of the track. To keep the clouds moving, `cloudPhase` adds the distance the wind traveled during each completed loop. The flames and grass stems also use continuous time.
- [main.js](../src/main.js) updates the camera and reads the score before it updates lightning, precipitation, snow cover, mist, fire, vegetation and shadows. It then renders the frame. Camera controls stay active while playback is paused.

The same storm and snowfall recur on every loop. Small eddies keep moving across the loop boundary, so even at the same point in the track, successive loops can differ pixel by pixel.

## Fire

### Baking the flow field

[bake.mjs](../scripts/bake.mjs) combines 139 periodic eddies in a scalar field on a 192 × 320 grid. Finite differences along both axes yield the velocity field. Buoyancy accelerates the rising gas. At each substep, the simulation traces the flow backward from each cell to sample incoming heat, applies cooling and feeds fresh heat into the base of the flame.

The generator discards two warm-up cycles and records the third, saving one frame every six substeps. The [PNG atlas](../public/textures/fire/campfire.png) holds 64 frames in an 8 × 8 grid.

| Channel | Stored value |
| --- | --- |
| Red | Square root of normalized heat |
| Green | Horizontal velocity in texels per substep, encoded as `128 + 16 × vx` |
| Blue | Vertical velocity in texels per substep, encoded as `128 + 16 × vy` |

Load the atlas as linear data with `T.NoColorSpace`. An sRGB conversion would change the decoded velocities and distort the motion.

### Drawing a flame between frames

[fire.js](../src/fire.js) samples the atlas at 24 frames per second of local time. Each tongue of flame has its own phase and speed. For a fraction `f` between frames, the shader traces backward through the earlier frame and forward through the later one. It then blends the two heat samples.

```glsl
float heat = mix(field(frame, p - f * a.gb).r,
                 field(frame + 1., p + (1. - f) * b.gb).r, f);
```

The offsets keep moving filaments from appearing twice. Each flame occupies a plane that pivots around its base to face the camera. The bases sit at different depths, so the logs can hide individual flames as you move around the fire. The shader adds the emitted light in HDR. The [compositing pass](../src/cinema.js) adds heat shimmer during [post-processing](rendering.md#post-processing).

### Keeping one ember alive

[logs.js](../src/logs.js) places the last ember in a sheltered crack. Exposed surfaces cool before the bed of coals. The first storm puts out the flames. As the fire recovers, a small flame appears at `coalAnchor`. Taller flames and those farther from the ember take longer to catch. On the second night, enough heat remains to sustain a low flame through the snow.

The smoke shader takes nine samples along each viewing ray through the volume. Wisps drift downwind and catch the glow of the fire near the base. Sparks follow parametric paths in 3D, each leaving a tapered trail. The 27 entries in `POPS` synchronize the bursts of sparks with the sound of the wood cracking.

## Weather

### A shared surface for impacts

At startup, [rain.js](../src/rain.js) projects the triangles of the ground, rocks and logs onto a 512 × 512 grid covering a square 6.4 m across. Each cell spans 1.25 cm and stores the highest point at that location. Rain, hail, snow cover and ground mist all use this height map.

The engine builds the map once. The GPU can then look up a height with a single texture read. The map can only represent one surface at each location. A drop above a log hits the wood even if you can see the ground through a gap beneath it.

### Rain, lightning and hail

The **rain** particle shader and [land.js](../src/land.js) share the GLSL function `rainHit`. Given a grid cell and time, it returns a repeatable impact position, a random seed and a signed age in seconds relative to contact. The falling drop, splash and ripple in the ground’s surface normal all meet at the same point. Nearby drops spread out and fade as they fall out of focus.

For each **lightning** strike, [lightning.js](../src/lightning.js) builds the main channel and branches in valley coordinates. Successive pulses follow the same path. The clouds brighten before the peak flash, which lights up slopes, puddles and foreground objects. Each of the nine strikes has its own depth, power and delay before thunder.

When placing **hailstones**, [hail.js](../src/hail.js) favors sheltered hollows and skips slopes too steep to hold ice. Each instance stores the points for two bounces and a final resting place. The shader interpolates the flight path and shrinks the radius as the ice thaws, accounting for exposure and heat from the fire. Hailstones can linger on the ground long after the last impact.

### Snow and thaw

[flurries.js](../src/flurries.js) separates the flakes tumbling in front of the fire from sheets of snow farther down the valley. Each size class has its own fall speed, response to gusts and apparent width.

[snowpack.js](../src/snowpack.js) filters the height map at several radii. Comparing the local relief with its wider surroundings distinguishes sheltered pockets from exposed ridges. A mesh stores the buried base height, peak snow depth, sensitivity to melting and the gradient of each quantity. As the snow cover changes, the vertex shader moves the vertices and recomputes their normals. A mask clears residual snow from steep faces. Fine ice grains catch the sun at particular viewing angles.

Separate curves govern falling snow (`snow`), accumulation (`pack`) and thaw (`melt`). The ground stays white after the snowfall ends. Heat exposes the stones around the fire first, then the wet ground reappears.

## Lens

Once the scene is composited, the renderer draws water and snow on the lens in screen space. Each impact has a timestamp and normalized coordinates measured from the top left. The marks stay on the glass when you pan. Their radii scale with resolution to keep their apparent size consistent in portrait and landscape.

[lens.js](../src/lens.js) uses the age of each raindrop to time its first slide, a pause and a second slide. The head and trail of the drop bend the view by offsetting the scene texture lookup. Highlights respond to lightning. The renderer redraws only the small patches of wet glass.

[lens-snow.js](../src/lens-snow.js) combines three soft shapes into each patch of snow, with a dense core and a weaker clump off center. The outline shifts as the flake approaches the glass. It sticks and fades in place. The surrounding landscape stays sharp and the rain refraction pass remains idle.

## Dawn

`morningAt` uses solar time. Dew begins to form at 3 a.m. and disappears just before 8:40 a.m. Mist starts rising around 5 a.m. and disperses shortly after 10 a.m. Both curves continue smoothly as the soundtrack loops midway through dawn.

[grass.js](../src/grass.js) uses an independent pseudorandom sequence to select exposed nodes on existing stems. Each bead of dew shares its stem’s position, wind amplitude and phase. The GLSL function `bentStem` bends both together under gusts and the weight of snow. The glint depends on the camera position, sun direction and bend of the stem. The depth test hides buried beads.

[evaporation.js](../src/evaporation.js) anchors eight volumes in damp hollows. The shader slices each volume perpendicular to the viewing direction, stretches the slices to fit the patch and draws them from back to front. The [sky’s 3D noise texture](rendering.md#sky) supplies the eddies. Moisture, thaw and heat control the density. Rocks block the mist from view and backlighting makes its edges easier to see.

## Sound

### Synthesizing the soundscape

[ambience.mjs](../scripts/ambience.mjs) synthesizes stereo audio at 48 kHz. Filtered bands of noise produce the wind. Splitting wood excites short resonances. Splashes rise in pitch, hailstones produce shorter impulses and each bird call follows its own pitch contour. Thunder combines a shock front with several delayed arrivals that depend on the distance to the bolt. Each family of sounds uses an independent pseudorandom sequence, so changing the fire leaves the wind and rain intact.

The visuals and the synthesizer share the `STRIKES` and `POPS` events. The generator checks both channels to ensure the fire falls silent at the last ember and remains audible under the snow. It writes the synthesized track to `audio/ambience.mp3`.

[mix.mjs](../scripts/mix.mjs) fades the music in over five seconds and out over three, mixes in the ambience and limits the peaks. Vite embeds the finished 224 kbit/s stereo MP3, [audio/campfire.mp3](../audio/campfire.mp3), in the JavaScript module.

### Keeping sound and motion in sync

[music.js](../src/music.js) starts the silent preview on the browser’s clock. After the first user gesture, Web Audio decodes the mix and takes over at the current playhead position. The player sets the playback rate to `buffer.duration / DURATION` to compensate for small differences in decoded length. A drop in frame rate leaves the next thunderclap on time.

When you drag the playhead backward, the player copies a short stretch of PCM samples from each channel in reverse order. It overlaps 169 ms grains, slows each one down and applies a volume envelope to soften the edges. If playback was running before the drag, it resumes at the new position when you release the playhead.

## Tuning

| Change | Where to edit | What to check |
| --- | --- | --- |
| Move a lightning strike | Edit `t`, `x`, `depth`, `power` or `delay` in `STRIKES` | Rebuild the mix and listen for the delay between the peak flash and the thunder |
| Adjust how the fire rekindles | Update `heat`, `REKINDLE` and `fireSoundAt` together | Compare the fire at 31, 36 and 43 seconds |
| Adjust the snowfall | Tune `snow`, `pack` and `melt` separately in `weatherAt` | Watch the flakes fall, the sky clear at night and the rocks emerge |
| Move the mist | Edit the X and Z coordinates, horizontal radii, height and moisture in `patches` | Check both ends of the camera’s pan range at 4 and 52 seconds |
| Add more dew | Adjust the node selection in `makeDew` | Inspect the stems at 139 seconds and again in sunlight |
| Change a mark on the lens | Edit `impacts` in `lens.js` or `contacts` in `lens-snow.js` | Check the center of the image and the transition to the aurora at 82 seconds |

### Reproducing a view

Open [review mode](https://lazyluigi.github.io/campfire/?review&t=4) and run these lines one at a time in the browser console. The first argument to `frame` is playback time in seconds. The second overrides the solar hour. Pass `undefined` to follow the score.

```js
window.campfire.frame(4, undefined, {pan: -0.54, lift: 0, zoom: 1})
window.campfire.frame(52, undefined, {pan: 0.54, lift: 0.25, zoom: 0.8})
window.campfire.frame(82, undefined, {pan: 0, lift: 0, zoom: 1})
window.campfire.play()
```

Review mode keeps audio off for [profiling](rendering.md#profiling). Open the [regular scene](https://lazyluigi.github.io/campfire/) to hear the mix.

### Rebuilding audio and exporting video

The included mix is enough to run the demo, build `dist/campfire.html`, test playback and export the full sequence. The repository excludes the isolated music track.

To rebuild the mix, place the 143.2-second music source at `audio/Rubato晨光.mp3` and run `npm run ambience` with FFmpeg installed. **This overwrites `audio/campfire.mp3`.** If you use another composition, adjust the duration, fades and credits before mixing. To regenerate only the ambient sounds, run `node scripts/ambience.mjs`.

The optional [film.mjs](../scripts/film.mjs) exports require Chrome with WebCodecs and FFmpeg. They run independently of the build and deployment workflow.

| Command | Output |
| --- | --- |
| `npm run film:story` | All three days with the included mix |
| `npm run film` | A short, silent shot |
| `npm run film:music` | The short shot with music, using the isolated track |
