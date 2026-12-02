import test from 'node:test';
import assert from 'node:assert/strict';
import { DISTRICT_PRESETS, getPresetOsmResponse } from './sampleDistricts';
import { parseOsmDistrict } from './osmParser';
import { validateCoordinates } from './overpassClient';

test('all embedded OSM presets parse cleanly with buildings, roads, and trees', () => {
  for (const preset of DISTRICT_PRESETS) {
    const { meta, osm } = getPresetOsmResponse(preset.id);
    const parsed = parseOsmDistrict(osm, {
      name: meta.label,
      centerLat: meta.centerLat,
      centerLon: meta.centerLon,
      terrainRelief: meta.terrainRelief,
    });
    assert.ok(parsed.buildings.length >= 10, `${preset.id} should have >= 10 buildings`);
    assert.ok(parsed.roads.length >= 5, `${preset.id} should have >= 5 roads`);
    assert.ok(parsed.trees.length >= 5, `${preset.id} should have >= 5 trees`);
  }
});

test('validateCoordinates rejects empty or out-of-range coordinates', () => {
  assert.equal(validateCoordinates('', '30').valid, false);
  assert.equal(validateCoordinates('95', '30').valid, false);
  assert.equal(validateCoordinates('51.4', '200').valid, false);
  assert.equal(validateCoordinates('abc', '30').valid, false);
  const ok = validateCoordinates('51.4052', '30.0575');
  assert.equal(ok.valid, true);
  assert.equal(ok.lat, 51.4052);
  assert.equal(ok.lon, 30.0575);
});
