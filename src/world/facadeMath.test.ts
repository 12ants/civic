import test from 'node:test';
import assert from 'node:assert/strict';
import { computeSymmetricalFacade } from './facadeMath';

test('computeSymmetricalFacade aligns windows and doors symmetrically around wall midpoint', () => {
  const layout = computeSymmetricalFacade({
    wallLength: 18,
    levels: 4,
    floorHeight: 3.2,
    archetype: 'apartments',
    isStreetFacing: true,
    buildingId: 1001,
    wallIndex: 0,
    decay: 0.4,
  });

  assert.ok(layout.bayCount >= 4);
  assert.equal(layout.doors.length > 0, true);

  // Check mirror symmetry of window uCenters around wallLength / 2
  const mid = layout.wallLength * 0.5;
  const floor1Windows = layout.windows.filter((w) => w.floorIndex === 1);
  const sorted = [...floor1Windows].sort((a, b) => a.uCenter - b.uCenter);
  for (let i = 0; i < sorted.length; i++) {
    const leftDist = Math.abs(sorted[i].uCenter - 0);
    const rightDist = Math.abs(layout.wallLength - sorted[sorted.length - 1 - i].uCenter);
    assert.ok(Math.abs(leftDist - rightDist) < 1e-6, 'Outer window margins must match');
    const sum = sorted[i].uCenter + sorted[sorted.length - 1 - i].uCenter;
    assert.ok(Math.abs(sum - 2 * mid) < 1e-6, 'Window pair must mirror around wall center');
  }

  // Check doors mirror around center
  if (layout.doors.length === 1) {
    assert.ok(Math.abs(layout.doors[0].uCenter - mid) < 1e-6);
  } else if (layout.doors.length === 2) {
    assert.ok(Math.abs(layout.doors[0].uCenter + layout.doors[1].uCenter - 2 * mid) < 1e-6);
  }
});

test('computeSymmetricalFacade omits doors on non-street facades', () => {
  const layout = computeSymmetricalFacade({
    wallLength: 15,
    levels: 3,
    floorHeight: 3.2,
    archetype: 'commercial',
    isStreetFacing: false,
    buildingId: 42,
    wallIndex: 2,
    decay: 0.5,
  });

  assert.equal(layout.doors.length, 0);
  assert.ok(layout.windows.length > 0);
});
