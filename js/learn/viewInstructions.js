import { normals, dot, cross } from './cubeState.js';
import { orbitBasis } from '../ui/orbitViewMath.js';

// Pick front first, then the most screen-up perpendicular face. This is a
// right-handed frame even when the camera is looking at the underside.
export function viewFaces(yaw, pitch) {
  const basis = orbitBasis(yaw, pitch), faces = Object.keys(normals);
  const front = faces.reduce((a, b) => dot(normals[b], basis.back) > dot(normals[a], basis.back)+1e-10 ? b : a);
  const sides = faces.filter(f => dot(normals[f], normals[front]) === 0);
  const up = sides.reduce((a, b) => dot(normals[b], basis.up) > dot(normals[a], basis.up)+1e-10 ? b : a);
  const right = cross(normals[up], normals[front]);
  const name = n => faces.find(f => dot(normals[f], n) > .99);
  const opposite = f => name(normals[f].map(v => -v));
  return { F: front, B: opposite(front), U: up, D: opposite(up), R: name(right), L: name(right.map(v => -v)) };
}
export function viewToken(move, yaw, pitch) {
  const normal = [0,0,0]; normal[['x','y','z'].indexOf(move.axis)] = move.layer-1;
  const physical = Object.keys(normals).find(f => dot(normals[f], normal) > .99);
  const faces = viewFaces(yaw, pitch);
  const relative = Object.keys(faces).find(f => faces[f] === physical);
  return relative + (move.turns === 2 ? '2' : move.direction === -(move.layer-1) ? '' : "'");
}
export function instruction(token) {
  const face = { U: 'top', D: 'bottom', L: 'left', R: 'right', F: 'front', B: 'back' }[token[0]];
  if (!face || !/^[UDLRFB](2|')?$/.test(token)) throw new RangeError('Invalid instruction move');
  if (token.endsWith('2')) return `Turn the ${face} face halfway around.`;
  const prime = token.endsWith("'");
  const direction = { U: prime ? 'right' : 'left', D: prime ? 'left' : 'right',
    R: prime ? 'down' : 'up', L: prime ? 'up' : 'down' }[token[0]];
  if (direction) return `Turn the ${face} ${'UD'.includes(token[0]) ? 'layer to the' : 'face'} ${direction}.`;
  return `Turn the ${face} face ${prime ? 'counterclockwise' : 'clockwise'}${token[0] === 'B' ? ', viewed from behind' : ''}.`;
}
