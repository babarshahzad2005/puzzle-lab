// Fit the cube horizontally in its current view. A bounding sphere reserves
// vertical clearance even while the player orbits or turns a layer.
export function fitMobileCamera({ width, height, freeHeight, size, direction, fov = 30 }) {
  const length = Math.hypot(...direction);
  const [nx, ny, nz] = direction.map(value => value / length);
  const horizontal = Math.hypot(nx, nz);
  const right = horizontal > 1e-8 ? [nz / horizontal, 0, -nx / horizontal] : [1, 0, 0];
  const focal = height / (2 * Math.tan(fov * Math.PI / 360));
  const halfWidth = width * .39;
  const radius = Math.sqrt(3) * size / 2;
  let distance = radius * Math.sqrt(1 + (2 * focal / Math.max(1, freeHeight)) ** 2);
  for (const x of [-size / 2, size / 2]) for (const y of [-size / 2, size / 2]) for (const z of [-size / 2, size / 2]) {
    const depth = x * nx + y * ny + z * nz;
    const across = x * right[0] + y * right[1] + z * right[2];
    distance = Math.max(distance, depth + focal * Math.abs(across) / halfWidth);
  }
  return distance;
}

export function shadowOpacity(cameraY, radius, planeY) {
  return Math.max(0, Math.min(1, (cameraY - planeY) / (.5 * radius - planeY)));
}
