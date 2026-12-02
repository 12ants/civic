import test from 'node:test';
import assert from 'node:assert/strict';
import { groundHeightAt } from './terrainMath';

test('groundHeightAt is deterministic and continuous across small steps', () => {
  const h1 = groundHeightAt(12.5, -8.2, 12345, 2.4);
  const h2 = groundHeightAt(12.5, -8.2, 12345, 2.4);
  assert.equal(h1, h2);

  const hNear = groundHeightAt(12.6, -8.2, 12345, 2.4);
  assert.ok(Math.abs(h1 - hNear) < 0.25, 'Terrain height must vary smoothly');
});

test('groundHeightAt flattens smoothly near road centerlines', () => {
  const roads = [
    {
      id: 1,
      roadClass: 'primary' as const,
      points: [
        { x: -50, z: 0 },
        { x: 50, z: 0 },
      ],
      width: 12,
      sidewalkWidth: 2.5,
      hasCenterline: true,
      tags: { highway: 'primary' },
    },
  ];
  const hLeft = groundHeightAt(0, -6, 999, 4.0, roads);
  const hRight = groundHeightAt(0, 6, 999, 4.0, roads);
  assert.ok(Math.abs(hLeft - hRight) < 0.3, 'Road cross-slope should be gently graded');
});
