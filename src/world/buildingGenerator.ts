import * as THREE from 'three';
import type {
  BuildingArchetype,
  ParsedUrbanDistrict,
  SelectedBuildingInfo,
  UrbanBuilding,
  UrbanRoad,
  Vec2,
} from '../osm/types';
import type { ProceduralTextureSet } from './textures';
import { computeSymmetricalFacade, deterministicHash } from './facadeMath';
import { distanceToSegmentSq, groundHeightAt } from './terrainMath';

function isWallStreetFacing(
  p0: Vec2,
  p1: Vec2,
  roads: UrbanRoad[],
): boolean {
  if (roads.length === 0) return true;
  const mx = (p0.x + p1.x) * 0.5;
  const mz = (p0.z + p1.z) * 0.5;
  const dx = p1.x - p0.x;
  const dz = p1.z - p0.z;
  const len = Math.hypot(dx, dz) || 1;
  // Outward normal for normalized polygon (signedArea < 0)
  const nx = -dz / len;
  const nz = dx / len;

  // Probe 10m outward along normal
  const px = mx + nx * 10;
  const pz = mz + nz * 10;

  let minSq = Infinity;
  for (let i = 0; i < roads.length; i++) {
    const r = roads[i];
    if (r.roadClass === 'footway') continue;
    for (let j = 0; j < r.points.length - 1; j++) {
      const dSq = distanceToSegmentSq(px, pz, r.points[j], r.points[j + 1]);
      if (dSq < minSq) minSq = dSq;
    }
  }
  return minSq < 34 * 34;
}

function buildWallAndRoofGeometry(
  polygon: Vec2[],
  baseY: number,
  topY: number,
  foundationBottomY: number,
): { wallGeo: THREE.BufferGeometry; plinthGeo: THREE.BufferGeometry; roofGeo: THREE.BufferGeometry } {
  // 1. Main Facade Walls with metric UVs (4m x 4m tile)
  const wallPos: number[] = [];
  const wallUvs: number[] = [];
  const wallIdx: number[] = [];
  let vCursor = 0;

  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    const uMax = segLen / 4;
    const vMax = (topY - baseY) / 4;

    wallPos.push(
      a.x, baseY, a.z,
      b.x, baseY, b.z,
      b.x, topY, b.z,
      a.x, topY, a.z,
    );
    wallUvs.push(
      0, 0,
      uMax, 0,
      uMax, vMax,
      0, vMax,
    );
    wallIdx.push(vCursor, vCursor + 1, vCursor + 2);
    wallIdx.push(vCursor, vCursor + 2, vCursor + 3);
    vCursor += 4;
  }

  const wallGeo = new THREE.BufferGeometry();
  wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wallPos, 3));
  wallGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wallUvs, 2));
  wallGeo.setIndex(wallIdx);
  wallGeo.computeVertexNormals();

  // 2. Plinth / Foundation skirt embedded into sloped ground
  const plinthPos: number[] = [];
  const plinthUvs: number[] = [];
  const plinthIdx: number[] = [];
  let pCursor = 0;

  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const segLen = Math.hypot(dx, dz) || 1;
    const nx = (-dz / segLen) * 0.08;
    const nz = (dx / segLen) * 0.08;

    plinthPos.push(
      a.x + nx, foundationBottomY, a.z + nz,
      b.x + nx, foundationBottomY, b.z + nz,
      b.x + nx, baseY, b.z + nz,
      a.x + nx, baseY, a.z + nz,
    );
    plinthUvs.push(0, 0, segLen / 3, 0, segLen / 3, 1, 0, 1);
    plinthIdx.push(pCursor, pCursor + 1, pCursor + 2);
    plinthIdx.push(pCursor, pCursor + 2, pCursor + 3);
    pCursor += 4;
  }

  const plinthGeo = new THREE.BufferGeometry();
  plinthGeo.setAttribute('position', new THREE.Float32BufferAttribute(plinthPos, 3));
  plinthGeo.setAttribute('uv', new THREE.Float32BufferAttribute(plinthUvs, 2));
  plinthGeo.setIndex(plinthIdx);
  plinthGeo.computeVertexNormals();

  // 3. Roof Cap (using ShapeGeometry in XZ)
  const shape = new THREE.Shape();
  shape.moveTo(polygon[0].x, -polygon[0].z);
  for (let i = 1; i < polygon.length; i++) {
    shape.lineTo(polygon[i].x, -polygon[i].z);
  }
  shape.closePath();

  const roofGeo = new THREE.ShapeGeometry(shape);
  roofGeo.rotateX(-Math.PI / 2);
  roofGeo.translate(0, topY, 0);

  return { wallGeo, plinthGeo, roofGeo };
}

function addRooftopMechanicals(
  building: UrbanBuilding,
  topY: number,
  group: THREE.Group,
  mats: {
    concrete: THREE.Material;
    metal: THREE.Material;
    darkTrim: THREE.Material;
  },
  disposables: { geometries: THREE.BufferGeometry[] },
): void {
  const cx = building.centroid.x;
  const cz = building.centroid.z;

  // Parapet wall segments around perimeter
  for (let i = 0; i < building.polygon.length; i++) {
    const a = building.polygon[i];
    const b = building.polygon[(i + 1) % building.polygon.length];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len < 1.2) continue;
    const angle = Math.atan2(-(b.z - a.z), b.x - a.x);

    const parapetGeo = new THREE.BoxGeometry(len + 0.16, 0.52, 0.28);
    const parapet = new THREE.Mesh(parapetGeo, mats.concrete);
    parapet.position.set((a.x + b.x) * 0.5, topY + 0.24, (a.z + b.z) * 0.5);
    parapet.rotation.y = angle;
    parapet.castShadow = true;
    parapet.receiveShadow = true;
    group.add(parapet);
    disposables.geometries.push(parapetGeo);
  }

  // Composite rooftop assembly (3-6 parts) on larger roofs
  if (building.area > 95) {
    const roofCluster = new THREE.Group();
    roofCluster.position.set(cx, topY, cz);

    // 1. Stairwell penthouse bulk
    const pw = Math.min(5.2, Math.sqrt(building.area) * 0.24);
    const pd = Math.min(4.2, Math.sqrt(building.area) * 0.2);
    const ph = building.archetype === 'industrial' ? 1.8 : 2.5;
    const pentGeo = new THREE.BoxGeometry(pw, ph, pd);
    const pent = new THREE.Mesh(pentGeo, mats.concrete);
    pent.position.set(0, ph * 0.5, 0);
    pent.castShadow = true;
    pent.receiveShadow = true;
    roofCluster.add(pent);

    // 2. Penthouse cap lip
    const capGeo = new THREE.BoxGeometry(pw + 0.3, 0.2, pd + 0.3);
    const cap = new THREE.Mesh(capGeo, mats.darkTrim);
    cap.position.set(0, ph + 0.1, 0);
    roofCluster.add(cap);

    // 3. Rusted HVAC chiller box
    const hvacGeo = new THREE.BoxGeometry(1.7, 1.05, 1.25);
    const hvac = new THREE.Mesh(hvacGeo, mats.metal);
    hvac.position.set(pw * 0.72 + 1.2, 0.52, 0.4);
    hvac.castShadow = true;
    roofCluster.add(hvac);

    // 4. Cylindrical vent stack
    const ventGeo = new THREE.CylinderGeometry(0.24, 0.28, 1.5, 10);
    const vent = new THREE.Mesh(ventGeo, mats.metal);
    vent.position.set(-pw * 0.68 - 0.8, 0.75, -0.5);
    vent.castShadow = true;
    roofCluster.add(vent);

    // 5. Vent cowl cap
    const cowlGeo = new THREE.ConeGeometry(0.42, 0.28, 10);
    const cowl = new THREE.Mesh(cowlGeo, mats.darkTrim);
    cowl.position.set(-pw * 0.68 - 0.8, 1.58, -0.5);
    roofCluster.add(cowl);

    disposables.geometries.push(pentGeo, capGeo, hvacGeo, ventGeo, cowlGeo);
    group.add(roofCluster);
  }
}

export interface BuildingBuildResult {
  group: THREE.Group;
  interactables: THREE.Mesh[];
  totalBays: number;
  totalDoors: number;
}

export function buildBuildingsGroup(
  district: ParsedUrbanDistrict,
  textures: ProceduralTextureSet,
  decay: number,
  disposables: { geometries: THREE.BufferGeometry[]; materials: THREE.Material[] },
): BuildingBuildResult {
  const group = new THREE.Group();
  group.name = 'UrbanBuildings';

  // Archetype materials (subtle, weathered, desaturated)
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0xc2c4bd,
    map: textures.concreteMap,
    bumpMap: textures.concreteBump,
    bumpScale: 0.05,
    roughness: 0.88,
    metalness: 0.04,
  });
  const civicConcreteMat = new THREE.MeshStandardMaterial({
    color: 0xd0d1c9,
    map: textures.concreteMap,
    bumpMap: textures.concreteBump,
    bumpScale: 0.04,
    roughness: 0.84,
    metalness: 0.05,
  });
  const brickMat = new THREE.MeshStandardMaterial({
    color: 0xc8beb6,
    map: textures.brickMap,
    bumpMap: textures.brickBump,
    bumpScale: 0.06,
    roughness: 0.9,
    metalness: 0.03,
  });
  const industrialMetalMat = new THREE.MeshStandardMaterial({
    color: 0xb6b9b8,
    map: textures.metalMap,
    roughness: 0.62,
    metalness: 0.45,
  });
  const plinthMat = new THREE.MeshStandardMaterial({
    color: 0x454743,
    map: textures.concreteMap,
    roughness: 0.94,
    metalness: 0.04,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x3b3d3a,
    roughness: 0.92,
    metalness: 0.05,
  });
  const trimConcreteMat = new THREE.MeshStandardMaterial({
    color: 0x5c5f5a,
    roughness: 0.86,
    metalness: 0.06,
  });

  // Facade element materials
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x2c2f30,
    roughness: 0.55,
    metalness: 0.35,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, // tinted per-instance via setColorAt
    map: textures.windowGlassMap,
    roughness: 0.18,
    metalness: 0.22,
    envMapIntensity: 1.2,
  });
  const boardMat = new THREE.MeshStandardMaterial({
    color: 0xb5a694,
    map: textures.woodBoardMap,
    roughness: 0.92,
    metalness: 0.02,
  });
  const doorMat = new THREE.MeshStandardMaterial({
    color: 0x2b2927,
    roughness: 0.65,
    metalness: 0.35,
  });

  disposables.materials.push(
    concreteMat,
    civicConcreteMat,
    brickMat,
    industrialMetalMat,
    plinthMat,
    roofMat,
    trimConcreteMat,
    frameMat,
    glassMat,
    boardMat,
    doorMat,
  );

  const pickWallMat = (arch: BuildingArchetype, id: number): THREE.Material => {
    if (arch === 'industrial') {
      return id % 2 === 0 ? brickMat : industrialMetalMat;
    }
    if (arch === 'commercial') return brickMat;
    if (arch === 'civic') return civicConcreteMat;
    if (arch === 'residential') return id % 2 === 0 ? brickMat : concreteMat;
    return concreteMat;
  };

  // Collect instanced matrices for symmetrical facade details
  const frameMatrices: THREE.Matrix4[] = [];
  const sillMatrices: THREE.Matrix4[] = [];
  const glassMatrices: THREE.Matrix4[] = [];
  const glassColors: THREE.Color[] = [];
  const boardMatrices: THREE.Matrix4[] = [];
  const pilasterMatrices: THREE.Matrix4[] = [];
  const doorMatrices: THREE.Matrix4[] = [];
  const canopyMatrices: THREE.Matrix4[] = [];
  const stepMatrices: THREE.Matrix4[] = [];

  const interactables: THREE.Mesh[] = [];
  const dummy = new THREE.Object3D();

  let districtTotalBays = 0;
  let districtTotalDoors = 0;

  for (const b of district.buildings) {
    let minCornerY = Infinity;
    let avgCornerY = 0;
    for (const p of b.polygon) {
      const gy = groundHeightAt(p.x, p.z, district.seed, district.terrainRelief, district.roads);
      if (gy < minCornerY) minCornerY = gy;
      avgCornerY += gy;
    }
    avgCornerY /= b.polygon.length;

    const baseY = avgCornerY + 0.48;
    const topY = baseY + b.height;
    const foundationBottomY = minCornerY - 2.0;

    const { wallGeo, plinthGeo, roofGeo } = buildWallAndRoofGeometry(
      b.polygon,
      baseY,
      topY,
      foundationBottomY,
    );
    disposables.geometries.push(wallGeo, plinthGeo, roofGeo);

    const wallMat = pickWallMat(b.archetype, b.id);
    const wallMesh = new THREE.Mesh(wallGeo, wallMat);
    wallMesh.castShadow = true;
    wallMesh.receiveShadow = true;

    const plinthMesh = new THREE.Mesh(plinthGeo, plinthMat);
    plinthMesh.castShadow = true;
    plinthMesh.receiveShadow = true;

    const roofMesh = new THREE.Mesh(roofGeo, roofMat);
    roofMesh.receiveShadow = true;

    group.add(wallMesh, plinthMesh, roofMesh);

    addRooftopMechanicals(
      b,
      topY,
      group,
      {
        concrete: trimConcreteMat,
        metal: industrialMetalMat,
        darkTrim: frameMat,
      },
      disposables,
    );

    let bBays = 0;
    let bDoors = 0;

    // Symmetrical facade placement for every wall edge
    for (let wIdx = 0; wIdx < b.polygon.length; wIdx++) {
      const p0 = b.polygon[wIdx];
      const p1 = b.polygon[(wIdx + 1) % b.polygon.length];
      const dx = p1.x - p0.x;
      const dz = p1.z - p0.z;
      const wallLen = Math.hypot(dx, dz);
      if (wallLen < 3.0) continue;

      const tx = dx / wallLen;
      const tz = dz / wallLen;
      // Outward normal
      const nx = -tz;
      const nz = tx;
      // Yaw so local +Z points along outward normal and +X points along wall tangent
      const wallYaw = Math.atan2(nx, nz);

      const streetFacing = isWallStreetFacing(p0, p1, district.roads);

      const layout = computeSymmetricalFacade({
        wallLength: wallLen,
        levels: b.levels,
        floorHeight: b.floorHeight,
        archetype: b.archetype,
        isStreetFacing: streetFacing,
        buildingId: b.id,
        wallIndex: wIdx,
        decay,
      });

      bBays += layout.bayCount;
      bDoors += layout.doors.length;

      // Vertical pilasters
      for (const pu of layout.pilasterPositionsU) {
        const px = p0.x + tx * pu + nx * 0.08;
        const pz = p0.z + tz * pu + nz * 0.08;
        dummy.position.set(px, baseY + b.height * 0.5, pz);
        dummy.rotation.set(0, wallYaw, 0);
        dummy.scale.set(0.34, b.height, 0.16);
        dummy.updateMatrix();
        pilasterMatrices.push(dummy.matrix.clone());
      }

      // Windows
      for (const win of layout.windows) {
        const wx = p0.x + tx * win.uCenter;
        const wz = p0.z + tz * win.uCenter;
        const wy = baseY + win.yCenter;

        // Window outer frame
        dummy.position.set(wx + nx * 0.05, wy, wz + nz * 0.05);
        dummy.rotation.set(0, wallYaw, 0);
        dummy.scale.set(win.width + 0.14, win.height + 0.14, 0.12);
        dummy.updateMatrix();
        frameMatrices.push(dummy.matrix.clone());

        // Projecting stone sill below window
        dummy.position.set(wx + nx * 0.09, wy - win.height * 0.5 - 0.06, wz + nz * 0.09);
        dummy.rotation.set(0, wallYaw, 0);
        dummy.scale.set(win.width + 0.24, 0.11, 0.2);
        dummy.updateMatrix();
        sillMatrices.push(dummy.matrix.clone());

        // Top lintel
        dummy.position.set(wx + nx * 0.08, wy + win.height * 0.5 + 0.07, wz + nz * 0.08);
        dummy.rotation.set(0, wallYaw, 0);
        dummy.scale.set(win.width + 0.22, 0.13, 0.16);
        dummy.updateMatrix();
        sillMatrices.push(dummy.matrix.clone());

        if (win.state === 'boarded') {
          dummy.position.set(wx + nx * 0.085, wy, wz + nz * 0.085);
          dummy.rotation.set(0, wallYaw, 0);
          dummy.scale.set(win.width, win.height, 0.06);
          dummy.updateMatrix();
          boardMatrices.push(dummy.matrix.clone());
        } else {
          // Glass / interior cavity pane
          dummy.position.set(wx + nx * 0.075, wy, wz + nz * 0.075);
          dummy.rotation.set(0, wallYaw, 0);
          dummy.scale.set(win.width - 0.06, win.height - 0.06, 0.05);
          dummy.updateMatrix();
          glassMatrices.push(dummy.matrix.clone());

          const shadeSeed = deterministicHash(b.id, win.floorIndex * 31 + win.bayIndex, wIdx);
          if (win.state === 'broken') {
            // Very dark hollow interior void
            glassColors.push(new THREE.Color(0x181c1e));
          } else if (win.state === 'dark') {
            glassColors.push(new THREE.Color(0x364047));
          } else {
            // Dusty muted overcast reflection
            const c = 0.48 + shadeSeed * 0.14;
            glassColors.push(new THREE.Color(c * 0.88, c * 0.96, c));
          }
        }
      }

      // Ground-floor symmetrical doors
      for (const door of layout.doors) {
        const dxPos = p0.x + tx * door.uCenter;
        const dzPos = p0.z + tz * door.uCenter;
        const dyPos = baseY + door.yCenter;

        // Door frame surround
        dummy.position.set(dxPos + nx * 0.06, dyPos, dzPos + nz * 0.06);
        dummy.rotation.set(0, wallYaw, 0);
        dummy.scale.set(door.width + 0.26, door.height + 0.18, 0.16);
        dummy.updateMatrix();
        sillMatrices.push(dummy.matrix.clone());

        // Recessed metal/wood door leaf
        dummy.position.set(dxPos + nx * 0.08, dyPos, dzPos + nz * 0.08);
        dummy.rotation.set(0, wallYaw, 0);
        dummy.scale.set(door.width, door.height, 0.08);
        dummy.updateMatrix();
        doorMatrices.push(dummy.matrix.clone());

        // Concrete entrance canopy
        if (door.hasCanopy) {
          dummy.position.set(
            dxPos + nx * 0.65,
            baseY + door.height + 0.24,
            dzPos + nz * 0.65,
          );
          dummy.rotation.set(0, wallYaw, 0);
          dummy.scale.set(door.width + 0.9, 0.16, 1.3);
          dummy.updateMatrix();
          canopyMatrices.push(dummy.matrix.clone());
        }

        // Ground concrete landing step
        if (door.hasSteps) {
          dummy.position.set(dxPos + nx * 0.55, baseY - 0.16, dzPos + nz * 0.55);
          dummy.rotation.set(0, wallYaw, 0);
          dummy.scale.set(door.width + 0.8, 0.36, 1.15);
          dummy.updateMatrix();
          stepMatrices.push(dummy.matrix.clone());
        }
      }
    }

    districtTotalBays += bBays;
    districtTotalDoors += bDoors;

    const info: SelectedBuildingInfo = {
      id: b.id,
      name: b.name || `Structure #${b.id}`,
      archetype: b.archetype,
      levels: b.levels,
      heightMeters: Math.round(b.height * 10) / 10,
      footprintSqm: Math.round(b.area),
      facadeCount: b.polygon.length,
      totalBays: bBays,
      totalDoors: bDoors,
      tags: b.tags,
    };
    wallMesh.userData.buildingInfo = info;
    wallMesh.userData.buildingCenter = { x: b.centroid.x, y: baseY + b.height * 0.5, z: b.centroid.z };
    interactables.push(wallMesh);
  }

  // Build InstancedMesh batches
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  disposables.geometries.push(unitBox);

  const addInstanced = (
    matrices: THREE.Matrix4[],
    mat: THREE.Material,
    castShadow: boolean,
    colors?: THREE.Color[],
  ) => {
    if (matrices.length === 0) return;
    const im = new THREE.InstancedMesh(unitBox, mat, matrices.length);
    im.castShadow = castShadow;
    im.receiveShadow = true;
    for (let i = 0; i < matrices.length; i++) {
      im.setMatrixAt(i, matrices[i]);
      if (colors) im.setColorAt(i, colors[i]);
    }
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    group.add(im);
  };

  addInstanced(frameMatrices, frameMat, false);
  addInstanced(sillMatrices, trimConcreteMat, true);
  addInstanced(glassMatrices, glassMat, false, glassColors);
  addInstanced(boardMatrices, boardMat, false);
  addInstanced(pilasterMatrices, trimConcreteMat, true);
  addInstanced(doorMatrices, doorMat, false);
  addInstanced(canopyMatrices, trimConcreteMat, true);
  addInstanced(stepMatrices, plinthMat, true);

  return {
    group,
    interactables,
    totalBays: districtTotalBays,
    totalDoors: districtTotalDoors,
  };
}
