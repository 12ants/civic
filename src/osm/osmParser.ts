import type {
  BuildingArchetype,
  DistrictBounds,
  LanduseType,
  OsmNode,
  OsmResponse,
  OsmWay,
  ParsedUrbanDistrict,
  RoadClass,
  UrbanBuilding,
  UrbanLanduse,
  UrbanRoad,
  UrbanTreeNode,
  Vec2,
} from './types';

const EARTH_RADIUS_M = 6378137;

export function projectLatLon(
  lat: number,
  lon: number,
  originLat: number,
  originLon: number,
): Vec2 {
  const latRad = (originLat * Math.PI) / 180;
  const dLat = ((lat - originLat) * Math.PI) / 180;
  const dLon = ((lon - originLon) * Math.PI) / 180;
  const x = dLon * Math.cos(latRad) * EARTH_RADIUS_M;
  // North is -Z in Three.js so East (+X) x Up (+Y) = South (+Z)
  const rawZ = -dLat * EARTH_RADIUS_M;
  return { x: x === 0 ? 0 : x, z: rawZ === 0 ? 0 : rawZ };
}

export function computeSignedAreaXZ(poly: Vec2[]): number {
  let area = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    area += a.x * b.z - b.x * a.z;
  }
  return area * 0.5;
}

export function cleanPolygon(raw: Vec2[], minEdgeLen = 0.6): Vec2[] {
  if (raw.length < 3) return [];
  const pts: Vec2[] = [];
  // Remove closing duplicate if identical
  const limit =
    raw.length > 3 &&
    Math.hypot(raw[0].x - raw[raw.length - 1].x, raw[0].z - raw[raw.length - 1].z) < 0.05
      ? raw.length - 1
      : raw.length;

  for (let i = 0; i < limit; i++) {
    const p = raw[i];
    if (pts.length === 0) {
      pts.push(p);
    } else {
      const prev = pts[pts.length - 1];
      if (Math.hypot(p.x - prev.x, p.z - prev.z) >= minEdgeLen) {
        pts.push(p);
      }
    }
  }
  if (
    pts.length >= 3 &&
    Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].z - pts[pts.length - 1].z) < minEdgeLen
  ) {
    pts.pop();
  }
  if (pts.length < 3) return [];

  // Normalize winding: in XZ plane with +Y up, clockwise in screen (x right, z down)
  // means signed area > 0 corresponds to outward normal pointing right of edge (a->b).
  // Let's normalize to signedArea < 0 (CCW in standard mathematical X,-Z top-down)
  // Wait: let's verify! For a unit square (0,0)->(1,0)->(1,-1)->(0,-1) (East, North, West, South):
  // In XZ: (0,0)->(1,0)->(1,-1)->(0,-1):
  // a=(0,0), b=(1,0): 0 - 0 = 0
  // a=(1,0), b=(1,-1): 1*(-1) - 1*0 = -1
  // a=(1,-1), b=(0,-1): 1*(-1) - 0*(-1) = -1
  // a=(0,-1), b=(0,0): 0 - 0 = 0
  // Sum = -2 => signedArea = -1 < 0.
  // For edge (0,0)->(1,0), dx=1, dz=0. Outward normal should point South (+Z = (0, 1)).
  // Right-hand perpendicular of (dx, dz) = (-dz, dx) = (0, 1) -> South!
  // Let's double-check edge (1,0)->(1,-1): dx=0, dz=-1. (-dz, dx) = (1, 0) -> East!
  // Yes! When signedArea < 0, outward normal of edge (a -> b) is ALWAYS (-dz, dx) / len!
  if (computeSignedAreaXZ(pts) > 0) {
    pts.reverse();
  }
  return pts;
}

export function polygonCentroid(poly: Vec2[]): Vec2 {
  let sx = 0;
  let sz = 0;
  for (const p of poly) {
    sx += p.x;
    sz += p.z;
  }
  return { x: sx / poly.length, z: sz / poly.length };
}

export function hashStringToSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function classifyBuilding(tags: Record<string, string>, area: number): BuildingArchetype {
  const b = (tags.building || '').toLowerCase();
  const lu = (tags.landuse || '').toLowerCase();
  if (b === 'industrial' || b === 'warehouse' || b === 'factory' || lu === 'industrial') {
    return 'industrial';
  }
  if (b === 'commercial' || b === 'retail' || b === 'office') {
    return 'commercial';
  }
  if (b === 'public' || b === 'civic' || b === 'school' || b === 'hospital' || b === 'cultural') {
    return 'civic';
  }
  if (b === 'apartments' || area > 260) {
    return 'apartments';
  }
  return 'residential';
}

function deriveLevels(
  tags: Record<string, string>,
  archetype: BuildingArchetype,
  area: number,
  wayId: number,
): { levels: number; floorHeight: number; height: number } {
  const rawLevels = Number(tags['building:levels']);
  const rawHeight = Number((tags.height || '').replace(/[^\d.]/g, ''));

  let floorHeight = 3.2;
  if (archetype === 'industrial') floorHeight = 4.4;
  else if (archetype === 'civic') floorHeight = 3.8;
  else if (archetype === 'commercial') floorHeight = 3.5;

  if (Number.isFinite(rawLevels) && rawLevels >= 1 && rawLevels <= 60) {
    const levels = Math.round(rawLevels);
    const height =
      Number.isFinite(rawHeight) && rawHeight > 2.5 ? rawHeight : levels * floorHeight;
    return { levels, floorHeight: height / levels, height };
  }

  if (Number.isFinite(rawHeight) && rawHeight > 2.5 && rawHeight < 300) {
    const levels = Math.max(1, Math.round(rawHeight / floorHeight));
    return { levels, floorHeight: rawHeight / levels, height: rawHeight };
  }

  // Deterministic realistic fallback based on footprint & archetype
  const jitter = Math.abs((wayId * 2654435761) % 3);
  let levels = 2;
  if (archetype === 'apartments') {
    levels = area > 700 ? 6 + jitter : 4 + jitter;
  } else if (archetype === 'industrial') {
    levels = area > 1200 ? 2 + (jitter % 2) : 1 + (jitter % 2);
  } else if (archetype === 'commercial') {
    levels = 3 + jitter;
  } else if (archetype === 'civic') {
    levels = 2 + (jitter % 2);
  } else {
    levels = 1 + (jitter % 2);
  }

  return { levels, floorHeight, height: levels * floorHeight };
}

function classifyRoad(tags: Record<string, string>): {
  roadClass: RoadClass;
  width: number;
  sidewalkWidth: number;
  hasCenterline: boolean;
} {
  const hw = (tags.highway || 'residential').toLowerCase();
  const parsedWidth = Number((tags.width || '').replace(/[^\d.]/g, ''));
  const hasParsedWidth = Number.isFinite(parsedWidth) && parsedWidth >= 2 && parsedWidth <= 35;

  if (hw === 'primary' || hw === 'trunk' || hw === 'primary_link') {
    return {
      roadClass: 'primary',
      width: hasParsedWidth ? parsedWidth : 12.0,
      sidewalkWidth: 2.8,
      hasCenterline: true,
    };
  }
  if (hw === 'secondary' || hw === 'secondary_link') {
    return {
      roadClass: 'secondary',
      width: hasParsedWidth ? parsedWidth : 9.5,
      sidewalkWidth: 2.4,
      hasCenterline: true,
    };
  }
  if (hw === 'tertiary') {
    return {
      roadClass: 'tertiary',
      width: hasParsedWidth ? parsedWidth : 8.0,
      sidewalkWidth: 2.0,
      hasCenterline: true,
    };
  }
  if (hw === 'service' || hw === 'track') {
    return {
      roadClass: 'service',
      width: hasParsedWidth ? parsedWidth : 4.8,
      sidewalkWidth: 1.0,
      hasCenterline: false,
    };
  }
  if (hw === 'footway' || hw === 'path' || hw === 'pedestrian') {
    return {
      roadClass: 'footway',
      width: hasParsedWidth ? parsedWidth : 2.6,
      sidewalkWidth: 0,
      hasCenterline: false,
    };
  }
  return {
    roadClass: 'residential',
    width: hasParsedWidth ? parsedWidth : 6.6,
    sidewalkWidth: 1.8,
    hasCenterline: false,
  };
}

export function parseOsmDistrict(
  osm: OsmResponse,
  options: {
    name: string;
    centerLat?: number;
    centerLon?: number;
    terrainRelief?: number;
  },
): ParsedUrbanDistrict {
  const nodeMap = new Map<number, OsmNode>();
  const ways: OsmWay[] = [];

  for (const el of osm.elements || []) {
    if (el.type === 'node') {
      nodeMap.set(el.id, el);
    } else if (el.type === 'way') {
      ways.push(el);
    }
  }

  let originLat = options.centerLat;
  let originLon = options.centerLon;

  if (originLat === undefined || originLon === undefined) {
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLon = Infinity;
    let maxLon = -Infinity;
    for (const node of nodeMap.values()) {
      if (node.lat < minLat) minLat = node.lat;
      if (node.lat > maxLat) maxLat = node.lat;
      if (node.lon < minLon) minLon = node.lon;
      if (node.lon > maxLon) maxLon = node.lon;
    }
    originLat = Number.isFinite(minLat) ? (minLat + maxLat) * 0.5 : 0;
    originLon = Number.isFinite(minLon) ? (minLon + maxLon) * 0.5 : 0;
  }

  const buildings: UrbanBuilding[] = [];
  const roads: UrbanRoad[] = [];
  const landuses: UrbanLanduse[] = [];
  const trees: UrbanTreeNode[] = [];

  for (const node of nodeMap.values()) {
    if (node.tags?.natural === 'tree') {
      const p = projectLatLon(node.lat, node.lon, originLat, originLon);
      trees.push({ id: node.id, x: p.x, z: p.z });
    }
  }

  for (const way of ways) {
    const tags = way.tags || {};
    const rawPts: Vec2[] = [];
    for (const nodeId of way.nodes) {
      const n = nodeMap.get(nodeId);
      if (n) {
        rawPts.push(projectLatLon(n.lat, n.lon, originLat, originLon));
      }
    }

    if (tags.building) {
      const polygon = cleanPolygon(rawPts, 0.7);
      if (polygon.length < 3) continue;
      const area = Math.abs(computeSignedAreaXZ(polygon));
      if (area < 12) continue;
      const centroid = polygonCentroid(polygon);
      const archetype = classifyBuilding(tags, area);
      const { levels, floorHeight, height } = deriveLevels(tags, archetype, area, way.id);
      const roofStyle =
        archetype === 'industrial' && area > 380
          ? 'pitched-industrial'
          : levels >= 5
            ? 'stepped-penthouse'
            : 'flat-parapet';

      buildings.push({
        id: way.id,
        name: tags.name,
        archetype,
        polygon,
        centroid,
        area,
        levels,
        floorHeight,
        height,
        roofStyle,
        tags,
      });
    } else if (tags.highway) {
      if (rawPts.length < 2) continue;
      const { roadClass, width, sidewalkWidth, hasCenterline } = classifyRoad(tags);
      roads.push({
        id: way.id,
        name: tags.name,
        roadClass,
        points: rawPts,
        width,
        sidewalkWidth,
        hasCenterline,
        tags,
      });
    } else if (tags.landuse || tags.natural || tags.leisure) {
      const polygon = cleanPolygon(rawPts, 0.8);
      if (polygon.length < 3) continue;
      const lu = (tags.landuse || tags.natural || tags.leisure || '').toLowerCase();
      let landuseType: LanduseType = 'scrub';
      if (lu === 'water' || lu === 'basin') landuseType = 'water';
      else if (lu === 'park' || lu === 'grass' || lu === 'forest' || lu === 'wood')
        landuseType = 'park';
      else if (lu === 'industrial') landuseType = 'industrial';
      else if (lu === 'plaza' || lu === 'square') landuseType = 'plaza';

      landuses.push({
        id: way.id,
        landuseType,
        polygon,
        centroid: polygonCentroid(polygon),
      });
    }
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  const expand = (p: Vec2) => {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  };

  for (const b of buildings) b.polygon.forEach(expand);
  for (const r of roads) r.points.forEach(expand);

  if (!Number.isFinite(minX)) {
    minX = -80;
    maxX = 80;
    minZ = -80;
    maxZ = 80;
  }

  const bounds: DistrictBounds = {
    minX,
    maxX,
    minZ,
    maxZ,
    radius: Math.max(80, Math.hypot(maxX - minX, maxZ - minZ) * 0.5),
  };

  // Pick a clear road spawn point looking toward the tallest/central landmark building
  const landmark =
    buildings.reduce<UrbanBuilding | null>(
      (best, b) => (!best || b.height > best.height ? b : best),
      null,
    ) || null;

  let spawnPoint = { x: 0, z: 32, lookAtX: 0, lookAtZ: 0 };
  if (roads.length > 0) {
    // Prefer a primary/secondary/residential road near the center
    const mainRoad =
      roads.find((r) => r.roadClass === 'primary' || r.roadClass === 'secondary') ||
      roads.find((r) => r.roadClass === 'residential') ||
      roads[0];
    const midIdx = Math.floor(mainRoad.points.length / 2);
    const pA = mainRoad.points[Math.max(0, midIdx - 1)];
    const pB = mainRoad.points[Math.min(mainRoad.points.length - 1, midIdx)];
    const sx = (pA.x + pB.x) * 0.5;
    const sz = (pA.z + pB.z) * 0.5;
    spawnPoint = {
      x: sx,
      z: sz,
      lookAtX: landmark ? landmark.centroid.x : pB.x,
      lookAtZ: landmark ? landmark.centroid.z : pB.z,
    };
  }

  return {
    name: options.name,
    centerLat: originLat,
    centerLon: originLon,
    seed: hashStringToSeed(`${options.name}:${originLat.toFixed(4)}:${originLon.toFixed(4)}`),
    terrainRelief: options.terrainRelief ?? 2.2,
    buildings,
    roads,
    landuses,
    trees,
    bounds,
    spawnPoint,
  };
}
