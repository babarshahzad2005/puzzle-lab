// Angles are radians internally; puzzle limits are degrees.
export const DRAG_RADIANS = .45 * Math.PI / 180;
export const DEFAULT_LIMITS = { minElevation: -80, maxElevation: 80 };
export function clampPitch(pitch, limits = DEFAULT_LIMITS) {
  return Math.max(limits.minElevation*Math.PI/180, Math.min(limits.maxElevation*Math.PI/180, pitch));
}
export function dragAngles(yaw, pitch, dx, dy, limits) {
  return { yaw: yaw-dx*DRAG_RADIANS, pitch: clampPitch(pitch+dy*DRAG_RADIANS, limits) };
}
export function anglesFromDirection([x, y, z]) {
  return { yaw: Math.atan2(x, z), pitch: Math.atan2(y, Math.hypot(x, z)) };
}
export function orbitBasis(yaw, pitch) {
  const s = Math.sin(yaw), c = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
  return { right: [c, 0, -s], up: [-s*sp, cp, -c*sp], back: [s*cp, sp, c*cp] };
}
export function orbitPosition(yaw, pitch, distance) {
  return orbitBasis(yaw, pitch).back.map(v => v*distance);
}
export function shortestYaw(from, to) {
  return from + Math.atan2(Math.sin(to-from), Math.cos(to-from));
}
// Exact exponential integration; stronger braking near the pitch boundary
// reserves at least half the remaining gap, avoiding a collision or bounce.
export function decayInertia(yaw, pitch, velocity, dt, limits = DEFAULT_LIMITS) {
  const rate = -60*Math.log(.92), rest = .001;
  const integrate = (v, damping) => {
    if (Math.abs(v) <= rest) return [0, 0];
    const time = Math.min(Math.max(0, dt), Math.log(Math.abs(v)/rest)/damping);
    const decay = Math.exp(-damping*time);
    return [v*(1-decay)/damping, time < dt || Math.abs(v)*decay <= rest ? 0 : v*decay];
  };
  pitch = clampPitch(pitch, limits);
  const gap = velocity[1] > 0 ? limits.maxElevation*Math.PI/180-pitch : pitch-limits.minElevation*Math.PI/180;
  const [dyaw, vyaw] = integrate(velocity[0], rate);
  const [dpitch, vpitch] = gap <= 1e-10 ? [0, 0] : integrate(velocity[1], Math.max(rate, 2*Math.abs(velocity[1])/gap));
  return { yaw: yaw+dyaw, pitch: clampPitch(pitch+dpitch, limits), velocity: [vyaw, vpitch] };
}
