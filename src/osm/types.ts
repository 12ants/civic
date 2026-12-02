export interface OsmNode {
  type: 'node';
  id: number;
  lat: number;
  lon: number;
  tags?: Record<string, string>;
}

export interface OsmWay {
  type: 'way';
  id: number;
  nodes: number[];
  tags?: Record<string, string>;
}

export interface OsmRelationMember {
  type: 'node' | 'way' | 'relation';
  ref: number;
  role: string;
}

export interface OsmRelation {
  type: 'relation';
  id: number;
  members: OsmRelationMember[];
  tags?: Record<string, string>;
}

export type OsmElement = OsmNode | OsmWay | OsmRelation;

export interface OsmResponse {
  version?: number;
  generator?: string;
  elements: OsmElement[];
}

export interface Vec2 {
  x: number;
  z: number;
}

export type BuildingArchetype =
  | 'apartments'
  | 'industrial'
  | 'commercial'
  | 'civic'
  | 'residential';

export interface UrbanBuilding {
  id: number;
  name?: string;
  archetype: BuildingArchetype;
  polygon: Vec2[]; // Counter-clockwise in XZ plane (when looking down from +Y, x right, z down -> signed area check)
  centroid: Vec2;
  area: number;
  levels: number;
  floorHeight: number;
  height: number;
  roofStyle: 'flat-parapet' | 'pitched-industrial' | 'stepped-penthouse';
  tags: Record<string, string>;
}

export type RoadClass =
  | 'primary'
  | 'secondary'
  | 'tertiary'
  | 'residential'
  | 'service'
  | 'footway';

export interface UrbanRoad {
  id: number;
  name?: string;
  roadClass: RoadClass;
  points: Vec2[];
  width: number;
  sidewalkWidth: number;
  hasCenterline: boolean;
  tags: Record<string, string>;
}

export type LanduseType = 'park' | 'scrub' | 'industrial' | 'water' | 'plaza';

export interface UrbanLanduse {
  id: number;
  landuseType: LanduseType;
  polygon: Vec2[];
  centroid: Vec2;
}

export interface UrbanTreeNode {
  id: number;
  x: number;
  z: number;
}

export interface DistrictBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  radius: number;
}

export interface ParsedUrbanDistrict {
  name: string;
  centerLat: number;
  centerLon: number;
  seed: number;
  terrainRelief: number;
  buildings: UrbanBuilding[];
  roads: UrbanRoad[];
  landuses: UrbanLanduse[];
  trees: UrbanTreeNode[];
  bounds: DistrictBounds;
  spawnPoint: { x: number; z: number; lookAtX: number; lookAtZ: number };
}

export interface SelectedBuildingInfo {
  id: number;
  name: string;
  archetype: BuildingArchetype;
  levels: number;
  heightMeters: number;
  footprintSqm: number;
  facadeCount: number;
  totalBays: number;
  totalDoors: number;
  tags: Record<string, string>;
}
