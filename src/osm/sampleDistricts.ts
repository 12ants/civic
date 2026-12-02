import type { OsmElement, OsmResponse } from './types';

export interface DistrictPresetMeta {
  id: 'pripyat' | 'packard' | 'hashima';
  label: string;
  shortLabel: string;
  region: string;
  centerLat: number;
  centerLon: number;
  terrainRelief: number;
}

export const DISTRICT_PRESETS: DistrictPresetMeta[] = [
  {
    id: 'pripyat',
    label: 'Pripyat Sector 04',
    shortLabel: 'Pripyat',
    region: 'Kyiv Oblast · 51.4052° N, 30.0575° E',
    centerLat: 51.4052,
    centerLon: 30.0575,
    terrainRelief: 1.8,
  },
  {
    id: 'packard',
    label: 'Packard Industrial',
    shortLabel: 'Detroit',
    region: 'Wayne County · 42.3782° N, 83.0285° W',
    centerLat: 42.3782,
    centerLon: -83.0285,
    terrainRelief: 1.4,
  },
  {
    id: 'hashima',
    label: 'Gunkanjima Core',
    shortLabel: 'Hashima',
    region: 'Nagasaki · 32.6278° N, 129.7385° E',
    centerLat: 32.6278,
    centerLon: 129.7385,
    terrainRelief: 3.1,
  },
];

const EARTH_R = 6378137;

class OsmDatasetBuilder {
  private elements: OsmElement[] = [];
  private nextId = 1000;
  private originLat: number;
  private originLon: number;
  private cosLat: number;

  constructor(originLat: number, originLon: number) {
    this.originLat = originLat;
    this.originLon = originLon;
    this.cosLat = Math.cos((originLat * Math.PI) / 180);
  }

  private addNode(xMeters: number, zMeters: number, tags?: Record<string, string>): number {
    const id = this.nextId++;
    const dLat = -zMeters / EARTH_R;
    const dLon = xMeters / (EARTH_R * this.cosLat);
    const lat = this.originLat + (dLat * 180) / Math.PI;
    const lon = this.originLon + (dLon * 180) / Math.PI;
    this.elements.push({ type: 'node', id, lat, lon, ...(tags ? { tags } : {}) });
    return id;
  }

  addRoad(
    pts: Array<[number, number]>,
    tags: Record<string, string>,
  ): void {
    const nodes = pts.map(([x, z]) => this.addNode(x, z));
    this.elements.push({ type: 'way', id: this.nextId++, nodes, tags });
  }

  addBuildingRect(
    cx: number,
    cz: number,
    w: number,
    d: number,
    rotDeg: number,
    tags: Record<string, string>,
  ): void {
    const rad = (rotDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const hw = w * 0.5;
    const hd = d * 0.5;
    const corners: Array<[number, number]> = [
      [-hw, -hd],
      [hw, -hd],
      [hw, hd],
      [-hw, hd],
    ];
    const nodes = corners.map(([lx, lz]) => {
      const wx = cx + lx * cos - lz * sin;
      const wz = cz + lx * sin + lz * cos;
      return this.addNode(wx, wz);
    });
    nodes.push(nodes[0]);
    this.elements.push({ type: 'way', id: this.nextId++, nodes, tags });
  }

  addBuildingPoly(
    pts: Array<[number, number]>,
    tags: Record<string, string>,
  ): void {
    const nodes = pts.map(([x, z]) => this.addNode(x, z));
    nodes.push(nodes[0]);
    this.elements.push({ type: 'way', id: this.nextId++, nodes, tags });
  }

  addLandusePoly(
    pts: Array<[number, number]>,
    tags: Record<string, string>,
  ): void {
    const nodes = pts.map(([x, z]) => this.addNode(x, z));
    nodes.push(nodes[0]);
    this.elements.push({ type: 'way', id: this.nextId++, nodes, tags });
  }

  addTree(x: number, z: number): void {
    this.addNode(x, z, { natural: 'tree' });
  }

  build(): OsmResponse {
    return {
      version: 0.6,
      generator: 'CivicSurvey-OSM-Dataset',
      elements: this.elements,
    };
  }
}

function buildPripyatDataset(): OsmResponse {
  const b = new OsmDatasetBuilder(51.4052, 30.0575);

  // Main arterial avenues and residential streets
  b.addRoad(
    [
      [-140, 0],
      [-45, 0],
      [45, 0],
      [140, 0],
    ],
    { highway: 'primary', name: 'Kurchatova Prospekt', width: '12' },
  );
  b.addRoad(
    [
      [0, -135],
      [0, -45],
      [0, 0],
      [0, 48],
      [0, 135],
    ],
    { highway: 'secondary', name: 'Heroiv Stalingrada St', width: '10' },
  );
  b.addRoad(
    [
      [-130, -68],
      [-55, -68],
      [0, -68],
      [62, -68],
      [130, -68],
    ],
    { highway: 'residential', name: 'Druzhby Narodiv St', width: '7' },
  );
  b.addRoad(
    [
      [-130, 68],
      [-60, 68],
      [0, 68],
      [65, 68],
      [130, 68],
    ],
    { highway: 'residential', name: 'Sportyvna St', width: '7' },
  );
  b.addRoad(
    [
      [-68, -125],
      [-68, -68],
      [-68, 0],
      [-68, 68],
      [-68, 125],
    ],
    { highway: 'tertiary', name: 'Lesia Ukrainka St', width: '8' },
  );
  b.addRoad(
    [
      [68, -125],
      [68, -68],
      [68, 0],
      [68, 68],
      [68, 125],
    ],
    { highway: 'tertiary', name: 'Lazareva St', width: '8' },
  );
  // Courtyard service roads & pedestrian paths
  b.addRoad(
    [
      [-68, -34],
      [-26, -34],
      [-26, -68],
    ],
    { highway: 'service', name: 'Courtyard Access 4A' },
  );
  b.addRoad(
    [
      [26, 0],
      [26, 36],
      [68, 36],
    ],
    { highway: 'footway', name: 'Square Walk' },
  );

  // Landuses: Central Civic Plaza + overgrown parks
  b.addLandusePoly(
    [
      [10, -56],
      [56, -56],
      [56, -12],
      [10, -12],
    ],
    { leisure: 'plaza', landuse: 'plaza' },
  );
  b.addLandusePoly(
    [
      [-58, 12],
      [-12, 12],
      [-12, 56],
      [-58, 56],
    ],
    { landuse: 'park', natural: 'wood' },
  );
  b.addLandusePoly(
    [
      [82, 14],
      [126, 14],
      [126, 56],
      [82, 56],
    ],
    { landuse: 'grass', natural: 'scrub' },
  );

  // Civic Landmark: Palace of Culture Energetik (symmetrical U-plan)
  b.addBuildingPoly(
    [
      [18, -50],
      [48, -50],
      [48, -24],
      [40, -24],
      [40, -34],
      [26, -34],
      [26, -24],
      [18, -24],
    ],
    {
      building: 'civic',
      'building:levels': '3',
      name: 'Palace of Culture Energetik',
    },
  );

  // Hotel Polissya (tall 7-story modernist slab facing central square)
  b.addBuildingRect(-32, -26, 34, 13, 0, {
    building: 'commercial',
    'building:levels': '7',
    name: 'Polissya Block',
  });

  // Residential Panel Apartment Blocks (5-story & 9-story Soviet blocks)
  b.addBuildingRect(-42, -52, 30, 12, 0, {
    building: 'apartments',
    'building:levels': '5',
    name: 'Khrushchyovka Block 12',
  });
  b.addBuildingRect(34, 24, 38, 13, 0, {
    building: 'apartments',
    'building:levels': '5',
    name: 'Microdistrict 4 — Bldg 18',
  });
  b.addBuildingRect(34, 48, 34, 12, 0, {
    building: 'apartments',
    'building:levels': '5',
    name: 'Microdistrict 4 — Bldg 20',
  });
  b.addBuildingRect(-96, -24, 14, 34, 0, {
    building: 'apartments',
    'building:levels': '6',
    name: 'Lesia Ukrainka 7',
  });
  b.addBuildingRect(-96, 26, 32, 13, 0, {
    building: 'apartments',
    'building:levels': '5',
    name: 'Lesia Ukrainka 11',
  });
  b.addBuildingRect(-96, 48, 32, 12, 0, {
    building: 'apartments',
    'building:levels': '5',
    name: 'Lesia Ukrainka 13',
  });
  b.addBuildingRect(98, -28, 34, 13, 0, {
    building: 'apartments',
    'building:levels': '8',
    name: 'Tower Block 9',
  });
  b.addBuildingRect(102, -52, 14, 24, 0, {
    building: 'apartments',
    'building:levels': '5',
    name: 'Lazareva 4',
  });

  // L-shaped residential block in NW
  b.addBuildingPoly(
    [
      [-115, -112],
      [-78, -112],
      [-78, -100],
      [-103, -100],
      [-103, -80],
      [-115, -80],
    ],
    { building: 'apartments', 'building:levels': '5', name: 'North Wing 2' },
  );
  b.addBuildingRect(-34, -92, 36, 13, 0, {
    building: 'apartments',
    'building:levels': '5',
    name: 'Druzhby Narodiv 14',
  });
  b.addBuildingRect(34, -92, 36, 13, 0, {
    building: 'apartments',
    'building:levels': '6',
    name: 'Druzhby Narodiv 16',
  });
  b.addBuildingRect(98, -94, 30, 14, 0, {
    building: 'civic',
    'building:levels': '3',
    name: 'Secondary School No. 3',
  });

  // Southern blocks
  b.addBuildingRect(-34, 92, 36, 13, 0, {
    building: 'apartments',
    'building:levels': '5',
    name: 'Sportyvna 6',
  });
  b.addBuildingRect(34, 92, 34, 13, 0, {
    building: 'apartments',
    'building:levels': '5',
    name: 'Sportyvna 8',
  });
  b.addBuildingRect(-98, 94, 28, 15, 0, {
    building: 'commercial',
    'building:levels': '2',
    name: 'Raduga Department Store',
  });
  b.addBuildingRect(96, 94, 26, 16, 0, {
    building: 'civic',
    'building:levels': '2',
    name: 'Municipal Clinic Annex',
  });
  // Utility & substation buildings
  b.addBuildingRect(-38, 34, 14, 10, 0, {
    building: 'industrial',
    'building:levels': '1',
    name: 'District Substation 2',
  });
  b.addBuildingRect(102, 32, 16, 12, 0, {
    building: 'industrial',
    'building:levels': '1',
    name: 'Boiler House 4',
  });

  // Overgrown street & courtyard trees
  const treeCoords: Array<[number, number]> = [
    [-50, -9],
    [-22, -9],
    [22, -9],
    [50, -9],
    [-50, 9],
    [-20, 9],
    [20, 9],
    [52, 9],
    [-46, 24],
    [-24, 22],
    [-20, 44],
    [-48, 46],
    [-34, 34],
    [-12, -40],
    [-12, -20],
    [90, 22],
    [114, 24],
    [92, 46],
    [116, 48],
    [-82, -54],
    [-82, -16],
    [82, -14],
    [-86, 78],
    [84, 78],
  ];
  for (const [tx, tz] of treeCoords) b.addTree(tx, tz);

  return b.build();
}

function buildPackardDataset(): OsmResponse {
  const b = new OsmDatasetBuilder(42.3782, -83.0285);

  // Diagonal industrial arterial + orthogonal cross streets
  b.addRoad(
    [
      [-145, 8],
      [-55, 8],
      [0, 8],
      [55, 8],
      [145, 8],
    ],
    { highway: 'primary', name: 'East Grand Blvd', width: '13' },
  );
  b.addRoad(
    [
      [-140, -64],
      [0, -64],
      [140, -64],
    ],
    { highway: 'secondary', name: 'Harper Ave', width: '10' },
  );
  b.addRoad(
    [
      [-140, 74],
      [0, 74],
      [140, 74],
    ],
    { highway: 'residential', name: 'Theodore St', width: '7' },
  );
  b.addRoad(
    [
      [-56, -130],
      [-56, 8],
      [-56, 130],
    ],
    { highway: 'secondary', name: 'Mt Elliott St', width: '9.5' },
  );
  b.addRoad(
    [
      [48, -130],
      [48, 8],
      [48, 130],
    ],
    { highway: 'tertiary', name: 'Concord St', width: '8' },
  );
  b.addRoad(
    [
      [-56, -28],
      [48, -28],
    ],
    { highway: 'service', name: 'Assembly Alley' },
  );

  // Vacant industrial yard & scrub lot
  b.addLandusePoly(
    [
      [58, -54],
      [126, -54],
      [126, -2],
      [58, -2],
    ],
    { landuse: 'industrial' },
  );
  b.addLandusePoly(
    [
      [-126, 20],
      [-68, 20],
      [-68, 64],
      [-126, 64],
    ],
    { natural: 'scrub', landuse: 'grass' },
  );

  // Massive Multi-story Packard Plant Main Assembly Hall
  b.addBuildingRect(-4, -46, 74, 18, 0, {
    building: 'industrial',
    'building:levels': '4',
    name: 'Packard Assembly Plant No. 10',
  });
  b.addBuildingRect(-4, -12, 74, 16, 0, {
    building: 'industrial',
    'building:levels': '3',
    name: 'Foundry & Press Hall 4',
  });
  b.addBuildingRect(-92, -32, 38, 22, 0, {
    building: 'industrial',
    'building:levels': '2',
    name: 'Powerhouse & Boiler Wing',
  });
  b.addBuildingRect(92, -32, 42, 20, 0, {
    building: 'industrial',
    'building:levels': '2',
    name: 'Freight Loading Depot',
  });
  // Administration building (symmetrical brick/concrete commercial block)
  b.addBuildingRect(-4, 34, 46, 16, 0, {
    building: 'commercial',
    'building:levels': '4',
    name: 'Packard Administration Office',
  });
  b.addBuildingRect(-34, 54, 22, 12, 0, {
    building: 'commercial',
    'building:levels': '2',
    name: 'Pattern Shop Annex',
  });
  b.addBuildingRect(24, 54, 22, 12, 0, {
    building: 'industrial',
    'building:levels': '2',
    name: 'Tool & Die Works',
  });

  // Surrounding abandoned worker rowhouses & warehouses
  for (let i = 0; i < 4; i++) {
    const x = -112 + i * 24;
    b.addBuildingRect(x, 96, 11, 14, 0, {
      building: 'house',
      'building:levels': '2',
      name: `Theodore Rowhouse ${104 + i * 2}`,
    });
  }
  for (let i = 0; i < 3; i++) {
    const x = -32 + i * 28;
    b.addBuildingRect(x, 98, 13, 15, 0, {
      building: 'apartments',
      'building:levels': '3',
      name: `Concord Tenement ${i + 1}`,
    });
  }
  b.addBuildingRect(88, 40, 34, 26, 0, {
    building: 'warehouse',
    'building:levels': '2',
    name: 'Stamping Warehouse B',
  });
  b.addBuildingRect(-94, -92, 40, 22, 0, {
    building: 'industrial',
    'building:levels': '3',
    name: 'Harper Supply Mill',
  });
  b.addBuildingRect(0, -96, 48, 18, 0, {
    building: 'industrial',
    'building:levels': '2',
    name: 'North Forge Building',
  });
  b.addBuildingRect(90, -94, 34, 20, 0, {
    building: 'warehouse',
    'building:levels': '2',
    name: 'East Rail Shed',
  });

  const trees: Array<[number, number]> = [
    [-115, 32],
    [-98, 45],
    [-82, 34],
    [-110, 56],
    [-80, 54],
    [66, -12],
    [118, -46],
    [114, 20],
    [-46, 20],
    [38, 20],
    [-70, 82],
    [56, 82],
  ];
  for (const [tx, tz] of trees) b.addTree(tx, tz);

  return b.build();
}

function buildHashimaDataset(): OsmResponse {
  const b = new OsmDatasetBuilder(32.6278, 129.7385);

  // Tight coastal perimeter & stepped interior alleys
  b.addRoad(
    [
      [-115, 58],
      [-55, 52],
      [0, 50],
      [55, 52],
      [115, 58],
    ],
    { highway: 'secondary', name: 'South Seawall Promenade', width: '7.5' },
  );
  b.addRoad(
    [
      [-110, -56],
      [-45, -52],
      [45, -52],
      [110, -56],
    ],
    { highway: 'residential', name: 'North Cliffway', width: '6' },
  );
  b.addRoad(
    [
      [-112, -56],
      [-114, 0],
      [-115, 58],
    ],
    { highway: 'residential', name: 'West Quay Road', width: '6.5' },
  );
  b.addRoad(
    [
      [110, -56],
      [114, 0],
      [115, 58],
    ],
    { highway: 'residential', name: 'East Pier Road', width: '6.5' },
  );
  b.addRoad(
    [
      [-112, 0],
      [-40, 0],
      [0, 0],
      [40, 0],
      [114, 0],
    ],
    { highway: 'footway', name: 'Hell Staircase Corridor', width: '3.4' },
  );
  b.addRoad(
    [
      [0, -52],
      [0, 0],
      [0, 50],
    ],
    { highway: 'service', name: 'Central Spine Alley', width: '4.5' },
  );

  // Coastal sea basin edge on the south
  b.addLandusePoly(
    [
      [-180, 74],
      [180, 74],
      [180, 175],
      [-180, 175],
    ],
    { natural: 'water', landuse: 'water' },
  );
  b.addLandusePoly(
    [
      [-180, -175],
      [180, -175],
      [180, -78],
      [-180, -78],
    ],
    { natural: 'water', landuse: 'water' },
  );

  // Dense multi-story concrete apartment monoliths (Block 65, Block 30, School, Mine Head)
  b.addBuildingRect(-32, -26, 44, 16, 0, {
    building: 'apartments',
    'building:levels': '9',
    name: 'Block 65 — North Wing',
  });
  b.addBuildingRect(36, -26, 42, 16, 0, {
    building: 'apartments',
    'building:levels': '7',
    name: 'Block 30 — Concrete Tenement',
  });
  b.addBuildingRect(-34, 24, 40, 15, 0, {
    building: 'apartments',
    'building:levels': '6',
    name: 'Block 31 — Seawall Flats',
  });
  b.addBuildingRect(36, 24, 42, 15, 0, {
    building: 'civic',
    'building:levels': '6',
    name: 'Hashima Elementary & Junior High',
  });
  b.addBuildingRect(-82, -26, 24, 26, 0, {
    building: 'apartments',
    'building:levels': '5',
    name: 'Block 16 — West Barracks',
  });
  b.addBuildingRect(-82, 24, 26, 22, 0, {
    building: 'apartments',
    'building:levels': '5',
    name: 'Block 19 — South Barracks',
  });
  b.addBuildingRect(84, -26, 26, 24, 0, {
    building: 'industrial',
    'building:levels': '3',
    name: 'Coal Winding House & Shaft 2',
  });
  b.addBuildingRect(84, 24, 24, 22, 0, {
    building: 'commercial',
    'building:levels': '4',
    name: 'Co-op & Cinema Hall',
  });

  // Compact courtyard infill structures
  b.addBuildingRect(-14, -4, 12, 8, 0, {
    building: 'civic',
    'building:levels': '2',
    name: 'Shrine Gate House',
  });
  b.addBuildingRect(14, 4, 14, 9, 0, {
    building: 'industrial',
    'building:levels': '2',
    name: 'Desalination Pump Room',
  });

  const trees: Array<[number, number]> = [
    [-6, -42],
    [8, -42],
    [-58, 42],
    [62, 42],
    [-98, 4],
    [98, 4],
  ];
  for (const [tx, tz] of trees) b.addTree(tx, tz);

  return b.build();
}

export function getPresetOsmResponse(presetId: DistrictPresetMeta['id']): {
  meta: DistrictPresetMeta;
  osm: OsmResponse;
} {
  const meta = DISTRICT_PRESETS.find((p) => p.id === presetId) || DISTRICT_PRESETS[0];
  if (presetId === 'packard') {
    return { meta, osm: buildPackardDataset() };
  }
  if (presetId === 'hashima') {
    return { meta, osm: buildHashimaDataset() };
  }
  return { meta, osm: buildPripyatDataset() };
}
