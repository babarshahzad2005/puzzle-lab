# Puzzle Lab

**Play it live: https://babarshahzad2005.github.io/puzzle-lab/** · Today's puzzle: https://babarshahzad2005.github.io/puzzle-lab/#daily

A static, modular 3D puzzle playground with Cube (2×2, 3×3, 4×4), Pyramid, and Tiles (3×3, 4×4, 5×5). The cubes have 8, 26, and 56 surface cubies and 24, 54, and 96 stickers respectively. Pyramid has 14 visible pieces and 36 stickers. Includes live mouse/touch dragging, keyboard moves, scramble, undo, and timed solving sessions.

## Run

From this directory, run any static HTTP server:

```sh
python -m http.server 8000
```

Open **http://localhost:8000**. No installation, package manager, or build step is required. Opening the HTML as a `file://` URL is not supported by browser ES module security rules.

Three.js 0.170.0 and its addons load through the pinned jsDelivr import map in `index.html`. The browser needs internet access to that CDN, WebGL, and a modern browser supporting import maps and native `<dialog>`. Geist and Geist Mono load from Google Fonts, with system fallbacks. There are no audio files, dependencies to install, or build steps. Local app icons are generated with Pillow.

## UI

The page uses a flat warm-grey studio backdrop, Geist text, and Geist Mono numbers. Desktop has a registry-driven text navigation, a left headline, bottom-left timing and controls, and a cube framed in the right portion of the viewport. Cube, Pyramid and Tiles are active family buttons. Mobile centers the cube above the controls, condenses navigation, and shows the headline only after a solve. The page stays within the viewport and respects the bottom safe area.

The headline uses 76px type, reduced only when the available desktop height cannot accommodate it above the statistics. Its left column ends at 40% of viewport width minus 16px. Camera view offsets place the cube center at 72% width and 46% height. A conservative bounding sphere (2.56 units for 3×3, scaled by N/3 for other sizes) constrains zoom: its leftmost projected point is at least 46% width plus 16px, leaving a minimum 77.6px gap at 760px width. The initial cube height is approximately 46% of viewport height at the product angle; narrow or unusually tall viewports constrain size by available width. The same bound protects the layout at every orbit angle and through layer turns. Mobile clears the desktop offset and computes a centered view above the controls.

Rendering uses Three.js Neutral tone mapping, exposure 1, sRGB output, a RoomEnvironment at intensity 0.8, and one camera-relative upper-left-front white directional key at intensity 1.6, plus a weak bottom fill. A transparent radial canvas texture beneath the cube provides a world-fixed soft contact shadow, fading as the camera approaches and passes below the floor. Body and sticker materials use the specified studio colors and roughness. Device pixel ratio is capped at 2, or 1.5 when deviceMemory or hardwareConcurrency is at most 4. Rendering pauses while the document is hidden; animations resume without consuming hidden time, while solve timing uses wall-clock time.

Scramble arms the timer; the first layer turn starts it. Undo and Reset retain their existing behavior. A timed solve crossfades the headline to the result, changes Scramble to Again, and moves the camera through one full turn around the world vertical axis over 1.8 seconds. Puzzle coordinates stay unchanged. After six seconds without input the camera turns slowly around its world vertical axis; pointer or keyboard input stops it. Reduced motion disables UI entrances, transitions, idle rotation, and the solve orbit. Existing reduced-motion layer turns remain unchanged.

The size switcher sits under the desktop headline and above the mobile timer. Selection is restored from #2, #3, #4, #pyramid, or #tiles-3 / #tiles-4 / #tiles-5 (#tiles opens 4×4; unknown hashes normalize to #3); switching resets the session and crossfades the size-specific headline over 300ms. Camera distance and zoom limits scale with the bounding radius while cubie size remains 1 and the cube group remains unscaled.

The help button opens a native modal sheet with controls and an Off/On sound toggle. Escape and outside clicks close it, focus stays inside while open, and focus returns to the help button. Sound defaults off and uses quiet synthesized layer clicks and a solve chime. The first user layer move permanently hides the hint for the page session, including across resets and scrambles.

## Personal bests

Timed solves after a scramble are saved locally per puzzle id (up to 100); free play is never recorded. Below the session line, Best shows the fastest saved solve and Avg of 5 drops the fastest and slowest of the latest five, averaging the middle three. Times truncate to tenths. Select this line to open the latest 20 solves and clear just the current puzzle with an inline confirmation. A new best appears in the solved headline, or briefly in the mobile stats line. Storage failures are silent; history stays on this browser and device.

## Play

Daily play is described in the Daily section below; these controls describe regular play.

- Drag a visible cubie face to turn its layer live. At 6px the axis and layer lock; 1.6 world units turn 90 degrees, capped at 180 degrees either way. Release snaps to the nearest quarter turn, with a directional flick above 0.003 world units/ms over the last approximately 80ms rounding onward once the angle reaches 20% of a quarter turn. Settling takes 90-160ms; pointer cancellation or window blur returns the layer to zero without a move. Drag the background to turn the upright view at about 0.45 degrees per CSS pixel. Horizontal drag gives unlimited yaw (drag right turns the puzzle right); drag down raises the elevation. Cube and Pyramid clamp elevation to -80 through +80 degrees, including access to the bottom; Tiles clamps to +20 through +88 degrees. Release coasts with separate yaw/pitch inertia and smooth braking near pitch limits. The camera never rolls or flips. Scroll or pinch on the background to zoom; two fingers only zoom. Double-click or double-tap the background to restore the default upright view over 500ms (instant with reduced motion). The first face gesture owns its pointer until release.
- Press **U D L R F B** for clockwise face turns, as seen looking at that face from outside. Hold **Shift** for the prime/inverse turn (for example, Shift+R gives R′). Keys work without Caps Lock: physical R means R; Shift+R means R′.
- **M E S** turn the middle slices on 3×3 only; even sizes ignore them and hide the help row. **X Y Z** rotate the entire cube following the R, U, F directions respectively. Shift reverses these too.
- **Scramble** queues 11, 25, or 40 random quarter turns for sizes 2, 3, or 4. No consecutive turns share an axis and layer. The 4×4 scramble includes inner-layer turns. Inputs are locked while scrambling; **Reset** remains available.
- The timer is armed when scrambling finishes and starts when the first user layer turn begins (at release for a nonzero live drag). A zero-turn release or cancelled gesture never starts timing, counts, or clicks. A committed half turn counts as one move and one history entry; undo reverses both quarter turns together. Executed layer turns, including undo and slice turns, count as moves. Whole-cube rotations and scramble moves do not count (the existing cube behavior is unchanged).
- **Undo** reverses the last completed user turn; scramble turns are excluded from history. Undo is available when the queue is idle. **Reset** immediately cancels any animation, clears history and timing, and restores the solved cube while preserving the camera view.
- Completing a scrambled cube stops the timer and shows the result. Free play is untimed. Reduced-motion preferences shorten turn animations.

## Structure

```text
index.html                     Page shell and pinned import map
css/style.css                  Studio layout, responsive sizing and motion
js/main.js                     Rendering, environment, camera, input routing, navigation
js/ui/orbitView.js              Upright orbit, inertia, zoom and view animations
js/ui/orbitViewMath.js          Dependency-free yaw/pitch, basis and damping math
js/puzzles/registry.js          Puzzle descriptors and factories
js/puzzles/Puzzle.js            Base puzzle lifecycle and input contract
js/puzzles/cube/CubePuzzle.js    Cube geometry, move queue, gestures, solved detection
js/puzzles/cube/cubeMath.js      Pure lattice, seeded scramble, and flick/snap math
js/puzzles/tiles/TilesPuzzle.js  Tray, number textures, slide animations and gestures
js/puzzles/tiles/tilesMath.js    Pure board, slides, parity, scramble and arrow mapping
js/ui/hud.js                    Preserved HUD API, timing, counters and headline results
js/ui/dialogs.js                Modal lifecycle, focus trapping and restoration
js/ui/sound.js                  Opt-in synthesized Web Audio
```

`main.js` creates the shared `{ scene, camera, renderer, controls, hud }` context. Puzzles own their objects and GPU resources and remove/dispose them when switched. The host owns rendering, lighting, the ground, and pointer capture. The HUD does not know cube notation or geometry.

Each turn attaches a layer to one pivot, eases its rotation, then reattaches cubies. Layers use integer indices 0 through N-1. Positions snap with round(p + (N-1)/2) - (N-1)/2, preserving half-integer coordinates for even sizes; rotation matrices snap to signed permutation matrices before being converted back to normalized quaternions. This preserves the 24 legal cube orientations without accumulated floating-point drift. Solved detection groups all 6×N² stickers by their world-space normal and requires exactly N² stickers of one color on each of six faces, including after whole-cube rotations.

## Add a puzzle

1. Create `js/puzzles/<puzzle-id>/<YourPuzzle>.js`. Import and extend `Puzzle` from `../Puzzle.js` (adjust the relative path if needed).
2. Accept the shared context with `constructor(ctx) { super(ctx); }`. Build scene objects in `mount()`, and remove objects and dispose owned geometries/materials/textures in `dispose()`.
3. Implement `update(dt)` (seconds), `scramble()`, `reset()`, `undo()`, and `isSolved()`. Keep all animation in `update`; the host already owns the render loop.
4. Implement `onPointerDown(event, raycaster)`, returning `true` when the puzzle consumes the pointer. Use `onPointerMove` and `onPointerUp` to handle its gesture and cancellation. Empty-space gestures should return `false` so OrbitView can turn the view. Optionally implement `onKeyDown(event)`; ignore modifier shortcuts and call `preventDefault()` only for recognized keys.
5. Use `ctx.hud.reset()`, `scrambling()`, `ready()`, `userMove()`, and `solved()` to manage the session. Update action availability with `setAvailability({ busy, canUndo })`. The host calls `hud.update()` every frame.
6. Import your class in `registry.js` and append a descriptor with this contract:

   ```js
   {
     id: 'pyramid',              // Stable statistics/history key and route for unsized puzzles
     family: 'pyramid',          // 'cube' | 'pyramid' | 'tiles'; one button per family
     navLabel: 'Pyramid',
     // size: 3,                // Sized families: cube #N, tiles #tiles-N routes
     headline: { title: 'The Pyramid.', lines: ['Fourteen pieces.', 'Four sides to settle.'] },
     help: [
       { keys: 'U L R B', label: 'Turn corners' },
       // Optional when(descriptor) predicate controls whether a row appears.
     ],
     create: ctx => new PyramidPuzzle(ctx),
   }
   ```

7. Expose `group` (a Three.js group) and `boundingRadius` (a conservative radius about its origin). The host raycasts the group's children for background gestures, fits the camera from the radius, and shares lighting, contact shadow, idle turntable, double-click view reset and solve orbit. Cube mobile fitting retains its existing size-aware projection; unsized puzzles use their bounding sphere. Optional `fitVertices` enables silhouette fitting at allowed orbit angles; `defaultView` sets reset orientation. `viewLimits = { minElevation, maxElevation }` sets elevation limits in degrees (inherited default -80/+80; Tiles overrides to +20/+88). Optional `floorY`, `shadowScale` and `shadowAspect` place the contact shadow. Keep `active`, `drag`, and `queue` available for host input/sound/idle coordination; queued layer moves have a non-null `layer`.
8. Navigation, routing, headline and puzzle-specific help come from the descriptor. Shared view/reset-view/zoom/undo/sound help stays in the shell; face help is hidden for Tiles. Cube and Tiles remember their last selected sizes during family switches (initially 3 and 4). The family size switcher collapses on desktop for Pyramid; mobile retains the same empty 40px slot for the solved headline. Verify switching, disposal, resize, keyboard, pointer cancellation and history isolation.

## Pyramid

Pyramid is a three-layer regular tetrahedron of edge length 3, centered at the origin with a flat yellow bottom. The order-three barycentric lattice produces four tip tetrahedra, six edge tetrahedra, four axial octahedra, and an unrendered inverted core. Each outside face has nine rounded triangular stickers: six upright and three inverted, 36 total. Bodies shrink 6% about their own centroids; stickers inset a further 12% and sit 0.004 units above the plastic. The other faces are green, red and blue. The default view reveals two sides and the apex; orbit underneath to reach yellow.

- **U L R B** turn the apex, front-left, front-right and back corner blocks clockwise looking from outside. **1 2 3 4** turn their tips. **Shift** reverses; **Ctrl/Cmd+Z** undoes. Cube face, slice and whole-cube rotation keys are not mapped on Pyramid.
- A block contains its tip, axial piece and three adjacent edges; a tip turn moves just the tip. Membership uses centroid projections against lattice-derived cutting planes.
- A face drag locks after 6px to the best aligned rotation tangent among that face's three corner axes that contain the hit piece. Tip hits use the tip depth. A 0.9-unit drag (about one third of the full face edge) equals 120 degrees. Release rounds symmetrically up to two turns; a flick faster than 0.003 world units/ms completes a first turn at least 20% underway. Tiny drags and cancellation return without moves or history.
- Scramble plays 11 block turns with no adjacent axis repeat, then independently chooses -1, 0 or +1 for each tip. Zero choices are skipped in playback. Tip and block turns each count as one move; a two-turn drag is one history entry. Undo removes the whole entry and decrements the count, matching current cube behavior.
- Turns animate on a pivot. After reattachment each piece snaps to the nearest of the 12 tetrahedral group quaternions; its position is that rotation applied to its home centroid. Solved detection groups sticker normals in the puzzle group's frame and requires nine matching colors on each face, independent of whole-group orientation.
- Timed solves, bests and history use id `pyramid`; the sheet title is **History · Pyramid**.

`js/puzzles/pyramid/pyramidMath.js` contains dependency-free lattice, layers, tetrahedral rotations, state composition, seeded scramble and drag math. `PyramidPuzzle.js` owns rendering and the animation/input lifecycle. Node tests cover cell/sticker counts, all axis/depth memberships, rotation closure and snapping, order-three and inverse identities, 100 seeded scramble/undo sequences, face counts, gesture selection, flicks, input mapping, cancellation, queue/history/reset behavior and descriptor routing. The lifecycle tests stub scene primitives and do not verify WebGL transforms or appearance.

## Tiles

Tiles is the third and final family: 3×3, 4×4 (default), and 5×5, with ids `tiles-3`, `tiles-4`, and `tiles-5`. `#tiles` normalizes to `#tiles-4`. The solved board reads 1 through N²−1 with the gap at bottom-right. Each size has its own solve history and bests.

The dark rounded plastic tray lies in the XZ plane, with a continuous raised rim and recessed well. Off-white rounded slabs have 0.06-cell gaps and top-only ink numbers. Each number uses a separate CanvasTexture drawn in Geist 500 after `document.fonts.ready`, at twice device pixel density with a minimum 256px texture. The default view is elevated 55 degrees; silhouette fitting preserves mobile clearance through the allowed orbit angles. Lighting, upright orbit, zoom, background double-click reset, contact shadow and reduced motion use the existing host behavior.

- Click/tap a tile in the gap's row or column to slide it and every intervening tile one cell toward the gap in about 120ms.
- Drag a tile toward the gap to move the same group live, clamped to one cell. Release at 50% to commit, or flick forward faster than 0.002 cells/ms once 20% underway. Other releases spring back. Away/perpendicular drags and nonaligned tiles do not turn the view; rim/background drags do. Cancellation, blur and opening a modal return the live slide without counting it.
- Arrow keys move the tile opposite the gap into it in the arrow's direction: Right moves the tile left of the gap rightwards. Edges ignore unavailable moves. Ctrl/Cmd+Z and Undo reverse the entire last slide, including all intervening tiles.
- Each tile moved counts once; a three-tile action adds three moves and undo subtracts three. A slide produces one sound click. The existing HUD arms after scrambling, starts timing on the first committed slide, and records timed solves per id.
- Scramble makes a non-backtracking random walk of 60 / 150 / 250 steps for sizes 3 / 4 / 5, continues if solved, then verifies inversion/blank-row parity. All tiles glide directly to the resulting board together in one 500ms animation. Reset cancels any slide/shuffle and restores reading order.

`tilesMath.js` has no Three.js dependency. Tests cover known odd/even parity cases, single/multi-tile slides and their inverses, every arrow mapping and edge, 900 seeded scrambles, drag thresholds, and the actual puzzle lifecycle with scene primitives stubbed. These tests do not verify WebGL appearance or browser picking; see the Tiles checklist in QA.md.

## Limitations

- This is a local single-session playground: no saved sessions, solver, or accounts.
- A drag starts only on an exposed outer surface; background touches turn the view. One layer is selected per drag, and twists are queued serially.
- Frame rate depends on device/GPU. Pixel ratio is capped at 2 (1.5 on lower-memory/core devices) and geometry/materials are shared.
- The CDN dependency means a first offline visit cannot load the 3D scene. A visible loading error is shown for failed imports or WebGL initialization.

## Verification in the development sandbox

Run syntax checks on all JavaScript files with PowerShell:

```powershell
Get-ChildItem -Recurse -File | Where-Object { $_.Extension -in '.js', '.mjs' } | ForEach-Object { node --check $_.FullName }
```

Run all dependency-free tests with:

```sh
node --test tests/
```

`tests/index.js` provides the directory entry point. `cubeMath.test.mjs` imports the pure math module directly, with no Three.js dependency: it checks coordinate/index conversions, even/odd lattice snapping, seeded scramble repeatability, legal layers and lengths, adjacent-turn restrictions, inner turns, and symmetric rounding/flick thresholds. `cubeMoves.test.mjs` exercises the actual move lifecycle with scene primitives stubbed, checking half-turn history/undo, cancellation, queue pausing, and size-aware notation. `ui.test.mjs` covers timing/replay, help focus trapping/restoration, and opt-in audio. These state tests do not verify rendering or full Three.js transforms.

The sandbox cannot load the CDN, so Chrome visual verification remains for the lead. Check 760x560 through 2560x1440 desktop sizes, mobile portrait and landscape, font loading, safe areas, white/yellow separation, focus restoration, reduced motion, and solve/replay. Also check all three sizes, hash restoration, headline crossfades, even-size slice help, inner-layer 4×4 turns, slow drags, flicks in both directions, half-turn undo, zero-turn release, pointer cancellation, and window blur. Interaction regression checks: turn each face four times; undo mixed face/slice moves; reset during scrambling; test face dragging and background orbit; and verify a solved cube remains solved after X/Y/Z rotations.

Pyramid Chrome QA still required: inspect all four faces and sticker gaps, both sides of the default view, mouse/touch axis choice on every piece type, tip vs block turns, fast reversal and cancellation, reset during a turn/scramble, mixed undo, an actual timed solve, history separation and clearing, #pyramid restoration, cube/Pyramid switching, mobile empty/solved 40px slot, contact shadow from underneath, and all viewports listed in QA.md. The sandbox cannot load the CDN, so these visual and end-to-end player checks are not claimed as passing.


## App & offline

Install Puzzle Lab through the browser's install action (on iOS, Add to Home Screen). The manifest and root service worker use relative paths and support GitHub Pages under `/puzzle-lab/`. Installed mode adds safe-area clearance without changing the normal browser layout. Touch commits give a short vibration on supported devices, independently of sound; reduced motion disables it.

The first visit requires a network connection. Once service worker installation finishes, all puzzle families/sizes, the app shell, pinned Three.js module graph and Google Fonts are cached for offline launches. Navigation and local app files use stale-while-revalidate; allowed CDN/font requests use cache-first. Installation warms external dependencies because the first page may fetch them before worker control. A failed dependency download prevents installation; revisit online to retry. Browser storage eviction or clearing site data requires another online visit. There is no saved in-progress puzzle session.

Regenerate all PNG icons (4x rendering then Lanczos downsampling) and the matching SVG with `python tools/make_icons.py`. Requires Pillow. The maskable glyph stays inside the central safe circle.

## Releasing

Bump `VERSION` in `sw.js` on **every release**, including shell, module, icon or font changes. Keep `PRECACHE` complete when adding files. Run syntax checks and `node --test tests/`, then complete QA.md section 7 in Chrome, including offline mode and the GitHub Pages subpath.

An updated worker waits while any existing app tab/window is open. It never calls skipWaiting or reloads a running solve. Close all Puzzle Lab tabs and standalone windows, then launch again to activate it. Activation deletes only this app scope's older caches. The lead commits and pushes after browser QA.

## Daily

Open **Daily** in the first navigation slot or `#daily`. Daily #1 is December 2, 2026 in the player's local calendar; the number advances at local midnight, including across daylight-saving changes. Before launch, Daily shows the start date. The six-day rotation is Cube 3×3, Pyramid, Tiles 4×4, Cube 2×2, Tiles 3×3, Cube 4×4.

Every date's `YYYY-MM-DD` key is hashed to 32 bits (FNV-1a), then fed to mulberry32 and the existing puzzle scramble generator. Everyone on the same local date gets the same scramble, including on reload and offline. Daily starts scrambled and Ready; the first committed move starts the timer. Restart restores that scramble and clears the timer and moves. Undo works as usual; size selection and Reset-to-solved are hidden.

Only the first completed solve for that date is official. Return visits show its solved puzzle, result and streak. Practice repeats the same scramble without changing the official result, streak, or regular bests/history. A solve that crosses midnight is treated as uncounted practice for the old date. The minute countdown offers the new puzzle at midnight; an idle official view advances automatically, while an active solve or practice stays in place with a **New daily** action.

Share always uses the official result. Coarse-pointer devices try native sharing; other devices copy the text and show **Copied.** for 1.6 seconds. If sharing and copying fail, a small read-only field selects the text for manual copying. The shared link points to the published GitHub Pages `#daily` route.

Daily data uses only `puzzle-lab:v1:daily`: `{ results: { "YYYY-MM-DD": { n, puzzleId, time, moves } }, bestStreak }`. Current streak counts consecutive solved dates ending today or yesterday. Select the streak line to see Daily history and the best streak; clearing asks for confirmation and affects only Daily. Storage failures retain results for the current page session when possible; there is no server or cross-device sync.

`js/daily/dailyMath.js` owns calendar, seed, streak and sharing math; `dailyStore.js` validates and stores official results; `DailyController.js` coordinates the existing HUD and puzzle factories. Dependency-free tests cover DST, rotation, all scramble generators, exact share labels, first-solve persistence, practice isolation, rollover, storage failure and share fallbacks. Browser/player QA remains in QA.md section 8.

## Learn

Open **Learn** (`#learn`) for seven beginner lessons. The teaching panel shows the stage and what to spot. **Hint** reveals the focus piece, target slot, algorithm, then the turn preview; **Show me** performs the turn. Missing teaching fields fall back to direct Show me. **Always show the turn** in Help persists the guided experience. **Lessons** opens the Your moves sheet. Notation follows the view; **Face it** aligns the recommended front while preserving pitch and zoom. Setup turns and repeat notes accompany the algorithm. Undo and manual turns recompute guidance. Learn records no statistics and loads lazily.

The solver (`js/learn/beginnerSolver.js`) uses small bounded searches over single turns and the classic beginner algorithms — no precomputed tables — and Learn's modules are loaded only when the player opens it.

## Mirror

Select **Mirror** after 2×2, 3×3 and 4×4 in the Cube switcher, or open `#mirror`. Solve by shape: 26 differently sized, rounded silver pieces form a cube when solved and an irregular sculpture when scrambled. The short headline reads “The Mirror.” / “Solved by shape.” / “No colours to help.” History and bests use the separate `mirror` id, with **History · Mirror** as the sheet title. Mirror is excluded from Daily; Learn still uses the ordinary 3×3.

Mirror uses `CubePuzzle(ctx, 3, { finish: 'mirror' })`, including the existing 25-move scramble, finger-follow drags, snapping, cancellation, undo and keyboard controls (U D L R F B, Shift to reverse, M E S, X Y Z, Ctrl/Cmd+Z). Optional `cuts` supplies per-axis cut-plane coordinates. Mirror's defaults give x thicknesses 1.35 / 1 / 0.65, y 0.7 / 1 / 1.3 and z 1.25 / 1 / 0.75. Each body is inset 0.01 per side, with 0.05 rounded edges and a warm silver physical material reflecting the shared room environment. No stickers are rendered.

Logical home-layer coordinates rotate independently of physical piece centres. Completed turns restore exact signed-permutation orientations and rotated home centroids; solved detection requires every logical position and every piece orientation, including centres, to match a common whole-cube frame. The coloured cubes retain their original coordinate snapping and sticker-based solved checks.

The camera uses the measured radius of the actual rounded geometry, including on mobile. This radius stays constant through scrambling and live turns because every vertex rotates about the geometric origin. The contact shadow uses that radius for scale and follows the current shape's lowest bounding-box corner through turns and drags. `mirror.test.mjs` checks dimensions, distinct shapes, 1,500 mixed turns against an independent 3×3 permutation model, inverse scrambles, all 24 solved frames, centre orientation, layer selection and camera clearance. Chrome appearance and player QA remain pending in QA.md section 10; no new runtime modules or service-worker version change are needed for this implementation.


### Learn round 2: Practice and Final test
Your moves includes lesson progress, Practise, an always-available final test and inline progress reset. Three clean completions learn a step. Practice offers Again, Next step and Back to Learn. Final test hides guidance and records moves and time; confirmed Give up resumes guidance on the same cube.

Chrome QA: verify practice positions for all seven steps, result announcements, reset confirmations, final test pass/best moves, give-up cube preservation, keyboard focus, mobile wrapping and switching puzzles mid-mode. CDN rendering remains unverified in this sandbox.
