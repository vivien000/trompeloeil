# Simulating depth perception with face tracking

[Motion parallax](https://en.wikipedia.org/wiki/Depth_perception#Monocular_cues) is created by the apparent relative motion of objects when an observer moves. It's one of the monocular cues that enable depth perception. This [demo](https://vivien000.github.io/trompeloeil/) simulates this phenomenon thanks to [MediaPipe Tasks Vision](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker) and [three.js](https://threejs.org/).

![Screenshot](screenshot.gif "Screenshot")

## Usage

Launch the [demo](https://vivien000.github.io/trompeloeil/) in any modern desktop or mobile browser. To run locally, either open `index.html` directly or serve the folder over HTTP (e.g. `python3 -m http.server 8000`) to use the local Meshopt/WebP-compressed `.glb` assets and Web Worker face-tracking pipeline. If no webcam is available (or camera permission is declined), the app automatically falls back to interactive mouse, touch, or device-tilt parallax.

### Controls & Keyboard Shortcuts

- **Model selector** (`?object=0|1|2`): Switch between the *Spaceship*, *Parrot*, and *Van Gogh* 3D scenes.
- **Room Grid (`G` or `?room=0|1`)**: Toggle the 3D virtual window tunnel anchored to the screen borders.
- **3D Depth (`D` or `?distanceMethod=0|1|2|3`)**: Toggle dynamic camera-to-face distance tracking.
- **Recenter (`R`)**: Calibrate your current seating and webcam position as the neutral viewing axis.
- **Pointer Mode**: Switch anytime between webcam head tracking and mouse/touch/tilt parallax.
- **Hide UI (`C` or `?controls=0`)**: Hide all overlays to keep only the 3D viewport.

## How it works

### Off-axis (head-coupled) frustum projection

Rather than rotating a symmetric perspective camera toward the origin—which tilts the virtual image plane away from the physical monitor and introduces keystone distortion—the Three.js camera remains perpendicular to the display (`z = 0`) and updates an **asymmetric perspective frustum** (`Matrix4.makePerspective`) every frame from the observer's `(x, y, z)` eye position. Points on the `z = 0` plane stay locked to the physical screen bezel while deeper (`z < 0`) and pop-out (`z > 0`) geometry exhibits accurate motion parallax across any window aspect ratio.

### Real-time face tracking in a Web Worker & 1€ filtering

Face detection runs off the main thread inside a dedicated Web Worker using `OffscreenCanvas`, transferable `ImageBitmap` frames, and MediaPipe's `FaceLandmarker` (or `FaceDetector` via `?blaze=true`).

To eliminate landmark micro-jitter when the viewer's head is stationary without adding lag during fast movement, the estimated 3D eye coordinates are filtered with an adaptive **1€ Filter** (Casiez et al., CHI 2012). Camera-to-face distance can be held constant (`?distanceMethod=0`, default) or estimated dynamically from the 3D facial transformation matrix (`?distanceMethod=3` / **3D Depth** button), iris diameter (`?distanceMethod=1`), or bridge-to-forehead span (`?distanceMethod=2`).

## Limitations

A flat 2D display without lenticular optics or active shutter glasses can only render a single viewpoint at a time, so the illusion works for one primary observer at once.

## Acknowledgements

I was inspired by this [classic demo](https://youtu.be/Jd3-eiid-Uw) (2007!) from [Johnny Lee](https://twitter.com/johnnychunglee).

Thanks to Google, the MediaPipe / TensorFlow.js communities, and the three.js community for making available such cool libraries. I used [Discover three.js](https://discoverthreejs.com/), a great interactive book by [Lewy Blue](https://twitter.com/lewy_blue), to get started with three.js. Thanks also to my friend Fabien for his feedback.

I’m grateful to Jason Mayes and the TensorFlow Team for having selected this project as a [TensorFlow Community Spotlight winner](https://twitter.com/TensorFlow/status/1347679140468543491).

![TensorFlow Community Spotlight](spotlight.png)

Credits for the 3D models (optimized with Meshopt and WebP):
- [Tie Interceptor](https://skfb.ly/6oZzr) by [StarWars-Universe](https://sketchfab.com/SWU) shared under a [CC Attribution-NonCommercial-ShareAlike](http://creativecommons.org/licenses/by-nc-sa/4.0/) license
- [Parrot](https://github.com/mrdoob/three.js/tree/dev/examples/models/gltf) by [three.js](https://threejs.org/) shared under the [MIT license](https://github.com/mrdoob/three.js/blob/dev/LICENSE)
- [Van Gogh 3D](https://sketchfab.com/3d-models/van-gogh-3d-be055097ec1942269450952a3983098d) by [federico.lorenzin](https://sketchfab.com/federico.lorenzin) shared under a [CC Attribution](https://creativecommons.org/licenses/by/4.0/) license
