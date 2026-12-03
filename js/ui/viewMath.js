// Fit the cube horizontally in its current view. A bounding sphere reserves
// vertical clearance even while the player orbits or turns a layer.
export function fitMobileCamera({ width, height, freeHeight, size, boundingRadius, direction, right: cameraRight, fov = 30 }) {
  if (size === undefined) {
    const focal = height / (2 * Math.tan(fov * Math.PI / 360));
    const pixels = Math.max(1, Math.min(width * .39, freeHeight / 2));
    return boundingRadius * Math.sqrt(1 + (focal / pixels) ** 2);
  }
  const length = Math.hypot(...direction);
  const [nx, ny, nz] = direction.map(value => value / length);
  const horizontal = Math.hypot(nx, nz);
  const right = cameraRight ?? (horizontal > 1e-8 ? [nz / horizontal, 0, -nx / horizontal] : [1, 0, 0]);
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

// Perspective silhouette fit, including its asymmetric offset from the origin.
export function fitVerticesCamera({ vertices, direction, focal, width, height, distance, right: cameraRight, up: cameraUp }) {
  const n = direction.map(v => v / Math.hypot(...direction));
  const horizontal = Math.hypot(n[0], n[2]);
  const right = cameraRight ?? (horizontal > 1e-8 ? [n[2] / horizontal, 0, -n[0] / horizontal] : [1, 0, 0]);
  const up = cameraUp ?? [n[1] * right[2], n[2] * right[0] - n[0] * right[2], -n[1] * right[0]];
  const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
  const points = vertices.map(v => [dot(v, right), dot(v, up), dot(v, n)]);
  const result = { width: 0, height: 0, x: 0, y: 0 };
  const bounds = d => {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of points) {
      const x = focal * p[0] / (d - p[2]), y = focal * p[1] / (d - p[2]);
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
    result.width = maxX - minX; result.height = maxY - minY;
    result.x = (maxX + minX) / 2; result.y = (maxY + minY) / 2;
    return result;
  };
  if (distance === undefined) {
    let lo = Math.max(...points.map(p => p[2])) + .1, hi = 1000;
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2, b = bounds(mid);
      if (b.width > width || b.height > height) lo = mid;
      else hi = mid;
    }
    distance = hi;
  }
  return { distance, ...bounds(distance) };
}
