# Puzzle Lab

A static, modular 3D puzzle playground. Phase 1 includes Cube 3×3 with 27 rounded cubies, 54 individual stickers, animated turns, mouse/touch gestures, scramble, undo, and a timed solving session.

## Run

From this directory, run any static HTTP server:

```sh
python -m http.server 8000
```

Open **http://localhost:8000**. No installation, package manager, or build step is required. Opening the HTML as a `file://` URL is not supported by browser ES module security rules.

Three.js 0.170.0 and its addons load through the pinned jsDelivr import map in `index.html`. The browser needs internet access to that CDN, WebGL, and a modern browser supporting import maps and native `<dialog>`. Geist and Geist Mono load from Google Fonts, with system fallbacks. There are no downloaded images or audio files, dependencies to install, or build steps.

## UI

The page uses a flat warm-grey studio backdrop, Geist text, and Geist Mono numbers. Desktop has a registry-driven text navigation, a left headline, bottom-left timing and controls, and a cube framed in the right portion of the viewport. Pyramid and Tiles are static coming-soon entries. Mobile centers the cube above the controls, condenses navigation, and shows the headline only after a solve. The page stays within the viewport and respects the bottom safe area.

The headline uses 76px type, reduced only when the available desktop height cannot accommodate it above the statistics. Its left column ends at 40% of viewport width minus 16px. Camera view offsets place the cube center at 72% width and 46% height. A conservative 2.56-unit bounding sphere constrains zoom: its leftmost projected point is at least 46% width plus 16px, leaving a minimum 77.6px gap at 760px width. The initial cube height is approximately 46% of viewport height at the product angle; narrow or unusually tall viewports constrain size by available width. The same bound protects the layout at every orbit angle and through layer turns. Mobile clears the desktop offset and computes a centered view above the controls.

Rendering uses Three.js Neutral tone mapping, exposure 1, sRGB output, a RoomEnvironment at intensity 0.8, and one white directional key at intensity 1.6. A transparent radial canvas texture beneath the cube provides a soft contact shadow. Body and sticker materials use the specified studio colors and roughness. Device pixel ratio is capped at 2.

Scramble arms the timer; the first layer turn starts it. Undo and Reset retain their existing behavior. A timed solve crossfades the headline to the result, changes Scramble to Again, and moves the camera through one full azimuth orbit over 1.8 seconds. Puzzle coordinates stay unchanged. After six seconds without input the camera turns at speed 0.6; pointer or keyboard input stops it. Reduced motion disables UI entrances, transitions, idle rotation, and the solve orbit. Existing reduced-motion layer turns remain unchanged.

The help button opens a native modal sheet with controls and an Off/On sound toggle. Escape and outside clicks close it, focus stays inside while open, and focus returns to the help button. Sound defaults off and uses quiet synthesized layer clicks and a solve chime. The first user layer move permanently hides the hint for the page session, including across resets and scrambles.

## Play

- Drag a visible cubie face to turn its layer. Drag the background to orbit. Scroll or pinch on the background to zoom. The first face gesture owns its pointer until release.
- Press **U D L R F B** for clockwise face turns, as seen looking at that face from outside. Hold **Shift** for the prime/inverse turn (for example, Shift+R gives R′). Keys work without Caps Lock: physical R means R; Shift+R means R′.
- **M E S** turn the middle slices. **X Y Z** rotate the entire cube following the R, U, F directions respectively. Shift reverses these too.
- **Scramble** queues 25 random quarter turns with no consecutive repeated face. Inputs are locked while scrambling; **Reset** remains available.
- The timer is armed when scrambling finishes and starts when the first user layer turn begins. Executed layer turns, including undo and slice turns, count as moves. Whole-cube rotations and scramble moves do not count (the existing cube behavior is unchanged).
- **Undo** reverses the last completed user turn; scramble turns are excluded from history. Undo is available when the queue is idle. **Reset** immediately cancels any animation, clears history and timing, and restores the solved cube while preserving the camera view.
- Completing a scrambled cube stops the timer and shows the result. Free play is untimed. Reduced-motion preferences shorten turn animations.

## Structure

```text
index.html                     Page shell and pinned import map
css/style.css                  Studio layout, responsive sizing and motion
js/main.js                     Rendering, environment, camera, input routing, navigation
js/puzzles/registry.js          Puzzle descriptors and factories
js/puzzles/Puzzle.js            Base puzzle lifecycle and input contract
js/puzzles/cube/CubePuzzle.js    Cube geometry, move queue, gestures, solved detection
js/ui/hud.js                    Preserved HUD API, timing, counters and headline results
js/ui/dialogs.js                Modal lifecycle, focus trapping and restoration
js/ui/sound.js                  Opt-in synthesized Web Audio
```

`main.js` creates the shared `{ scene, camera, renderer, controls, hud }` context. Puzzles own their objects and GPU resources and remove/dispose them when switched. The host owns rendering, lighting, the ground, and pointer capture. The HUD does not know cube notation or geometry.

Each turn attaches a layer to one pivot, eases its rotation, then reattaches cubies. Positions snap to the integer lattice; rotation matrices snap to signed permutation matrices before being converted back to normalized quaternions. This preserves the 24 legal cube orientations without accumulated floating-point drift. Solved detection groups all 54 stickers by their world-space normal and requires exactly nine stickers of one color on each of six faces, including after whole-cube rotations.

## Add a puzzle

1. Create `js/puzzles/<puzzle-id>/<YourPuzzle>.js`. Import and extend `Puzzle` from `../Puzzle.js` (adjust the relative path if needed).
2. Accept the shared context with `constructor(ctx) { super(ctx); }`. Build scene objects in `mount()`, and remove objects and dispose owned geometries/materials/textures in `dispose()`.
3. Implement `update(dt)` (seconds), `scramble()`, `reset()`, `undo()`, and `isSolved()`. Keep all animation in `update`; the host already owns the render loop.
4. Implement `onPointerDown(event, raycaster)`, returning `true` when the puzzle consumes the pointer. Use `onPointerMove` and `onPointerUp` to handle its gesture and cancellation. Empty-space gestures should return `false` so OrbitControls can orbit. Optionally implement `onKeyDown(event)`; ignore modifier shortcuts and call `preventDefault()` only for recognized keys.
5. Use `ctx.hud.reset()`, `scrambling()`, `ready()`, `userMove()`, and `solved()` to manage the session. Update action availability with `setAvailability({ busy, canUndo })`. The host calls `hud.update()` every frame.
6. Import your class in `registry.js` and append a descriptor:

   ```js
   { id: 'your-puzzle', name: 'Your puzzle', description: 'A short description.',
     create: ctx => new YourPuzzle(ctx) }
   ```

7. Reload. The text navigation automatically includes the new puzzle. Check switching both ways, disposal, resizing, keyboard input, and pointer cancellation on touch devices. Adjust puzzle-specific help text and the canvas accessibility label if the new puzzle has different controls.

## Limitations

- This is a local single-session playground: no saved sessions, solver, or accounts.
- A drag starts only on an exposed outer surface; background touches orbit. One layer is selected per drag, and twists are queued serially.
- Frame rate depends on device/GPU. Pixel ratio is capped at 2 and geometry/materials are shared.
- The CDN dependency means a first offline visit cannot load the 3D scene. A visible loading error is shown for failed imports or WebGL initialization.

## Verification in the development sandbox

Run syntax checks on all JavaScript files with PowerShell:

```powershell
Get-ChildItem js -Recurse -Filter *.js | ForEach-Object { node --check $_.FullName }
```

All JavaScript files pass syntax checks. The three dependency-free UI tests pass (`node --test tests/ui.test.mjs`), covering timing/replay, help focus trapping/restoration, and opt-in audio. Removed-feature scans return no matches. CubePuzzle changes are restricted to face colors and material parameters; its notation, queue, drag math, snapping, scramble, undo, reset, and solved detection are preserved. The capture-phase cube-versus-orbit routing remains unchanged in `main.js`. The base Puzzle class and registry are unchanged.

The sandbox cannot load the CDN, so Chrome visual verification remains for the lead. Check 760x560 through 2560x1440 desktop sizes, mobile portrait and landscape, font loading, safe areas, white/yellow separation, focus restoration, reduced motion, and solve/replay. Interaction regression checks: turn each face four times; undo mixed face/slice moves; reset during scrambling; test face dragging and background orbit; and verify a solved cube remains solved after X/Y/Z rotations.
