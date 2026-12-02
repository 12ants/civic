import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { parseOsmDistrict } from './osm/osmParser';
import { fetchOverpassDistrict } from './osm/overpassClient';
import { getPresetOsmResponse, type DistrictPresetMeta } from './osm/sampleDistricts';
import type { ParsedUrbanDistrict, SelectedBuildingInfo } from './osm/types';
import {
  UrbanViewport,
  type AtmosphereMode,
  type CameraMode,
  type CameraPreset,
  type UrbanViewportHandle,
} from './components/UrbanViewport';
import { UtilitarianHud } from './components/UtilitarianHud';

export default function App() {
  const viewportRef = useRef<UrbanViewportHandle | null>(null);

  const [activePresetId, setActivePresetId] = useState<DistrictPresetMeta['id'] | 'custom'>('pripyat');
  const [customDistrict, setCustomDistrict] = useState<ParsedUrbanDistrict | null>(null);

  const [decay, setDecay] = useState<number>(0.45);
  const [atmosphere, setAtmosphere] = useState<AtmosphereMode>('mist');
  const [cameraMode, setCameraMode] = useState<CameraMode>('orbit');
  const [hudCollapsed, setHudCollapsed] = useState<boolean>(false);

  const [facadeStats, setFacadeStats] = useState({ totalBays: 0, totalDoors: 0 });
  const [selectedBuilding, setSelectedBuilding] = useState<SelectedBuildingInfo | null>(null);
  const [cameraTelemetry, setCameraTelemetry] = useState({
    x: 0,
    y: 16,
    z: 24,
    headingDeg: 0,
  });

  const [osmLoading, setOsmLoading] = useState(false);
  const [osmError, setOsmError] = useState<string | null>(null);

  const presetDistrict = useMemo(() => {
    const id = activePresetId === 'custom' ? 'pripyat' : activePresetId;
    const { meta, osm } = getPresetOsmResponse(id);
    return parseOsmDistrict(osm, {
      name: meta.label,
      centerLat: meta.centerLat,
      centerLon: meta.centerLon,
      terrainRelief: meta.terrainRelief,
    });
  }, [activePresetId]);

  const district = activePresetId === 'custom' && customDistrict ? customDistrict : presetDistrict;

  const handleSelectPreset = useCallback((id: DistrictPresetMeta['id']) => {
    setOsmError(null);
    setSelectedBuilding(null);
    setActivePresetId(id);
  }, []);

  const handleFetchCustomOsm = useCallback(async (lat: number, lon: number) => {
    setOsmLoading(true);
    setOsmError(null);
    try {
      const osm = await fetchOverpassDistrict(lat, lon, 180);
      const parsed = parseOsmDistrict(osm, {
        name: `OSM Survey (${lat.toFixed(3)}, ${lon.toFixed(3)})`,
        centerLat: lat,
        centerLon: lon,
        terrainRelief: 1.8,
      });
      if (parsed.buildings.length === 0 && parsed.roads.length === 0) {
        setOsmError('Area returned no mapped buildings or roads.');
        return;
      }
      setSelectedBuilding(null);
      setCustomDistrict(parsed);
      setActivePresetId('custom');
    } catch (err) {
      setOsmError(err instanceof Error ? err.message : 'Unable to query Overpass API.');
    } finally {
      setOsmLoading(false);
    }
  }, []);

  const handleSelectCameraPreset = useCallback((preset: CameraPreset) => {
    viewportRef.current?.setCameraPreset(preset);
  }, []);

  const handleClearSelection = useCallback(() => {
    viewportRef.current?.clearSelection();
  }, []);

  // Keyboard shortcut 'H' to toggle HUD collapse (Zen Survey mode)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        document.activeElement instanceof HTMLInputElement ||
        document.activeElement instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.code === 'KeyH') {
        setHudCollapsed((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <main
      className="relative h-screen w-screen overflow-hidden bg-[#161819]"
      data-state="ready"
      data-sector={district.name}
      data-camera-mode={cameraMode}
    >
      <UrbanViewport
        ref={viewportRef}
        district={district}
        decay={decay}
        atmosphere={atmosphere}
        cameraMode={cameraMode}
        onStatsReady={setFacadeStats}
        onSelectBuilding={setSelectedBuilding}
        onCameraTelemetry={setCameraTelemetry}
      />

      <UtilitarianHud
        district={district}
        activePresetId={activePresetId}
        facadeStats={facadeStats}
        decay={decay}
        atmosphere={atmosphere}
        cameraMode={cameraMode}
        cameraTelemetry={cameraTelemetry}
        selectedBuilding={selectedBuilding}
        osmLoading={osmLoading}
        osmError={osmError}
        hudCollapsed={hudCollapsed}
        onToggleCollapse={() => setHudCollapsed((v) => !v)}
        onSelectPreset={handleSelectPreset}
        onFetchCustomOsm={handleFetchCustomOsm}
        onChangeDecay={setDecay}
        onChangeAtmosphere={setAtmosphere}
        onChangeCameraMode={setCameraMode}
        onSelectCameraPreset={handleSelectCameraPreset}
        onClearSelection={handleClearSelection}
      />
    </main>
  );
}
