# Puzzle Lab — release checklist

Every round must pass all of this in a real browser before it is shown to the owner.
Test as a player, not as a developer: no console tricks count as "the player can do it".

## 1. Can a player actually solve it? (per puzzle, per size)
- [ ] Mouse only (no keyboard): every face, including the bottom and back, can be brought into view and turned.
- [ ] Touch only (mobile viewport, no keyboard): same as above.
- [ ] Keyboard only: every move in the help sheet works.
- [ ] Scramble → solve by hand → "Solved." appears with correct time and moves.
- [ ] Undo reverses exactly the last move; Reset restores solved; nothing gets stuck mid-turn.
- [ ] You can never get "lost": there is an obvious way back to the default view.

## 2. Does it feel right?
- [ ] Drag turns follow the pointer; release snaps cleanly; flicks work; tiny drags don't count.
- [ ] Orbit vs face-drag never confused (drag on a sticker never orbits, drag on background never turns).
- [ ] No jitter, flicker, z-fighting, shadow artifacts from any camera angle (top, side, underneath).
- [ ] Rapid input (mashing keys, double drags, scramble during a turn) doesn't break state.

## 3. Does it look right?
- [ ] Desktop 1280×720, 1920×1080, 2560×1440; mobile 390×844; small laptop 1036×580.
- [ ] Text never overlaps the puzzle; nothing clipped; page never scrolls.
- [ ] Colors distinct (white vs yellow, red vs orange) from every angle.
- [ ] Every UI state screenshot-checked: idle, scrambling, solving, solved, help open, each size.

## 4. Hygiene
- [ ] No console errors or warnings.
- [ ] `node --check` all JS; `node --test tests/` passes.
- [ ] Committed to git only after the above passes.

## 5. View orbit (level product viewer)
- [ ] Horizontal background drags spin the puzzle all the way round with no stop; vertical drags tilt and stop softly at the limit (Cube/Pyramid −80°…+80° so the bottom face is fully visible; Tiles 20°…88°). The horizon never rolls and the puzzle is never upside down.
- [ ] Release coasts smoothly and eases into the tilt limit without a jolt; any new pointerdown stops motion. Cancel, blur and help opening leave no captured gesture behind.
- [ ] Pinch and wheel zoom obey bounds; two fingers never rotate.
- [ ] Face drags (all cube sizes, Pyramid) and tile drags follow the pointer at every allowed angle, including looking up from below.
- [ ] Background double-click/double-tap eases back to the default view in 500ms (shortest way round); reduced motion resets instantly. Face/tile double-taps never reset.
- [ ] After six quiet seconds the idle spin turns around the vertical only; the solve celebration makes one full turn in 1.8s. Any input stops either.
- [ ] Key light stays upper-left-front at every angle; floor shadow fades when looking from below.
- [ ] Help says "Turn the view"; no roll/twist row anywhere.

## 6. Tiles (Chrome QA pending; no CDN in the sandbox)
- [ ] Cube, Pyramid and Tiles are real nav buttons; no Soon entry/counter. Tiles initially opens 4×4 and remembers its size across family switches. Check #tiles, #tiles-3, #tiles-4, #tiles-5; legacy cube/Pyramid hashes and unknown → #3 remain correct.
- [ ] Each size has the exact headline and 3×3 / 4×4 / 5×5 switcher. Pyramid still preserves the mobile empty/solved slot. Tiles help has click, drag, arrows and shared controls, without face-turn copy.
- [ ] Dark rounded tray, raised continuous rim, recessed well, thick off-white bevelled slabs, crisp Geist 500 ink numbers on top only. Inspect after delayed font loading, at DPR 1/2, and after rapid family switching. No seams, z-fighting or leaked textures.
- [ ] Default view is about 55° elevation, readable and comparable in screen size to the 3×3 cube. Tray shadow matches its footprint; camera-relative light remains correct. Check all listed desktop/mobile sizes and ≥16px silhouette clearance while rolled, upside down, zooming and resetting the view.
- [ ] Mouse and touch: click any aligned tile, including three/four cells away; all intervening tiles move together by one cell. Drag horizontally/vertically from arbitrary view orientations, including 90° roll. Tiles follow the pointer and clamp to one cell.
- [ ] Below-half slow drags spring back; half-cell drags commit; forward flicks commit only at ≥20%. Away/perpendicular drags and nonaligned tile gestures do nothing and never orbit. Rim/background gestures rotate the view. Background double-click/tap restores the Tiles default.
- [ ] All arrows move the opposite tile INTO the gap in the arrow direction; edges ignore unavailable moves. Ctrl/Cmd+Z and rapid Undo clicks reverse whole actions and subtract their tile counts. Exactly one click per slide with sound on.
- [ ] Scramble shows one simultaneous ~500ms shuffle, never individual walk steps; finishes unsolved and Ready. User input during animation cannot corrupt state. Reset during shuffle, drag or settling restores 1…N²−1 and bottom-right gap with no later callbacks changing state.
- [ ] Pointer cancel/lost capture, window blur, modal opening and family switching during a drag leave no stuck gesture, count or sound. Reduced motion shortens shuffle/slides and disables ambient motion as before.
- [ ] Actually solve each size after scrambling: first committed slide starts time, each moved tile counts, result freezes once, Again works, and best/history persist separately for tiles-3/4/5 and cube ids. Free play never records a solve; history clear only affects the selected id.


## 7. App & offline
- [ ] Serve from /puzzle-lab/ in Chrome over HTTPS (or localhost). Manifest, start URL, scope, icons and SW stay inside that subpath; no origin-root requests or 404s.
- [ ] Install on desktop/Android; launch standalone. Check icon sharpness, maskable safe zone, theme/background, title, portrait/landscape, and iOS Add to Home Screen/apple icon.
- [ ] On a fresh online visit, wait for the worker to finish installation, then disable the network. Reload and use Cube 2/3/4, Pyramid, and Tiles 3/4/5, including families never opened online. Check fonts, numbers, help, history, scramble, undo, reset and solving.
- [ ] Offline cold launch works after closing all app windows. A first-ever visit without network is not expected to work.
- [ ] Deploy a VERSION bump while solving: new worker waits, with no reload or interrupted move. Close ALL app tabs/standalone windows and reopen; new worker activates, old Puzzle Lab caches disappear, other apps' caches remain intact.
- [ ] Cached navigation/app files render immediately and refresh in the background; CDN/fonts use cache-first. Failed network refreshes still serve cached content.
- [ ] Real supported Android touch: one 8ms vibration on a committed cube/pyramid turn or tile slide (including a multi-tile slide). None on drag motion, zero/cancelled gestures, mouse, pen, keyboard, scramble or undo. Sound toggle has no effect; reduced motion disables haptics. iOS/unsupported vibration is silent.
- [ ] Background during a turn, solve, idle orbit and view reset. Rendering stops while hidden; animations resume without jumping; timer immediately shows actual elapsed wall-clock time and freezes correctly on solve. Repeat after device sleep and WebGL context loss.
- [ ] DPR stays at most 2, or 1.5 when deviceMemory <= 4 or hardwareConcurrency <= 4. Check both initial load and resize.
- [ ] Notched standalone phone: nav, controls and help clear all safe areas in portrait and landscape; ordinary browser layout is unchanged. Coarse-pointer targets are at least 44px without visual enlargement or overlapping neighboring actions.
- [ ] Canvas gestures do not select text, show callouts, double-tap zoom the page, pull to refresh or overscroll; buttons remain easy to tap, and native dialogs/keyboard focus still work.

## 8. Daily

Browser/player checks below are pending; automated tests do not verify WebGL rendering or native OS sharing.

- [ ] Daily is first in navigation; Daily / Cube / Pyramid / Tiles fit one line at 390px. Check all existing desktop/mobile viewports, reduced motion and standalone safe areas. Inspect ready, solving, official solved, returning solved, practice and fallback-share states for overlap/clipping.
- [ ] `#daily` restores correctly under `/puzzle-lab/`. December 2, 2026 is Daily #1; before launch, show the start date. Across six local dates check Cube 3×3, Pyramid, Tiles 4×4, Cube 2×2, Tiles 3×3, Cube 4×4. Ordinary puzzle routes and remembered sizes still work.
- [ ] Same date in two fresh browsers gives the same scramble for each rotation entry. Reload and Restart preserve it. Puzzle opens scrambled and Ready, with no counted scramble moves, hidden size switcher and no Reset-to-solved.
- [ ] First committed mouse/touch/keyboard move starts timing; cancelled/zero gestures do not. Restart clears timer/moves and restores the exact daily state. Undo and puzzle-specific help work; help includes "Restart — Today's scramble again".
- [ ] Actually solve each Daily puzzle as a player. Check exact Daily result copy, streak, Share and Practice. Reload or leave/return: solved puzzle and original time/moves remain. Solved views cannot accidentally start free play through keyboard or face gestures.
- [ ] Practice restores the same scramble and displays "Practice." / "Daily #N. Not counted.". Solve twice at different times: official result, streak and regular per-puzzle bests/history remain unchanged. Share still uses the original result.
- [ ] Share text has the correct puzzle label, truncated time, moves, streak and published `#daily` link. Test coarse-pointer native sharing; desktop clipboard shows "Copied." for 1.6 seconds. Deny both APIs and verify selected read-only text can be manually copied. Navigate away during a pending share without changing another puzzle's controls.
- [ ] Countdown changes each minute. Cross local midnight, including a DST transition and device sleep: idle Daily advances; active solve/practice is preserved with New daily available. A solve finishing after its date expires is uncounted practice. Selecting New daily loads today's seeded scramble.
- [ ] Streak survives yesterday through today's end; a missed intervening day resets current but keeps best. Daily history lists day number, puzzle, time and moves, plus current/best streaks. Clear / No preserves data; Clear / Yes resets only Daily and leaves regular histories intact.
- [ ] Repeat reload, practice, history and next-date entry offline after service-worker installation. Check v3 activation and all three Daily modules cached; existing tabs are never force-reloaded. Storage denial/corruption causes no crash.

## 9. Learn
- [ ] Full guidance: Hint reveals focus, target, algorithm, then turn preview. The following press performs the turn. New sequences reset hints; placeholder goes directly to Show me.
- [ ] Always show the turn persists after reload; Space on focused buttons remains native.
- [ ] Your moves lists all seven lessons and algorithms; Close/Escape restores focus; switching puzzles closes it.
- [ ] Check view-relative chips at four yaw quadrants, Face it preserving pitch/zoom and reduced motion, setup copy and repeat notes.
- [ ] Verify focus glow and depth-tested target outlines at current frame slots, hidden during turns. Check desktop rows and 390px wrapping without cube overlap in Chrome.

- [ ] `#learn` loads Learn lazily (nothing from js/learn on other pages' startup); offline works after a first visit.
- [ ] Headline uses the shared headline system: "Step N of 7." + step name + short line; no timer/moves/records; instruction line shows the next turn, notation and "k of n".
- [ ] Following "Show me" from a fresh scramble reaches "Solved." with steps advancing 1→7 in order; the filled button then reads "New scramble".
- [ ] Off-plan turns (keys, drags, slices, whole-cube rotations) silently recompute; Undo works; instructions match the view after orbiting, including from below.
- [ ] Flat ink decal with pale halo sits just above stickers, is depth-occluded, and points with the instructed turn for every face/prime/double, including from below. Side bands use straight arrows; face views use short arcs; doubles have two open chevrons. Orbit across face boundaries: 10-degree hysteresis and 180ms fades, no flicker. Faded pieces remain neutral grey.
- [ ] Nudge begins 600ms after guidance: 12 degrees out in 450ms, hold 120ms, return in 450ms, rest 1.4s. Decal rides with layer. Pointerdown anywhere snaps to rest before picking; face drag, turn animation, orbit/inertia, open dialog, hidden tab and leaving Learn stop preview. Resume after 1.2s quiet; reduced motion has no nudge. After 1000 cycles state/transforms are unchanged, with no moves, sound or haptics. Check Show me, keyboard turns, Undo and New scramble during preview.
- [ ] Mobile 390px: five nav items on one line; headline, instruction and buttons don't overlap the cube or the help button.

## 10. Mirror

Browser checks remain pending for the lead: the sandbox cannot load the CDN or verify WebGL appearance.

- [ ] Cube switcher reads 2×2 / 3×3 / 4×4 / Mirror, remembers Mirror across family switches, and restores `#mirror`. Legacy hashes, Daily's six-puzzle rotation and Learn remain unchanged.
- [ ] Headline reads “The Mirror.” / “Solved by shape.” / “No colours to help.” Check every desktop/mobile viewport listed above, transitions, help, solved state and touch target spacing.
- [ ] Solved shape is a cube with visibly unequal cuts, thin dark gaps and softly rounded edges. Silver has a slightly warm polished finish with no stickers. At the default view, all three visible faces read distinctly through reflection and shading; tune environment intensity if Chrome reveals flat or washed-out faces.
- [ ] Scramble makes 25 turns and an irregular sculpture. No pieces clip at minimum zoom, during live/half turns, whole-cube rotations or orbiting underneath. Contact shadow follows the lowest part without crossing the sculpture and fades from below.
- [ ] Mouse and touch: drag exposed faces and protruding side walls after a scramble. The intended logical layer follows the pointer; tiny drags, flicks, half turns and cancellation retain the usual behaviour. Background drag/double-tap and pinch/wheel still control the view.
- [ ] U D L R F B, Shift, M E S, X Y Z and Ctrl/Cmd+Z work. Undo restores complete half turns; rapid undo, reset during scrambling/drag/settling, blur, modal opening and rapid family switching leave no stuck pieces or inputs.
- [ ] Solve after scrambling as a player. Centre orientation matters; whole-cube rotations preserve solved status. Timer, move count, Again and reduced motion behave as on 3×3.
- [ ] Records persist separately under `mirror`; sheet says “History · Mirror”, and clearing it leaves Cube/Daily records intact. Switch repeatedly between Mirror, all coloured cubes, Daily and Learn to check materials and disposal.
- [ ] Following the lead's release version bump, load Mirror offline after installation, including when it was never opened online. Check subpath hosting and no console errors.

## 11. Robustness

- [ ] Release upgrade: two open tabs block `activate-update`; one window allows it. Old shell bytes stay immutable until the lead bumps VERSION. Required shell/Three failures remove the candidate cache; blocked fonts still permit installation; runtime quota errors still return downloaded responses.
- [ ] On a 2× screen, Tiles labels remain crisp (512px cap, 266px glyph size on a .78-unit decal; anisotropy =4). Check mobile Tiles/Pyramid fit after orbit, zoom, resize and puzzle switches; unchanged frames reuse the fit.
- [ ] Space/Enter activate focused controls in every puzzle, including Learn. Both dialogs have a visible Close control and return focus. Practice, New daily, Sound and history confirmations have 44px coarse-pointer targets.
- [ ] Check display grey (#8A867F, =3:1) and small meaningful text (--ink-2, =4.5:1) against the background. Preserve the studio hierarchy.
- [ ] Lose/restore WebGL in Chrome: message disappears, lighting returns and the existing attempt resumes. No reload required.
- [ ] Corrupt one history/Daily row: valid siblings survive; Daily best streak is recomputed.
- [ ] Block Learn loading: Show me stays disabled, instruction offers “Couldn't load Learn. Retry”; unblock and Retry, then switch away during a delayed load and verify no stale attachment.
- [ ] Toggle reduced motion while each puzzle is open: turns and Learn fades snap. Verify Learn guidance still tracks moved pieces; check Pyramid turns. Piece colours and temporary vectors are reused.

Node regression tests cover worker failures/activation, storage salvage, contrast, shortcut routing, retry, restoration and camera-fit invalidation. CDN/WebGL rendering, actual tab lifecycle, touch hit testing and visual crispness require the lead's Chrome QA.


### Learn round 2: Practice and Final test
Your moves includes lesson progress, Practise, an always-available final test and inline progress reset. Three clean completions learn a step. Practice offers Again, Next step and Back to Learn. Final test hides guidance and records moves and time; confirmed Give up resumes guidance on the same cube.

Chrome QA: verify practice positions for all seven steps, result announcements, reset confirmations, final test pass/best moves, give-up cube preservation, keyboard focus, mobile wrapping and switching puzzles mid-mode. CDN rendering remains unverified in this sandbox.
