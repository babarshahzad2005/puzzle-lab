// Quaternions are [x, y, z, w]; vectors and camera basis are world-space arrays.
export const DRAG_RADIANS = Math.PI / 360;
export function multiply(a, b) {
  const [x, y, z, w] = a, [X, Y, Z, W] = b;
  const q = [w*X+x*W+y*Z-z*Y, w*Y-x*Z+y*W+z*X, w*Z+x*Y-y*X+z*W, w*W-x*X-y*Y-z*Z];
  const length = Math.hypot(...q);
  return q.map(v => v / length);
}
export function axisAngle(axis, angle) {
  const length = Math.hypot(...axis);
  if (!length) return [0, 0, 0, 1];
  return [...axis.map(v => v / length * Math.sin(angle / 2)), Math.cos(angle / 2)];
}
export function rotateVector(v, q) {
  const [x, y, z, w] = q;
  const t = [2*(y*v[2]-z*v[1]), 2*(z*v[0]-x*v[2]), 2*(x*v[1]-y*v[0])];
  return [v[0]+w*t[0]+y*t[2]-z*t[1], v[1]+w*t[1]+z*t[0]-x*t[2], v[2]+w*t[2]+x*t[1]-y*t[0]];
}
export function cameraBasis(q) {
  return { right: rotateVector([1, 0, 0], q), up: rotateVector([0, 1, 0], q), back: rotateVector([0, 0, 1], q) };
}
export function dragRotation(dx, dy, { right, up }) {
  return axisAngle(right.map((v, i) => -dy*v - dx*up[i]), Math.hypot(dx, dy)*DRAG_RADIANS);
}
export function turntableAxis(q) { return cameraBasis(q).up; }
export function slerp(a, b, t) {
  if (t <= 0) return [...a];
  if (t >= 1) return [...b];
  let dot = a.reduce((sum, v, i) => sum + v*b[i], 0);
  const end = dot < 0 ? b.map(v => -v) : b;
  dot = Math.min(1, Math.abs(dot));
  const theta = Math.acos(dot), sin = Math.sin(theta);
  const u = sin < 1e-6 ? 1-t : Math.sin((1-t)*theta)/sin;
  const v = sin < 1e-6 ? t : Math.sin(t*theta)/sin;
  const q = a.map((value, i) => value*u + end[i]*v);
  return q.map(value => value / Math.hypot(...q));
}
// Exact exponential integration gives the same damping at every frame rate.
export function decayInertia(velocity, dt) {
  const rate = -60*Math.log(.92), speed = Math.hypot(...velocity), rest = .001;
  if (speed <= rest) return { velocity: [0, 0, 0], rotation: [0, 0, 0, 1] };
  const time = Math.min(Math.max(0, dt), Math.log(speed/rest)/rate);
  const decay = Math.exp(-rate*time);
  return { velocity: time < dt || speed*decay <= rest ? [0, 0, 0] : velocity.map(v => v*decay),
    rotation: axisAngle(velocity, speed*(1-decay)/rate) };
}
