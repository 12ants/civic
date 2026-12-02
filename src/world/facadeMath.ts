import type { BuildingArchetype } from '../osm/types';

export type WindowState = 'intact' | 'dark' | 'boarded' | 'broken';

export interface FacadeWindowSpec {
  uCenter: number; // horizontal offset from wall start (0 .. wallLength)
  yCenter: number; // vertical offset from ground base
  width: number;
  height: number;
  floorIndex: number;
  bayIndex: number;
  state: WindowState;
}

export interface FacadeDoorSpec {
  uCenter: number;
  yCenter: number;
  width: number;
  height: number;
  hasCanopy: boolean;
  hasSteps: boolean;
}

export interface FacadeLayout {
  wallLength: number;
  levels: number;
  floorHeight: number;
  bayCount: number;
  bayStep: number;
  cornerMargin: number; // Identical on left and right for strict symmetry
  windows: FacadeWindowSpec[];
  doors: FacadeDoorSpec[];
  pilasterPositionsU: number[];
}

export function deterministicHash(a: number, b: number, c: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 2246822519);
  h = Math.imul(h ^ b, 3266489917);
  h = Math.imul(h ^ c, 668265263);
  h = (h ^ (h >>> 15)) >>> 0;
  return h / 4294967295;
}

function pickWindowState(hashVal: number, decay: number): WindowState {
  // Higher decay increases boarded and broken/missing panes
  const boardedThreshold = 0.06 + decay * 0.24;
  const brokenThreshold = boardedThreshold + 0.04 + decay * 0.18;
  const darkThreshold = brokenThreshold + 0.42;
  if (hashVal < boardedThreshold) return 'boarded';
  if (hashVal < brokenThreshold) return 'broken';
  if (hashVal < darkThreshold) return 'dark';
  return 'intact';
}

/**
 * Generates a strictly symmetrical architectural facade layout of windows, doors,
 * and vertical pilasters for a building wall segment.
 */
export function computeSymmetricalFacade(params: {
  wallLength: number;
  levels: number;
  floorHeight: number;
  archetype: BuildingArchetype;
  isStreetFacing: boolean;
  buildingId: number;
  wallIndex: number;
  decay: number;
}): FacadeLayout {
  const {
    wallLength,
    levels,
    floorHeight,
    archetype,
    isStreetFacing,
    buildingId,
    wallIndex,
    decay,
  } = params;

  const targetBayWidth =
    archetype === 'industrial' ? 3.8 : archetype === 'civic' ? 3.4 : 2.85;
  const minCornerMargin = archetype === 'industrial' ? 0.95 : 0.85;

  const usableLength = wallLength - minCornerMargin * 2;
  if (usableLength < 1.8) {
    return {
      wallLength,
      levels,
      floorHeight,
      bayCount: 0,
      bayStep: 0,
      cornerMargin: wallLength * 0.5,
      windows: [],
      doors: [],
      pilasterPositionsU: [],
    };
  }

  const bayCount = Math.max(1, Math.floor(usableLength / targetBayWidth));
  const bayStep = usableLength / bayCount;
  // Exact centered start so leftMargin === rightMargin
  const firstBayU = minCornerMargin + bayStep * 0.5;
  const cornerMargin = firstBayU - bayStep * 0.5;

  const winWidth = Math.min(
    bayStep * 0.58,
    archetype === 'industrial' ? 2.1 : archetype === 'commercial' ? 1.75 : 1.38,
  );
  const winHeight = Math.min(
    floorHeight * 0.56,
    archetype === 'industrial' ? 2.15 : 1.65,
  );

  const windows: FacadeWindowSpec[] = [];
  const doors: FacadeDoorSpec[] = [];

  // Determine symmetrical door bay indices on ground floor
  const doorBays = new Set<number>();
  if (isStreetFacing && wallLength >= 5.0) {
    if (bayCount % 2 === 1) {
      // Single central symmetrical portal
      doorBays.add(Math.floor(bayCount / 2));
    } else if (bayCount >= 4 && wallLength >= 15) {
      // Twin symmetrical portals mirrored around center
      const leftIdx = bayCount / 2 - 1;
      const rightIdx = bayCount / 2;
      if (bayCount >= 6) {
        doorBays.add(1);
        doorBays.add(bayCount - 2);
      } else {
        doorBays.add(leftIdx);
        doorBays.add(rightIdx);
      }
    } else if (bayCount >= 2) {
      // Central double-wide or twin portal at center
      // Place single centered door at exact wall midpoint if 2 bays so symmetry holds
      doors.push({
        uCenter: wallLength * 0.5,
        yCenter: 1.25,
        width: archetype === 'industrial' ? 2.1 : 1.55,
        height: 2.35,
        hasCanopy: archetype !== 'residential',
        hasSteps: true,
      });
    }
  }

  for (let floor = 0; floor < levels; floor++) {
    const floorBaseY = floor * floorHeight;
    const isGround = floor === 0;
    const winY = isGround
      ? floorBaseY + floorHeight * 0.54
      : floorBaseY + floorHeight * 0.52;

    for (let bay = 0; bay < bayCount; bay++) {
      const uCenter = firstBayU + bay * bayStep;

      if (isGround && doorBays.has(bay)) {
        const doorHeight = Math.min(floorHeight * 0.78, archetype === 'industrial' ? 2.8 : 2.4);
        const doorWidth = Math.min(bayStep * 0.62, archetype === 'industrial' ? 2.2 : 1.6);
        doors.push({
          uCenter,
          yCenter: floorBaseY + doorHeight * 0.5 + 0.12,
          width: doorWidth,
          height: doorHeight,
          hasCanopy: archetype !== 'residential' || levels >= 3,
          hasSteps: true,
        });
        continue;
      }

      // Skip ground-floor windows right next to a centered between-bay door on narrow 2-bay walls
      if (
        isGround &&
        doors.length > 0 &&
        doorBays.size === 0 &&
        Math.abs(uCenter - wallLength * 0.5) < winWidth * 0.9
      ) {
        continue;
      }

      const h = deterministicHash(buildingId + wallIndex * 31, floor * 97 + bay, 17);
      windows.push({
        uCenter,
        yCenter: winY,
        width: winWidth,
        height: isGround && archetype === 'commercial' ? winHeight * 1.15 : winHeight,
        floorIndex: floor,
        bayIndex: bay,
        state: pickWindowState(h, decay),
      });
    }
  }

  // Symmetrical structural pilasters at edges and periodic bay intervals
  const pilasterPositionsU: number[] = [];
  if (bayCount >= 3 && wallLength >= 9) {
    pilasterPositionsU.push(0.28, wallLength - 0.28);
    if (bayCount >= 5) {
      // Add symmetric interior pilasters flanking center or every 2 bays from center
      const mid = wallLength * 0.5;
      const step = bayStep * 2;
      for (let offset = step; mid - offset > minCornerMargin + 0.6; offset += step) {
        pilasterPositionsU.push(mid - offset, mid + offset);
      }
    }
  }

  return {
    wallLength,
    levels,
    floorHeight,
    bayCount,
    bayStep,
    cornerMargin,
    windows,
    doors,
    pilasterPositionsU,
  };
}
