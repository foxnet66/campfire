# From a blade of grass to the ridgeline

[Campfire](../README.md) · [Terrain](#terrain) · [Vegetation](#vegetation) · [Sky](#sky) · [Lighting](#lighting) · [Post-processing](#post-processing) · [Profiling](#profiling)

One frame has to show both a dewdrop a few millimeters across and glaciers more than ten kilometers away. Campfire gives the valley and the campsite separate depth ranges and chooses how much geometry to draw based on how large objects appear on screen.

To follow a frame through the renderer, start with [`draw` in main.js](../src/main.js) and continue in [cinema.js](../src/cinema.js). The Y axis measures elevation in meters. The valley extends along the negative Z axis.

1. The simulation updates the shader uniforms shared across materials and prepares the shadow maps.
2. A copy of the camera renders `valley` into the main render target, with clipping planes at **3 m and 35,000 m**.
3. `clearDepth()` clears the depth buffer and keeps the valley’s color. The original camera draws the campsite (`scene`) into the same target, with clipping planes at **0.028 m and 104 m**. This shorter range gives the depth buffer enough precision to resolve small height differences at ground level.
4. Bloom, compositing and lens effects complete the frame.

The depth reset places everything in the campsite in front of the valley. Add a fog bank to `valley` if a mountain should hide it. Add it to `scene` if it should weave between the stones around the fire.

## Terrain

### From ridge profiles to mountain faces

In [mountains.js](../src/mountains.js), `foothills`, `snowline`, `ramparts` and the spur profile define seven ridgelines using landmarks in the opening view. The `slope` function converts horizontal screen coordinates to bearings and builds a grid that extends into the valley. Each end curves around the camp to roughly 120° from the center of the view. Vertex spacing increases toward the back. Even on a wide screen, the camera can pan without exposing a vertical edge.

Erosion runs once, when the meshes are built. Noise at several frequencies from [noise.js](../src/noise.js) folds the ridges. The `cirques` profiles carve out shelves below the peaks. In `drainage`, two gullies converge and widen into a debris fan. The shader reads the signed `chute` attribute to distinguish the channel (positive) from the deposit (negative). The `firn` attribute marks pockets of compacted snow. Both attributes let the materials follow the contours of the terrain.

The seven grids contain **2,595,440 triangles** before culling. Each slope stays in a single mesh. Its index buffer runs in column order, so `trimSlopes` can precompute a bounding box for each strip of 32 columns and use `setDrawRange` to skip offscreen strips at either end. It repeats the visibility test for the light camera because a peak outside the frame can still cast a shadow into it.

To move a mountain pass, edit the ridge control points first, then adjust the nearby cirques and avalanche paths. Check both ends of the camera’s pan range on a wide screen and inspect the [shadows at sunrise](https://lazyluigi.github.io/campfire/?t=4). Adding subdivisions alone won’t move a misplaced silhouette.

### River currents and rock surfaces

[river.js](../src/river.js) varies the river’s course, bank widths and terraces independently. The grid is densest at the water’s edge. The second texture coordinate stores distance along the winding channel. The shader subtracts `1.6 * cloudTime` from that coordinate so ripples follow the bends. It estimates reflections from the sky and light sources without rendering the landscape a second time.

At the campsite, [land.js](../src/land.js) divides each axis into 278 intervals, with the tightest spacing near the fire. The ground starts at `heightAt(x, z)`. Fine variations in the soil displace the vertices, and vertex colors darken the ground where stones touch it. The renderer draws granite blocks and flakes of schist in separate batches.

The `geology` function extends `MeshStandardMaterial` through `onBeforeCompile`. It projects the granite texture onto three planes and blends the samples according to the surface normal. This keeps the grain from stretching on steep faces. The shader uses `dFdx` and `dFdy` to perturb the normal with fine surface detail. A film of water darkens the diffuse color and reduces roughness. The flame’s reflection depends on the viewing angle and how much firelight reaches the rock.

## Vegetation

### Choosing a spruce model

[forest.js](../src/forest.js) uses barycentric interpolation to place each spruce directly on a terrain triangle. A skyline divided into 1,024 horizontal bins lets the generator skip trees hidden behind nearer slopes. Fixed random seeds keep the clearings in the same places across reloads.

The `plant` function estimates each tree’s projected height using a reference focal length of 1,350 pixels. It selects a model **once, at planting time**, so trees stay in the same batch as the camera moves. Each instance supplies the shader with a root position, height, orientation, spread and tint.

| Projected height at the reference focal length | Hillside spruces | Triangles per tree | Total triangles |
| --- | ---: | ---: | ---: |
| Over 26 px | 652 | 56 | 36,512 |
| Over 12 px and up to 26 px | 4,809 | 24 | 115,416 |
| Up to 12 px | 28,134 | 8 | 225,072 |
| **All three batches** | **33,595** | | **377,000** |

These counts use the current seeds. The 2,520 trees on the river terraces form a separate batch. For the 16 foreground spruces, [firs.js](../src/firs.js) generates tapered trunks and three-dimensional branches and combines them into a single mesh. If you expand the zoom range, check the thresholds in `plant` and inspect the branches visible below the ridge.

To recalculate the hillside totals after a change, open your build with `?review&t=4` and run this in the browser console.

```js
console.table(window.campfire.forest.group.children.map(({ name, geometry }) => ({
  batch: name,
  trees: geometry.instanceCount,
  triangles: geometry.instanceCount * geometry.index.count / 3
})))
```

### Grass and dew in the wind

In [grass.js](../src/grass.js), `makeRibbons` builds a ribbon along each stem and turns its cross section toward the camera. When a blade projects to less than a pixel, the shader widens it and reduces its opacity proportionally. This preserves coverage, keeping the blades from flickering or looking thicker in the distance. The camera’s limited orbit around the fire makes it practical to sort the transparent curves just once at load time.

`makeDew` samples points along those same curves. The drops and stems call `bentStem` with identical bending parameters. Make changes to wind deformation in this shared function so the [dewdrops at dawn](effects.md#dawn) stay attached.

## Sky

At startup, [sky.js](../src/sky.js) generates a seamless 3D texture with 64³ RGBA texels. At 8 bits per channel, the volume takes 1 MiB. It combines interpolated noise with distances to the nearest cell centers. Several shaders reuse this volume, varying the sampling frequency and direction of drift.

**Above the valley**, the sky shader marches along the view ray through a cloud layer, measuring distance in kilometers. `bank` sets the cloud envelope, `roll` distorts the volume and `material` erodes the edges. Fine detail drifts at a different speed from the main cloud mass. The shader takes up to 63 logarithmically spaced steps, stopping when the ray leaves the layer or almost no light gets through. In dense regions, three extra samples toward the light source estimate how much of the cloud lies in shadow.

**Between the slopes**, [clouds.js](../src/clouds.js) draws each cloud bank as 16 transparent slices, ordered back to front. Depth testing lets treetops and rock poke through the clouds. Two copies of each bank, half a cycle apart, crossfade as they drift. The `cells` array sets each bank’s center, semi-axes, tilt, optical depth and horizontal speed in meters per second.

**At night**, `nightSky` rotates the stars and the Milky Way by 5° per solar hour. Centering the angle on midnight moves the reset to noon, when daylight hides it. A pixel’s angular footprint sets the minimum star size. During the [aurora](https://lazyluigi.github.io/campfire/?t=82), `northernLights` combines light from folded ribbons at different altitudes. The shader skips this function while the aurora is inactive.

## Lighting

**At the campsite**, [sun.js](../src/sun.js) combines a hemisphere light and a directional light. The sun, moon and lightning share the directional light’s shadow camera and its 2,048 × 1,536 shadow map. Changes in solar time and lightning strikes trigger updates.

**In the valley**, [atmosphere.js](../src/atmosphere.js) renders a separate orthographic depth map of the terrain. To draw shafts of light, the shaders sample this map at 12 points along the view ray. A small offset to the first sample helps prevent visible bands. Once the storm front blocks direct light, the shaders skip these lookups.

**For atmospheric perspective**, [air.js](../src/air.js) adjusts haze with distance and elevation. Light transmission falls exponentially with distance, more rapidly in the damp valley air. A ridge therefore retains more contrast at its crest than at its base.

## Post-processing

[cinema.js](../src/cinema.js) isolates highlights on the first downsampling pass. The four bloom levels have 1/4, 1/8, 1/16 and 1/32 of the main image’s width and height. Together they contain about 8.3% as many pixels as the main target. Blending them produces a broad glow at low cost.

The compositing pass combines heat distortion above the [fire](effects.md#fire), bloom and vignetting. ACES Filmic tone mapping compresses the highlights, then the shader converts the result to the display color space.

The 3D lookup table in [winter-grade.js](../src/winter-grade.js) runs **after the color conversion**. Its 25³ entries cool the midtones while preserving warm hues. A little dithering in the darkest parts of the night scene reduces color banding. [Drops and snow on the lens](effects.md#lens) render last.

## Profiling

[main.js](../src/main.js) chooses a rendering profile at startup using the CSS media query `(pointer:fine)`. The query tests the precision of the primary pointing device. GPU speed and viewport width play no part in this choice, so narrowing a desktop Chrome window leaves the pointer profile unchanged.

| Default setting | Fine pointer | Other devices |
| --- | ---: | ---: |
| Main render target pixel cap | 2.9 MP | 1.2 MP |
| MSAA samples for the HDR target | 4 | 0 |
| Terrain shadow map | 1,536 × 1,536 | 896 × 896 |
| Distant raindrops | 12,400 | 6,500 |
| Snowflake instances | 21,400 | 13,900 |
| Snow mesh spacing on the height grid | 1 cell | 2 cells |
| Slices per volume of ground mist | 16 | 11 |

On resize, the renderer calculates the scale from the device pixel ratio, the pixel cap and the viewport area in CSS pixels.

```js
const scale = Math.min(devicePixelRatio, Math.sqrt(pixelCap / (innerWidth * innerHeight)))
```

Without `EXT_color_buffer_float`, the main target falls back to 8 bits per channel with multisampling disabled. To isolate the cost of resolution and multisampling, use `?scale=1&msaa=0` as a baseline, then change one parameter at a time. An explicit scale bypasses the automatic pixel cap.

### Measuring frame intervals

Run [inspect.mjs](../scripts/inspect.mjs) from the repository root.

```sh
PERF=1 W=1280 H=516 node scripts/inspect.mjs 4 23.68 82
```

The script sets the scale to 1, captures a still at each timestamp in seconds, then resumes playback at the **last timestamp only**. In this example, playback resumes at 82 seconds. The script discards the first 10 frame intervals and measures the next 120.

To compare clear skies with the storm, run two separate tests on the same hardware at the same viewport size.

```sh
PERF=1 W=1280 H=516 node scripts/inspect.mjs 4
PERF=1 W=1280 H=516 node scripts/inspect.mjs 23.68
```

Compare the median and 95th percentile (`p95`) in milliseconds. These intervals include browser scheduling time.
