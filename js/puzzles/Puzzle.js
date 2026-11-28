/** Puzzles own their scene objects and resources. The app owns ctx. */
export class Puzzle {
  constructor(ctx) { this.ctx = ctx; }
  mount() {}
  dispose() {}
  update(dt) {}
  scramble() {}
  reset() {}
  undo() {}
  isSolved() { return false; }
  onPointerDown(event, raycaster) { return false; }
  onPointerMove(event, raycaster) {}
  onPointerUp(event, raycaster) {}
  onKeyDown(event) {}
}
