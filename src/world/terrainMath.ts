import type { UrbanRoad, Vec2 } from '../osm/types';

function hash2D(ix: number, iz: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function smoothNoise2D(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2D(ix, iz, seed);
  const b = hash2D(ix + 1, iz, seed);
  const c = hash2D(ix, iz + 1, seed);
  const d = hash2D(ix + 1, iz + 1, seed);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm2D(x: number, z: number, seed: number): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < 4; i++) {
    value += amp * (smoothNoise2D(x * freq, z * freq, seed + i * 101) * 2 - 1);
    freq *= 2.04;
    amp *= 0.5;
  }
  return value;
}

export function distanceToSegmentSq(px: number, pz: number, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) {
    const ex = px - a.x;
    const ez = pz - a.z;
    return ex * ex + ez * ez;
  }
  const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / lenSq));
  const cx = a.x + dx * t;
  const cz = a.z + dz * t;
  const ex = px - cx;
  const ez = pz - cz;
  return ex * ex + ez * ez;
}

/**
 * Computes deterministic urban terrain elevation at (x, z).
 * Roads grade gently and peripheral countryside rises softly into misty hills.
 */
export function groundHeightAt(
  x: number,
  z: number,
  seed: number,
  relief = 2.2,
  roads?: UrbanRoad[],
): number {
  const macro = fbm2D(x * 0.0085, z * 0.0085, seed) * relief;
  const detail = fbm2D(x * 0.032, z * 0.032, seed + 77) * (relief * 0.14);
  const distFromCenter = Math.hypot(x, z);
  const outerRimRise = Math.max(0, distFromCenter - 115) * 0.045;
  let h = macro + detail + outerRimRise;

  // Gently level terrain near roads so sidewalks & curbs sit cleanly without steep cross-slopes
  if (roads && roads.length > 0) {
    let minDist = Infinity;
    for (let i = 0; i < roads.length; i++) {
      const pts = roads[i].points;
      const halfW = roads[i].width * 0.5 + roads[i].sidewalkWidth;
      for (let j = 0; j < pts.length - 1; j++) {
        const dSq = distanceToSegmentSq(x, z, pts[j], pts[j + 1]);
        const d = Math.sqrt(dSq) - halfW;
        if (d < minDist) minDist = d;
      }
    }
    if (minDist < 12) {
      const blend = Math.max(0, Math.min(1, minDist / 12));
      const smooth = blend * blend * (3 - 2 * blend);
      // Roads follow only very gentle macro grade
      const roadGrade = fbm2D(x * 0.005, z * 0.005, seed) * (relief * 0.35);
      h = roadGrade + (h - roadGrade) * smooth;
    }
  }

  return h;
}
