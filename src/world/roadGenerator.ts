import * as THREE from 'three';
import type { ParsedUrbanDistrict, Vec2 } from '../osm/types';
import type { ProceduralTextureSet } from './textures';
import { groundHeightAt } from './terrainMath';

function subdividePolyline(points: Vec2[], maxSegLen = 4.0): Vec2[] {
  if (points.length < 2) return points;
  const out: Vec2[] = [points[0]];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const dist = Math.hypot(b.x - a.x, b.z - a.z);
    const steps = Math.max(1, Math.ceil(dist / maxSegLen));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      out.push({
        x: a.x + (b.x - a.x) * t,
        z: a.z + (b.z - a.z) * t,
      });
    }
  }
  return out;
}

function buildRibbonGeometry(
  pts: Vec2[],
  innerHalfW: number,
  outerHalfW: number,
  yOffsetFn: (x: number, z: number) => number,
  uvScale = 0.12,
): THREE.BufferGeometry {
  const n = pts.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  let accumDist = 0;
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    if (i > 0) {
      accumDist += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
    }

    // Mitered tangent
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(n - 1, i + 1)];
    let tx = next.x - prev.x;
    let tz = next.z - prev.z;
    const tLen = Math.hypot(tx, tz) || 1;
    tx /= tLen;
    tz /= tLen;

    // Right-hand normal in XZ plane
    const nx = -tz;
    const nz = tx;

    const lx1 = p.x - nx * outerHalfW;
    const lz1 = p.z - nz * outerHalfW;
    const lx0 = p.x - nx * innerHalfW;
    const lz0 = p.z - nz * innerHalfW;

    const rx0 = p.x + nx * innerHalfW;
    const rz0 = p.z + nz * innerHalfW;
    const rx1 = p.x + nx * outerHalfW;
    const rz1 = p.z + nz * outerHalfW;

    const yC = yOffsetFn(p.x, p.z);

    if (innerHalfW <= 0.001) {
      // Single solid ribbon (left outer -> right outer)
      positions.push(lx1, yC, lz1);
      positions.push(rx1, yC, rz1);
      uvs.push(0, accumDist * uvScale);
      uvs.push(outerHalfW * 2 * uvScale, accumDist * uvScale);

      if (i < n - 1) {
        const base = i * 2;
        indices.push(base, base + 1, base + 2);
        indices.push(base + 1, base + 3, base + 2);
      }
    } else {
      // Paired strips (left & right sidewalks)
      positions.push(lx1, yC, lz1);
      positions.push(lx0, yC, lz0);
      positions.push(rx0, yC, rz0);
      positions.push(rx1, yC, rz1);

      const sw = (outerHalfW - innerHalfW) * uvScale;
      uvs.push(0, accumDist * uvScale);
      uvs.push(sw, accumDist * uvScale);
      uvs.push(0, accumDist * uvScale);
      uvs.push(sw, accumDist * uvScale);

      if (i < n - 1) {
        const base = i * 4;
        // Left strip
        indices.push(base, base + 1, base + 4);
        indices.push(base + 1, base + 5, base + 4);
        // Right strip
        indices.push(base + 2, base + 3, base + 6);
        indices.push(base + 3, base + 7, base + 6);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function buildRoadGroup(
  district: ParsedUrbanDistrict,
  textures: ProceduralTextureSet,
  disposables: { geometries: THREE.BufferGeometry[]; materials: THREE.Material[] },
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'UrbanRoads';

  const asphaltMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.asphaltMap,
    bumpMap: textures.asphaltBump,
    bumpScale: 0.04,
    roughness: 0.78,
    metalness: 0.06,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const sidewalkMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.sidewalkMap,
    roughness: 0.88,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const markingMat = new THREE.MeshStandardMaterial({
    color: 0x9fa196,
    roughness: 0.85,
    metalness: 0.0,
    transparent: true,
    opacity: 0.55,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });

  disposables.materials.push(asphaltMat, sidewalkMat, markingMat);

  const dashGeo = new THREE.PlaneGeometry(0.16, 2.2);
  dashGeo.rotateX(-Math.PI / 2);
  disposables.geometries.push(dashGeo);

  const dashMatrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  const junctionMap = new Map<string, { x: number; z: number; radius: number }>();

  for (const road of district.roads) {
    const pts = subdividePolyline(road.points, 4.0);
    if (pts.length < 2) continue;

    const halfW = road.width * 0.5;
    const isFootway = road.roadClass === 'footway';

    // Road surface
    const roadGeo = buildRibbonGeometry(
      pts,
      0,
      halfW,
      (x, z) =>
        groundHeightAt(x, z, district.seed, district.terrainRelief, district.roads) +
        (isFootway ? 0.05 : 0.08),
      0.16,
    );
    const roadMesh = new THREE.Mesh(roadGeo, isFootway ? sidewalkMat : asphaltMat);
    roadMesh.receiveShadow = true;
    group.add(roadMesh);
    disposables.geometries.push(roadGeo);

    // Sidewalks & curb aprons along vehicular roads
    if (!isFootway && road.sidewalkWidth > 0.2) {
      const swGeo = buildRibbonGeometry(
        pts,
        halfW,
        halfW + road.sidewalkWidth,
        (x, z) =>
          groundHeightAt(x, z, district.seed, district.terrainRelief, district.roads) + 0.13,
        0.25,
      );
      const swMesh = new THREE.Mesh(swGeo, sidewalkMat);
      swMesh.receiveShadow = true;
      group.add(swMesh);
      disposables.geometries.push(swGeo);
    }

    // Track road nodes for smooth intersection pads
    if (!isFootway) {
      for (const p of road.points) {
        const key = `${Math.round(p.x)}_${Math.round(p.z)}`;
        const existing = junctionMap.get(key);
        if (!existing || halfW > existing.radius) {
          junctionMap.set(key, { x: p.x, z: p.z, radius: halfW * 1.04 });
        }
      }
    }

    // Faded dashed centerlines on primary/secondary/tertiary roads
    if (road.hasCenterline) {
      for (let i = 0; i < road.points.length - 1; i++) {
        const a = road.points[i];
        const b = road.points[i + 1];
        const segLen = Math.hypot(b.x - a.x, b.z - a.z);
        if (segLen < 4) continue;
        const angle = Math.atan2(b.x - a.x, b.z - a.z);
        for (let d = 3.5; d < segLen - 3.5; d += 6.2) {
          const t = d / segLen;
          const mx = a.x + (b.x - a.x) * t;
          const mz = a.z + (b.z - a.z) * t;
          const my =
            groundHeightAt(mx, mz, district.seed, district.terrainRelief, district.roads) +
            0.098;
          dummy.position.set(mx, my, mz);
          dummy.rotation.set(0, angle, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          dashMatrices.push(dummy.matrix.clone());
        }
      }
    }
  }

  // Intersection circular caps for clean miterless joins
  for (const junc of junctionMap.values()) {
    const discGeo = new THREE.CircleGeometry(junc.radius, 16);
    discGeo.rotateX(-Math.PI / 2);
    const y =
      groundHeightAt(junc.x, junc.z, district.seed, district.terrainRelief, district.roads) +
      0.082;
    const discMesh = new THREE.Mesh(discGeo, asphaltMat);
    discMesh.position.set(junc.x, y, junc.z);
    discMesh.receiveShadow = true;
    group.add(discMesh);
    disposables.geometries.push(discGeo);
  }

  if (dashMatrices.length > 0) {
    const dashInstanced = new THREE.InstancedMesh(dashGeo, markingMat, dashMatrices.length);
    for (let i = 0; i < dashMatrices.length; i++) {
      dashInstanced.setMatrixAt(i, dashMatrices[i]);
    }
    dashInstanced.instanceMatrix.needsUpdate = true;
    dashInstanced.computeBoundingSphere();
    group.add(dashInstanced);
  }

  return group;
}
