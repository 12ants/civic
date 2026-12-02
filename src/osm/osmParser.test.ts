import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanPolygon, computeSignedAreaXZ, parseOsmDistrict, projectLatLon } from './osmParser';
import type { OsmResponse } from './types';

test('projectLatLon maps origin to (0,0) and North/East to (-Z, +X)', () => {
  const origin = projectLatLon(51.4, 30.05, 51.4, 30.05);
  assert.equal(origin.x, 0);
  assert.equal(origin.z, 0);

  const northEast = projectLatLon(51.401, 30.051, 51.4, 30.05);
  assert.ok(northEast.x > 0, 'East should be +X');
  assert.ok(northEast.z < 0, 'North should be -Z');
});

test('cleanPolygon normalizes winding so signedAreaXZ < 0 for outward (-dz, dx) normals', () => {
  const cw = [
    { x: 0, z: 0 },
    { x: 0, z: -10 },
    { x: 10, z: -10 },
    { x: 10, z: 0 },
  ];
  const normalized = cleanPolygon(cw);
  assert.equal(normalized.length, 4);
  assert.ok(computeSignedAreaXZ(normalized) < 0);
});

test('parseOsmDistrict extracts buildings, roads, landuse, and trees from Overpass JSON', () => {
  const sample: OsmResponse = {
    elements: [
      { type: 'node', id: 1, lat: 51.4, lon: 30.05 },
      { type: 'node', id: 2, lat: 51.4, lon: 30.0504 },
      { type: 'node', id: 3, lat: 51.4003, lon: 30.0504 },
      { type: 'node', id: 4, lat: 51.4003, lon: 30.05 },
      { type: 'node', id: 5, lat: 51.3998, lon: 30.0495 },
      { type: 'node', id: 6, lat: 51.3998, lon: 30.051 },
      { type: 'node', id: 7, lat: 51.4001, lon: 30.0508, tags: { natural: 'tree' } },
      {
        type: 'way',
        id: 101,
        nodes: [1, 2, 3, 4, 1],
        tags: { building: 'apartments', 'building:levels': '5', name: 'Block A' },
      },
      {
        type: 'way',
        id: 201,
        nodes: [5, 6],
        tags: { highway: 'primary', name: 'Lenin Ave' },
      },
    ],
  };

  const district = parseOsmDistrict(sample, { name: 'Test Sector' });
  assert.equal(district.buildings.length, 1);
  assert.equal(district.buildings[0].levels, 5);
  assert.equal(district.buildings[0].archetype, 'apartments');
  assert.equal(district.roads.length, 1);
  assert.equal(district.roads[0].roadClass, 'primary');
  assert.equal(district.roads[0].width, 12);
  assert.equal(district.trees.length, 1);
});
