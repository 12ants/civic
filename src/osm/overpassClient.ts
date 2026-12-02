import type { OsmResponse } from './types';

const OVERPASS_ENDPOINT = 'https://overpass-api.de/api/interpreter';

export function validateCoordinates(latRaw: string, lonRaw: string): {
  valid: boolean;
  lat?: number;
  lon?: number;
  error?: string;
} {
  const lat = Number(latRaw.trim());
  const lon = Number(lonRaw.trim());
  if (!Number.isFinite(lat) || latRaw.trim() === '') {
    return { valid: false, error: 'Enter a valid latitude (-85 to 85).' };
  }
  if (!Number.isFinite(lon) || lonRaw.trim() === '') {
    return { valid: false, error: 'Enter a valid longitude (-180 to 180).' };
  }
  if (lat < -85 || lat > 85) {
    return { valid: false, error: 'Latitude must be between -85 and 85.' };
  }
  if (lon < -180 || lon > 180) {
    return { valid: false, error: 'Longitude must be between -180 and 180.' };
  }
  return { valid: true, lat, lon };
}

export async function fetchOverpassDistrict(
  lat: number,
  lon: number,
  radiusMeters = 180,
): Promise<OsmResponse> {
  const clampedRadius = Math.max(80, Math.min(360, Math.round(radiusMeters)));
  const query = `
[out:json][timeout:18];
(
  way["building"](around:${clampedRadius},${lat},${lon});
  way["highway"](around:${clampedRadius},${lat},${lon});
  way["landuse"](around:${clampedRadius},${lat},${lon});
  way["natural"](around:${clampedRadius},${lat},${lon});
  node["natural"="tree"](around:${clampedRadius},${lat},${lon});
);
(._;>;);
out body;
`.trim();

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 16000);

  try {
    const res = await fetch(OVERPASS_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      },
      body: `data=${encodeURIComponent(query)}`,
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`Overpass API returned HTTP ${res.status}`);
    }
    const json = (await res.json()) as OsmResponse;
    if (!json || !Array.isArray(json.elements) || json.elements.length === 0) {
      throw new Error('No OpenStreetMap buildings or roads found at these coordinates.');
    }
    return json;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Overpass API request timed out. Try a smaller radius or retry.');
    }
    throw err instanceof Error ? err : new Error('Failed to fetch OpenStreetMap data.');
  } finally {
    window.clearTimeout(timer);
  }
}
