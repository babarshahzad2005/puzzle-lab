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

## 5. Free view rotation (Chrome QA pending)
- [ ] Repeated upward, sideways and diagonal background drags tumble without stops; speed is about 180 degrees per 360 CSS pixels.
- [ ] Release coasts smoothly; a fresh pointerdown on either puzzle, background or UI immediately stops motion. Cancel, blur and help opening leave no captured gesture behind.
- [ ] Pinch zoom and two-finger roll work together; lifting either finger resumes single-finger tumbling without jumps. Wheel/pinch obey zoom bounds, including mobile Pyramid.
- [ ] Cube (all sizes) and Pyramid face drags follow the pointer upside-down, rolled 90 degrees and at arbitrary angles. Face gestures never rotate the camera.
- [ ] Background double-click/double-tap returns to the default upright view in 500ms; reduced motion resets instantly. Face double-taps do not reset the view.
- [ ] After six quiet seconds, idle rotation follows the current screen vertical; solve celebration makes one full turn in 1.8s. Any input stops either animation.
- [ ] Key lighting stays upper-left-front at every orientation; all sticker colors remain readable. The floor shadow fades below the floor and when rolled/inverted, without appearing above the puzzle.
- [ ] Rolled mobile Pyramid fits and centers correctly, retains pinch zoom, and resets without a distance jump. Check all existing viewport sizes.
- [ ] Help says “Turn the view”; “Two-finger twist — Roll” appears only on coarse pointers.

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
