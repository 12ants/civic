import { useState, type FormEvent } from 'react';
import { ChevronDown, ChevronUp, Compass, X } from 'lucide-react';
import { DISTRICT_PRESETS, type DistrictPresetMeta } from '../osm/sampleDistricts';
import type { ParsedUrbanDistrict, SelectedBuildingInfo } from '../osm/types';
import { validateCoordinates } from '../osm/overpassClient';
import type { AtmosphereMode, CameraMode, CameraPreset } from './UrbanViewport';

interface UtilitarianHudProps {
  district: ParsedUrbanDistrict;
  activePresetId: DistrictPresetMeta['id'] | 'custom';
  facadeStats: { totalBays: number; totalDoors: number };
  decay: number;
  atmosphere: AtmosphereMode;
  cameraMode: CameraMode;
  cameraTelemetry: { x: number; y: number; z: number; headingDeg: number };
  selectedBuilding: SelectedBuildingInfo | null;
  osmLoading: boolean;
  osmError: string | null;
  hudCollapsed: boolean;
  onToggleCollapse: () => void;
  onSelectPreset: (id: DistrictPresetMeta['id']) => void;
  onFetchCustomOsm: (lat: number, lon: number) => void;
  onChangeDecay: (val: number) => void;
  onChangeAtmosphere: (mode: AtmosphereMode) => void;
  onChangeCameraMode: (mode: CameraMode) => void;
  onSelectCameraPreset: (preset: CameraPreset) => void;
  onClearSelection: () => void;
}

function formatCoord(val: number, posHem: string, negHem: string): string {
  const hem = val >= 0 ? posHem : negHem;
  return `${Math.abs(val).toFixed(4)}° ${hem}`;
}

export function UtilitarianHud({
  district,
  activePresetId,
  facadeStats,
  decay,
  atmosphere,
  cameraMode,
  cameraTelemetry,
  selectedBuilding,
  osmLoading,
  osmError,
  hudCollapsed,
  onToggleCollapse,
  onSelectPreset,
  onFetchCustomOsm,
  onChangeDecay,
  onChangeAtmosphere,
  onChangeCameraMode,
  onSelectCameraPreset,
  onClearSelection,
}: UtilitarianHudProps) {
  const [queryOpen, setQueryOpen] = useState(false);
  const [latInput, setLatInput] = useState(district.centerLat.toFixed(4));
  const [lonInput, setLonInput] = useState(district.centerLon.toFixed(4));
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleSubmitOsm = (e: FormEvent) => {
    e.preventDefault();
    const check = validateCoordinates(latInput, lonInput);
    if (!check.valid || check.lat === undefined || check.lon === undefined) {
      setValidationError(check.error || 'Invalid coordinates.');
      return;
    }
    setValidationError(null);
    onFetchCustomOsm(check.lat, check.lon);
  };

  const displayError = validationError || osmError;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4">
      {/* Top Row: Minimal Utilitarian Readout + Optional Selected Building Strip */}
      <div className="flex items-start justify-between gap-4">
        <div
          className="pointer-events-auto border border-[#d8dcd8]/20 bg-[#161819]/88 px-3.5 py-2.5"
          data-testid="hud-header"
        >
          <div className="flex items-baseline gap-3">
            <h1 className="text-sm font-semibold tracking-tight text-[#eaede9] whitespace-nowrap">
              Civic Survey
            </h1>
            <span className="text-xs text-[#9ca39f] whitespace-nowrap">
              {district.name}
            </span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono-tabular text-[11px] text-[#9ca39f]">
            <span>
              {formatCoord(district.centerLat, 'N', 'S')},{' '}
              {formatCoord(district.centerLon, 'E', 'W')}
            </span>
            <span aria-hidden="true">·</span>
            <span data-testid="hud-building-count">{district.buildings.length} Buildings</span>
            <span aria-hidden="true">·</span>
            <span data-testid="hud-road-count">{district.roads.length} Roads</span>
            <span aria-hidden="true">·</span>
            <span>{facadeStats.totalBays} Facade Bays</span>
          </div>
          <div className="mt-1 flex items-center gap-2 font-mono-tabular text-[11px] text-[#7f8682]">
            <Compass className="h-3 w-3 shrink-0 text-[#8c948f]" aria-hidden="true" />
            <span data-testid="hud-telemetry">
              X {cameraTelemetry.x >= 0 ? '+' : ''}
              {cameraTelemetry.x.toFixed(1)}m · Z {cameraTelemetry.z >= 0 ? '+' : ''}
              {cameraTelemetry.z.toFixed(1)}m · HDG{' '}
              {String(Math.round(cameraTelemetry.headingDeg)).padStart(3, '0')}°
            </span>
            {cameraMode === 'walk' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#c8ceb8]">WASD Move · Drag Look</span>
              </>
            )}
          </div>
        </div>

        {selectedBuilding && (
          <div
            className="pointer-events-auto border border-[#d8dcd8]/25 bg-[#161819]/92 px-3.5 py-2.5 max-w-sm"
            data-testid="selected-building-panel"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-[#eaede9]">
                  {selectedBuilding.name}
                </div>
                <div className="mt-0.5 font-mono-tabular text-[11px] text-[#9ca39f] capitalize">
                  {selectedBuilding.archetype} · {selectedBuilding.levels} Levels ·{' '}
                  {selectedBuilding.heightMeters} m · {selectedBuilding.footprintSqm} m²
                </div>
                <div className="mt-0.5 font-mono-tabular text-[11px] text-[#7f8682]">
                  {selectedBuilding.facadeCount} Facades · {selectedBuilding.totalBays} Bays ·{' '}
                  {selectedBuilding.totalDoors} Portals · OSM #{selectedBuilding.id}
                </div>
              </div>
              <button
                type="button"
                onClick={onClearSelection}
                aria-label="Clear building selection"
                className="p-1 text-[#9ca39f] hover:text-[#eaede9] focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#d8dcd8]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Collapsible Utilitarian Control Dock */}
      <div className="flex flex-col items-center">
        {/* Inline Custom Overpass API Query Panel (opens directly above dock when requested) */}
        {!hudCollapsed && queryOpen && (
          <form
            onSubmit={handleSubmitOsm}
            className="pointer-events-auto mb-1.5 flex flex-wrap items-center gap-2 border border-[#d8dcd8]/22 bg-[#161819]/94 px-3 py-2 text-xs"
            data-testid="osm-query-form"
          >
            <label className="flex items-center gap-1.5 font-mono-tabular text-[11px] text-[#a7ada8]">
              <span>Lat</span>
              <input
                type="text"
                value={latInput}
                onChange={(e) => setLatInput(e.target.value)}
                aria-label="Latitude"
                className="w-24 border border-[#d8dcd8]/20 bg-[#101213] px-2 py-1 text-xs text-[#eaede9] focus:border-[#d8dcd8]/55 focus:outline-none"
              />
            </label>
            <label className="flex items-center gap-1.5 font-mono-tabular text-[11px] text-[#a7ada8]">
              <span>Lon</span>
              <input
                type="text"
                value={lonInput}
                onChange={(e) => setLonInput(e.target.value)}
                aria-label="Longitude"
                className="w-24 border border-[#d8dcd8]/20 bg-[#101213] px-2 py-1 text-xs text-[#eaede9] focus:border-[#d8dcd8]/55 focus:outline-none"
              />
            </label>
            <button
              type="submit"
              disabled={osmLoading}
              className="border border-[#d8dcd8]/30 bg-[#25292b] px-3 py-1 text-xs font-medium text-[#eaede9] hover:bg-[#313638] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {osmLoading ? 'Fetching...' : 'Load Overpass OSM'}
            </button>
            {displayError && (
              <span className="text-[11px] text-[#d69c8a]" role="alert">
                {displayError}
              </span>
            )}
          </form>
        )}

        {/* Collapse / Expand Handle */}
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-expanded={!hudCollapsed}
          aria-label={hudCollapsed ? 'Show Controls' : 'Hide Controls'}
          className="pointer-events-auto flex items-center gap-1.5 border border-b-0 border-[#d8dcd8]/20 bg-[#161819]/90 px-3 py-1 text-[11px] text-[#a7ada8] hover:text-[#eaede9] focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#d8dcd8] whitespace-nowrap"
        >
          {hudCollapsed ? (
            <>
              <ChevronUp className="h-3 w-3" />
              <span>Show Controls</span>
            </>
          ) : (
            <>
              <ChevronDown className="h-3 w-3" />
              <span>Hide Controls</span>
            </>
          )}
        </button>

        {/* Main Control Bar */}
        {!hudCollapsed && (
          <div
            className="pointer-events-auto flex flex-wrap items-center justify-center gap-x-2.5 gap-y-2 border border-[#d8dcd8]/20 bg-[#161819]/92 px-3 py-1.5 max-w-[min(1080px,96vw)]"
            data-testid="hud-dock"
          >
            {/* Sector Presets + Custom Query */}
            <div className="flex items-center gap-1" role="group" aria-label="District sector">
              <span className="mr-1 text-[11px] text-[#7f8682] whitespace-nowrap">Sector</span>
              {DISTRICT_PRESETS.map((preset) => {
                const active = activePresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSelectPreset(preset.id)}
                    className={`px-2 py-1 text-xs transition-colors whitespace-nowrap shrink-0 border ${
                      active
                        ? 'border-[#d8dcd8]/50 bg-[#2c3133] text-[#f0f2ef]'
                        : 'border-transparent bg-transparent text-[#9ca39f] hover:text-[#eaede9] hover:bg-[#202325]'
                    }`}
                  >
                    {preset.shortLabel}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setQueryOpen((v) => !v)}
                aria-expanded={queryOpen}
                className={`px-2 py-1 text-xs transition-colors whitespace-nowrap shrink-0 border ${
                  queryOpen || activePresetId === 'custom'
                    ? 'border-[#d8dcd8]/45 bg-[#272b2d] text-[#f0f2ef]'
                    : 'border-transparent text-[#9ca39f] hover:text-[#eaede9] hover:bg-[#202325]'
                }`}
              >
                Custom OSM
              </button>
            </div>

            <div className="h-4 w-px bg-[#d8dcd8]/15 hidden sm:block" aria-hidden="true" />

            {/* Camera Mode & Presets */}
            <div className="flex items-center gap-1" role="group" aria-label="Navigation mode">
              <button
                type="button"
                onClick={() => onChangeCameraMode('orbit')}
                className={`px-2 py-1 text-xs transition-colors whitespace-nowrap shrink-0 border ${
                  cameraMode === 'orbit'
                    ? 'border-[#d8dcd8]/50 bg-[#2c3133] text-[#f0f2ef]'
                    : 'border-transparent text-[#9ca39f] hover:text-[#eaede9] hover:bg-[#202325]'
                }`}
              >
                Orbit
              </button>
              <button
                type="button"
                onClick={() => onChangeCameraMode('walk')}
                className={`px-2 py-1 text-xs transition-colors whitespace-nowrap shrink-0 border ${
                  cameraMode === 'walk'
                    ? 'border-[#d8dcd8]/50 bg-[#2c3133] text-[#f0f2ef]'
                    : 'border-transparent text-[#9ca39f] hover:text-[#eaede9] hover:bg-[#202325]'
                }`}
              >
                Walk
              </button>
              <span className="mx-0.5 text-[#d8dcd8]/20" aria-hidden="true">
                |
              </span>
              {(
                [
                  ['vista', 'Vista'],
                  ['street', 'Street'],
                  ['aerial', 'Aerial'],
                ] as Array<[CameraPreset, string]>
              ).map(([preset, label]) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onSelectCameraPreset(preset)}
                  className="px-2 py-1 text-xs text-[#9ca39f] hover:text-[#eaede9] hover:bg-[#202325] whitespace-nowrap shrink-0"
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="h-4 w-px bg-[#d8dcd8]/15 hidden sm:block" aria-hidden="true" />

            {/* Atmosphere Presets */}
            <div className="flex items-center gap-1" role="group" aria-label="Atmosphere lighting">
              {(
                [
                  ['mist', 'Mist'],
                  ['overcast', 'Haze'],
                  ['dusk', 'Dusk'],
                ] as Array<[AtmosphereMode, string]>
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onChangeAtmosphere(mode)}
                  className={`px-2 py-1 text-xs transition-colors whitespace-nowrap shrink-0 border ${
                    atmosphere === mode
                      ? 'border-[#d8dcd8]/50 bg-[#2c3133] text-[#f0f2ef]'
                      : 'border-transparent text-[#9ca39f] hover:text-[#eaede9] hover:bg-[#202325]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="h-4 w-px bg-[#d8dcd8]/15 hidden sm:block" aria-hidden="true" />

            {/* Decay / Abandonment Intensity Slider */}
            <label className="flex items-center gap-2 text-xs text-[#9ca39f] whitespace-nowrap shrink-0">
              <span>Decay</span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={Math.round(decay * 100)}
                onChange={(e) => onChangeDecay(Number(e.target.value) / 100)}
                aria-label="Abandonment decay level"
                className="util-slider w-20"
              />
              <span className="w-8 font-mono-tabular text-[11px] text-[#eaede9]">
                {Math.round(decay * 100)}%
              </span>
            </label>
          </div>
        )}
      </div>
    </div>
  );
}
