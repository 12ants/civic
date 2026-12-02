import * as THREE from 'three';
import type { ParsedUrbanDistrict } from '../osm/types';
import type { ProceduralTextureSet } from './textures';
import { deterministicHash } from './facadeMath';
import { groundHeightAt } from './terrainMath';

function createAbandonedCarGroup(
  seed: number,
  textures: ProceduralTextureSet,
  disposables: { geometries: THREE.BufferGeometry[]; materials: THREE.Material[] },
): THREE.Group {
  const car = new THREE.Group();

  // Extruded realistic sedan profile
  const shape = new THREE.Shape();
  shape.moveTo(-2.15, 0.24);
  shape.lineTo(2.1, 0.24);
  shape.lineTo(2.15, 0.62);
  shape.lineTo(1.15, 0.78);
  shape.lineTo(0.55, 1.32);
  shape.lineTo(-0.85, 1.32);
  shape.lineTo(-1.45, 0.82);
  shape.lineTo(-2.12, 0.72);
  shape.closePath();

  const bodyGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 1.66,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 2,
  });
  bodyGeo.translate(0, 0, -0.83);
  bodyGeo.rotateY(Math.PI * 0.5);

  const hueChoices = [0x4c5452, 0x5c554b, 0x3f474d, 0x615954];
  const bodyColor = hueChoices[seed % hueChoices.length];

  const bodyMat = new THREE.MeshStandardMaterial({
    color: bodyColor,
    roughness: 0.82,
    metalness: 0.28,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x1e2426,
    roughness: 0.35,
    metalness: 0.2,
  });
  const wheelMat = new THREE.MeshStandardMaterial({
    color: 0x1a1c1c,
    roughness: 0.92,
    metalness: 0.05,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0x5d5a55,
    roughness: 0.55,
    metalness: 0.6,
  });
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadowMap,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });

  disposables.materials.push(bodyMat, glassMat, wheelMat, rimMat, shadowMat);

  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.castShadow = true;
  body.receiveShadow = true;
  car.add(body);

  // Windshield & rear glass inset
  const cabinGlassGeo = new THREE.BoxGeometry(1.48, 0.46, 1.48);
  const cabinGlass = new THREE.Mesh(cabinGlassGeo, glassMat);
  cabinGlass.position.set(0, 1.04, -0.1);
  car.add(cabinGlass);

  // Front & rear bumpers
  const bumperGeo = new THREE.BoxGeometry(1.78, 0.16, 0.2);
  const frontBumper = new THREE.Mesh(bumperGeo, wheelMat);
  frontBumper.position.set(0, 0.32, 2.15);
  const rearBumper = new THREE.Mesh(bumperGeo, wheelMat);
  rearBumper.position.set(0, 0.32, -2.14);
  car.add(frontBumper, rearBumper);

  // 4 wheels + hubcaps
  const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.24, 14);
  wheelGeo.rotateZ(Math.PI * 0.5);
  const hubGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.26, 10);
  hubGeo.rotateZ(Math.PI * 0.5);

  const wheelOffsets: Array<[number, number]> = [
    [-0.82, 1.32],
    [0.82, 1.32],
    [-0.82, -1.28],
    [0.82, -1.28],
  ];
  for (const [wx, wz] of wheelOffsets) {
    const tire = new THREE.Mesh(wheelGeo, wheelMat);
    tire.position.set(wx, 0.32, wz);
    tire.castShadow = true;
    const hub = new THREE.Mesh(hubGeo, rimMat);
    hub.position.set(wx, 0.32, wz);
    car.add(tire, hub);
  }

  // Contact shadow disc grounded at Y = 0.02
  const shadowGeo = new THREE.PlaneGeometry(2.6, 5.2);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.position.y = 0.02;
  car.add(shadow);

  disposables.geometries.push(bodyGeo, cabinGlassGeo, bumperGeo, wheelGeo, hubGeo, shadowGeo);
  return car;
}

function createJerseyBarrierGroup(
  mats: { concrete: THREE.Material; accent: THREE.Material },
  disposables: { geometries: THREE.BufferGeometry[] },
): THREE.Group {
  const barrier = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(-0.34, 0);
  shape.lineTo(0.34, 0);
  shape.lineTo(0.28, 0.24);
  shape.lineTo(0.14, 0.85);
  shape.lineTo(-0.14, 0.85);
  shape.lineTo(-0.28, 0.24);
  shape.closePath();

  const bodyGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 2.2,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 1,
  });
  bodyGeo.translate(0, 0, -1.1);
  const body = new THREE.Mesh(bodyGeo, mats.concrete);
  body.castShadow = true;
  body.receiveShadow = true;

  // Top hazard stripe cap & base feet
  const capGeo = new THREE.BoxGeometry(0.26, 0.08, 2.15);
  const cap = new THREE.Mesh(capGeo, mats.accent);
  cap.position.y = 0.86;

  const baseGeo = new THREE.BoxGeometry(0.74, 0.08, 0.35);
  const footA = new THREE.Mesh(baseGeo, mats.concrete);
  footA.position.set(0, 0.04, -0.8);
  const footB = new THREE.Mesh(baseGeo, mats.concrete);
  footB.position.set(0, 0.04, 0.8);

  barrier.add(body, cap, footA, footB);
  disposables.geometries.push(bodyGeo, capGeo, baseGeo);
  return barrier;
}

export function buildPropsGroup(
  district: ParsedUrbanDistrict,
  textures: ProceduralTextureSet,
  decay: number,
  disposables: { geometries: THREE.BufferGeometry[]; materials: THREE.Material[] },
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'UrbanProps';

  // 1. Overgrown urban trees (InstancedMesh composite: trunk + 2 foliage crowns)
  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x3b352f,
    roughness: 0.94,
    metalness: 0.02,
  });
  const foliageMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.9,
    metalness: 0.0,
  });
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadowMap,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x45494a,
    roughness: 0.58,
    metalness: 0.65,
  });
  const lampHeadMat = new THREE.MeshStandardMaterial({
    color: 0x26292a,
    roughness: 0.4,
    metalness: 0.55,
  });
  const barrierMat = new THREE.MeshStandardMaterial({
    color: 0x71736d,
    map: textures.concreteMap,
    roughness: 0.92,
    metalness: 0.03,
  });
  const barrierAccentMat = new THREE.MeshStandardMaterial({
    color: 0x6b563c,
    roughness: 0.85,
    metalness: 0.05,
  });

  disposables.materials.push(
    trunkMat,
    foliageMat,
    shadowMat,
    poleMat,
    lampHeadMat,
    barrierMat,
    barrierAccentMat,
  );

  // Collect trees from OSM nodes + extra overgrown scrub along roadsides at higher decay
  const treePositions: Array<{ x: number; z: number; scale: number; seed: number }> = [];
  for (const t of district.trees) {
    const h = deterministicHash(t.id, 13, 7);
    treePositions.push({ x: t.x, z: t.z, scale: 0.88 + h * 0.28, seed: t.id });
  }

  // Add subtle overgrown wild trees in outer rim & park areas based on decay
  const extraCount = Math.round(12 + decay * 24);
  for (let i = 0; i < extraCount; i++) {
    const ang = deterministicHash(district.seed, i, 101) * Math.PI * 2;
    const rad = 112 + deterministicHash(district.seed, i, 202) * 55;
    treePositions.push({
      x: Math.cos(ang) * rad,
      z: Math.sin(ang) * rad,
      scale: 0.85 + deterministicHash(district.seed, i, 303) * 0.3,
      seed: i + 9000,
    });
  }

  if (treePositions.length > 0) {
    const trunkGeo = new THREE.CylinderGeometry(0.13, 0.25, 3.3, 7);
    trunkGeo.translate(0, 1.65, 0);

    const makeOrganicCrown = (radius: number, seedOffset: number) => {
      const g = new THREE.IcosahedronGeometry(radius, 1);
      const p = g.attributes.position;
      for (let vi = 0; vi < p.count; vi++) {
        const vx = p.getX(vi);
        const vy = p.getY(vi);
        const vz = p.getZ(vi);
        const j = 0.78 + deterministicHash(Math.round(vx * 100), Math.round(vy * 100), seedOffset + Math.round(vz * 100)) * 0.44;
        p.setXYZ(vi, vx * j, vy * (0.82 + (j - 0.78) * 0.4), vz * j);
      }
      g.computeVertexNormals();
      return g;
    };

    const crownGeo = makeOrganicCrown(1.85, 19);
    const upperCrownGeo = makeOrganicCrown(1.35, 53);
    const treeShadowGeo = new THREE.PlaneGeometry(4.0, 4.0);
    treeShadowGeo.rotateX(-Math.PI / 2);

    disposables.geometries.push(trunkGeo, crownGeo, upperCrownGeo, treeShadowGeo);

    const n = treePositions.length;
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, n);
    const crowns = new THREE.InstancedMesh(crownGeo, foliageMat, n);
    const upperCrowns = new THREE.InstancedMesh(upperCrownGeo, foliageMat, n);
    const shadows = new THREE.InstancedMesh(treeShadowGeo, shadowMat, n);

    trunks.castShadow = true;
    crowns.castShadow = true;
    upperCrowns.castShadow = true;
    crowns.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const foliagePalette = [
      new THREE.Color(0x4a523c), // muted olive
      new THREE.Color(0x55563d), // dry moss
      new THREE.Color(0x5c533c), // autumn ochre-grey
      new THREE.Color(0x3f4736), // deep lichen
    ];

    for (let i = 0; i < n; i++) {
      const tp = treePositions[i];
      const gy = groundHeightAt(tp.x, tp.z, district.seed, district.terrainRelief, district.roads);
      const tilt = (deterministicHash(tp.seed, 5, 9) - 0.5) * 0.08;
      const yaw = deterministicHash(tp.seed, 8, 19) * Math.PI * 2;

      dummy.position.set(tp.x, gy, tp.z);
      dummy.rotation.set(tilt, yaw, tilt * 0.5);
      dummy.scale.setScalar(tp.scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(tp.x, gy + 3.6 * tp.scale, tp.z);
      dummy.scale.set(tp.scale * 1.05, tp.scale * 0.92, tp.scale * 1.05);
      dummy.updateMatrix();
      crowns.setMatrixAt(i, dummy.matrix);
      crowns.setColorAt(i, foliagePalette[i % foliagePalette.length]);

      dummy.position.set(tp.x + 0.35 * tp.scale, gy + 4.7 * tp.scale, tp.z - 0.25 * tp.scale);
      dummy.scale.setScalar(tp.scale * 0.95);
      dummy.updateMatrix();
      upperCrowns.setMatrixAt(i, dummy.matrix);
      upperCrowns.setColorAt(i, foliagePalette[(i + 1) % foliagePalette.length]);

      dummy.position.set(tp.x, gy + 0.02, tp.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(tp.scale);
      dummy.updateMatrix();
      shadows.setMatrixAt(i, dummy.matrix);
    }

    [trunks, crowns, upperCrowns, shadows].forEach((im) => {
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      group.add(im);
    });
  }

  // 2. Dead Streetlamps along major roads (Instanced composite parts)
  const lampPlacements: Array<{ x: number; z: number; yaw: number; tilt: number }> = [];
  for (const road of district.roads) {
    if (road.roadClass !== 'primary' && road.roadClass !== 'secondary') continue;
    const offset = road.width * 0.5 + 0.75;
    for (let i = 0; i < road.points.length - 1; i++) {
      const a = road.points[i];
      const b = road.points[i + 1];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const tx = (b.x - a.x) / (len || 1);
      const tz = (b.z - a.z) / (len || 1);
      const nx = -tz;
      const nz = tx;

      for (let d = 14; d < len - 10; d += 28) {
        const side = Math.floor(d / 28) % 2 === 0 ? 1 : -1;
        const t = d / len;
        const lx = a.x + tx * d + nx * offset * side;
        const lz = a.z + tz * d + nz * offset * side;
        const yaw = Math.atan2(-nx * side, -nz * side);
        const tilt =
          (deterministicHash(road.id, Math.round(t * 100), 41) - 0.5) * (0.04 + decay * 0.07);
        lampPlacements.push({ x: lx, z: lz, yaw, tilt });
      }
    }
  }

  if (lampPlacements.length > 0) {
    const baseGeo = new THREE.CylinderGeometry(0.18, 0.24, 0.45, 8);
    baseGeo.translate(0, 0.225, 0);
    const mastGeo = new THREE.CylinderGeometry(0.065, 0.1, 6.2, 8);
    mastGeo.translate(0, 3.1, 0);
    const armGeo = new THREE.BoxGeometry(0.08, 0.08, 1.35);
    armGeo.translate(0, 6.1, 0.6);
    const headGeo = new THREE.BoxGeometry(0.28, 0.12, 0.56);
    headGeo.translate(0, 6.02, 1.18);
    disposables.geometries.push(baseGeo, mastGeo, armGeo, headGeo);

    const count = lampPlacements.length;
    const bases = new THREE.InstancedMesh(baseGeo, poleMat, count);
    const masts = new THREE.InstancedMesh(mastGeo, poleMat, count);
    const arms = new THREE.InstancedMesh(armGeo, poleMat, count);
    const heads = new THREE.InstancedMesh(headGeo, lampHeadMat, count);
    masts.castShadow = true;

    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const lp = lampPlacements[i];
      const gy = groundHeightAt(lp.x, lp.z, district.seed, district.terrainRelief, district.roads) + 0.12;
      dummy.position.set(lp.x, gy, lp.z);
      dummy.rotation.set(lp.tilt * 0.5, lp.yaw, lp.tilt);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bases.setMatrixAt(i, dummy.matrix);
      masts.setMatrixAt(i, dummy.matrix);
      arms.setMatrixAt(i, dummy.matrix);
      heads.setMatrixAt(i, dummy.matrix);
    }

    [bases, masts, arms, heads].forEach((im) => {
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      group.add(im);
    });
  }

  // 3. Abandoned vehicles & concrete barriers along primary/secondary roads
  let carCount = 0;
  let barrierCount = 0;
  for (const road of district.roads) {
    if (road.roadClass === 'footway' || road.roadClass === 'service') continue;
    for (let i = 0; i < road.points.length - 1; i++) {
      const a = road.points[i];
      const b = road.points[i + 1];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 22) continue;
      const tx = (b.x - a.x) / len;
      const tz = (b.z - a.z) / len;
      const nx = -tz;
      const nz = tx;

      if (carCount < 6 && deterministicHash(road.id, i, 71) > 0.35) {
        const cx = a.x + tx * (len * 0.38) + nx * (road.width * 0.28);
        const cz = a.z + tz * (len * 0.38) + nz * (road.width * 0.28);
        const gy = groundHeightAt(cx, cz, district.seed, district.terrainRelief, district.roads) + 0.08;
        const car = createAbandonedCarGroup(carCount + district.seed, textures, disposables);
        car.position.set(cx, gy, cz);
        car.rotation.y = Math.atan2(tx, tz) + (deterministicHash(road.id, i, 88) - 0.5) * 0.25;
        group.add(car);
        carCount++;
      }

      if (barrierCount < 5 && road.roadClass === 'primary' && i === 0) {
        const bx = a.x + tx * (len * 0.72) - nx * (road.width * 0.22);
        const bz = a.z + tz * (len * 0.72) - nz * (road.width * 0.22);
        const gy = groundHeightAt(bx, bz, district.seed, district.terrainRelief, district.roads) + 0.08;
        const barrier = createJerseyBarrierGroup(
          { concrete: barrierMat, accent: barrierAccentMat },
          disposables,
        );
        barrier.position.set(bx, gy, bz);
        barrier.rotation.y = Math.atan2(nx, nz) + 0.22;
        group.add(barrier);
        barrierCount++;
      }
    }
  }

  return group;
}
