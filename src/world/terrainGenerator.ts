import * as THREE from 'three';
import type { ParsedUrbanDistrict } from '../osm/types';
import type { ProceduralTextureSet } from './textures';
import { fbm2D, groundHeightAt } from './terrainMath';

export function buildTerrainGroup(
  district: ParsedUrbanDistrict,
  textures: ProceduralTextureSet,
  disposables: { geometries: THREE.BufferGeometry[]; materials: THREE.Material[] },
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'UrbanTerrain';

  const extent = Math.max(460, district.bounds.radius * 3.2);
  const segments = 64;
  const geo = new THREE.PlaneGeometry(extent, extent, segments, segments);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = groundHeightAt(x, z, district.seed, district.terrainRelief, district.roads);
    pos.setY(i, y);

    // Subtle vertex tinting: damp mossy low spots, dry muted earth on rises
    const n = fbm2D(x * 0.025, z * 0.025, district.seed + 303);
    const damp = Math.max(0, Math.min(1, 0.5 + n * 0.5));
    colors[i * 3] = 0.72 + damp * 0.14;
    colors[i * 3 + 1] = 0.76 + damp * 0.12;
    colors[i * 3 + 2] = 0.68 + damp * 0.1;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.terrainMap,
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.02,
  });

  const terrainMesh = new THREE.Mesh(geo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  disposables.geometries.push(geo);
  disposables.materials.push(terrainMat);

  // Landuse zones (plazas, parks, water basins)
  const plazaMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.sidewalkMap,
    roughness: 0.88,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const parkMat = new THREE.MeshStandardMaterial({
    color: 0x454d3b,
    roughness: 0.95,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x2a363b,
    roughness: 0.16,
    metalness: 0.35,
  });
  disposables.materials.push(plazaMat, parkMat, waterMat);

  for (const lu of district.landuses) {
    if (lu.polygon.length < 3) continue;
    const shape = new THREE.Shape();
    shape.moveTo(lu.polygon[0].x, -lu.polygon[0].z);
    for (let i = 1; i < lu.polygon.length; i++) {
      shape.lineTo(lu.polygon[i].x, -lu.polygon[i].z);
    }
    shape.closePath();

    const luGeo = new THREE.ShapeGeometry(shape);
    luGeo.rotateX(-Math.PI / 2);

    // Sample average terrain height under landuse polygon
    let avgH = 0;
    for (const p of lu.polygon) {
      avgH += groundHeightAt(p.x, p.z, district.seed, district.terrainRelief, district.roads);
    }
    avgH /= lu.polygon.length;

    const pAttr = luGeo.attributes.position;
    for (let i = 0; i < pAttr.count; i++) {
      const vx = pAttr.getX(i);
      const vz = pAttr.getZ(i);
      const gh = groundHeightAt(vx, vz, district.seed, district.terrainRelief, district.roads);
      const yOffset = lu.landuseType === 'water' ? avgH - 0.15 : gh + 0.025;
      pAttr.setY(i, yOffset);
    }
    luGeo.computeVertexNormals();

    const mat =
      lu.landuseType === 'water'
        ? waterMat
        : lu.landuseType === 'plaza'
          ? plazaMat
          : parkMat;

    const mesh = new THREE.Mesh(luGeo, mat);
    mesh.receiveShadow = true;
    group.add(mesh);
    disposables.geometries.push(luGeo);
  }

  return group;
}
