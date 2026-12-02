import { useEffect, useImperativeHandle, useRef, forwardRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { ParsedUrbanDistrict, SelectedBuildingInfo } from '../osm/types';
import { createProceduralTextureSet } from '../world/textures';
import { buildTerrainGroup } from '../world/terrainGenerator';
import { buildRoadGroup } from '../world/roadGenerator';
import { buildBuildingsGroup } from '../world/buildingGenerator';
import { buildPropsGroup } from '../world/propsGenerator';
import { groundHeightAt } from '../world/terrainMath';

export type AtmosphereMode = 'mist' | 'overcast' | 'dusk';
export type CameraMode = 'orbit' | 'walk';
export type CameraPreset = 'vista' | 'street' | 'aerial';

export interface UrbanViewportHandle {
  setCameraPreset: (preset: CameraPreset) => void;
  clearSelection: () => void;
}

interface UrbanViewportProps {
  district: ParsedUrbanDistrict;
  decay: number;
  atmosphere: AtmosphereMode;
  cameraMode: CameraMode;
  onStatsReady: (stats: { totalBays: number; totalDoors: number }) => void;
  onSelectBuilding: (info: SelectedBuildingInfo | null) => void;
  onCameraTelemetry: (coords: { x: number; y: number; z: number; headingDeg: number }) => void;
}

const ATMOSPHERE_PRESETS: Record<
  AtmosphereMode,
  {
    bgHex: number;
    fogDensity: number;
    sunColor: number;
    sunIntensity: number;
    sunPos: [number, number, number];
    hemiSky: number;
    hemiGround: number;
    hemiIntensity: number;
    exposure: number;
  }
> = {
  mist: {
    bgHex: 0x828b8f,
    fogDensity: 0.0052,
    sunColor: 0xe3dfd3,
    sunIntensity: 1.9,
    sunPos: [68, 72, 46],
    hemiSky: 0x9fb0b8,
    hemiGround: 0x383d37,
    hemiIntensity: 0.95,
    exposure: 1.08,
  },
  overcast: {
    bgHex: 0x9aa09c,
    fogDensity: 0.0036,
    sunColor: 0xf2e5ce,
    sunIntensity: 2.35,
    sunPos: [82, 56, 52],
    hemiSky: 0xb6c0c4,
    hemiGround: 0x42453e,
    hemiIntensity: 0.9,
    exposure: 1.12,
  },
  dusk: {
    bgHex: 0x4f5a63,
    fogDensity: 0.0064,
    sunColor: 0xd9bca0,
    sunIntensity: 1.4,
    sunPos: [-78, 34, 62],
    hemiSky: 0x768696,
    hemiGround: 0x26292b,
    hemiIntensity: 0.85,
    exposure: 1.02,
  },
};

// Pre-allocated math helpers outside render loop (zero GC)
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _pointer = new THREE.Vector2();

export const UrbanViewport = forwardRef<UrbanViewportHandle, UrbanViewportProps>(
  function UrbanViewport(
    {
      district,
      decay,
      atmosphere,
      cameraMode,
      onStatsReady,
      onSelectBuilding,
      onCameraTelemetry,
    },
    ref,
  ) {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const [contextLost, setContextLost] = useState(false);

    // Keep latest callbacks/props in refs so WebGLRenderer never resets
    const callbacksRef = useRef({
      onStatsReady,
      onSelectBuilding,
      onCameraTelemetry,
    });
    callbacksRef.current = { onStatsReady, onSelectBuilding, onCameraTelemetry };

    const cameraModeRef = useRef<CameraMode>(cameraMode);
    cameraModeRef.current = cameraMode;

    const districtRef = useRef<ParsedUrbanDistrict>(district);
    districtRef.current = district;

    const engineRef = useRef<{
      applyPreset: (preset: CameraPreset) => void;
      rebuildDistrict: (d: ParsedUrbanDistrict, decayVal: number, resetCam: boolean) => void;
      applyAtmosphere: (mode: AtmosphereMode) => void;
      applyCameraMode: (mode: CameraMode) => void;
      clearHighlight: () => void;
    } | null>(null);

    const prevDistrictNameRef = useRef<string>(district.name);

    useImperativeHandle(ref, () => ({
      setCameraPreset: (preset: CameraPreset) => {
        engineRef.current?.applyPreset(preset);
      },
      clearSelection: () => {
        engineRef.current?.clearHighlight();
        callbacksRef.current.onSelectBuilding(null);
      },
    }));

    // Initialize WebGLRenderer & Scene ONCE
    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const isSoftwareGl = (() => {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      })();

      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true,
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

      const canvas = renderer.domElement;
      canvas.style.display = 'block';
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      container.appendChild(canvas);

      const handleContextLost = (e: Event) => {
        e.preventDefault();
        setContextLost(true);
      };
      const handleContextRestored = () => {
        setContextLost(false);
      };
      canvas.addEventListener('webglcontextlost', handleContextLost);
      canvas.addEventListener('webglcontextrestored', handleContextRestored);

      const scene = new THREE.Scene();
      const atm = ATMOSPHERE_PRESETS[atmosphere];
      scene.background = new THREE.Color(atm.bgHex);
      scene.fog = new THREE.FogExp2(atm.bgHex, atm.fogDensity);

      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = envRT.texture;
      pmremGenerator.dispose();

      const camera = new THREE.PerspectiveCamera(
        52,
        (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
        0.3,
        650,
      );

      // 3-point warm/cool lighting rig
      const sunLight = new THREE.DirectionalLight(atm.sunColor, atm.sunIntensity);
      sunLight.position.set(...atm.sunPos);
      sunLight.castShadow = !isSoftwareGl;
      sunLight.shadow.mapSize.set(1024, 1024);
      sunLight.shadow.camera.near = 10;
      sunLight.shadow.camera.far = 260;
      const dShadow = 115;
      sunLight.shadow.camera.left = -dShadow;
      sunLight.shadow.camera.right = dShadow;
      sunLight.shadow.camera.top = dShadow;
      sunLight.shadow.camera.bottom = -dShadow;
      sunLight.shadow.bias = -0.0005;
      sunLight.shadow.normalBias = 0.02;
      scene.add(sunLight);

      const hemiLight = new THREE.HemisphereLight(
        atm.hemiSky,
        atm.hemiGround,
        atm.hemiIntensity,
      );
      scene.add(hemiLight);

      const rimLight = new THREE.DirectionalLight(0x8fa3b0, 0.45);
      rimLight.position.set(-70, 35, -75);
      scene.add(rimLight);

      const controls = new OrbitControls(camera, canvas);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.07;
      controls.maxPolarAngle = Math.PI * 0.485;
      controls.minDistance = 8;
      controls.maxDistance = 230;

      const textures = createProceduralTextureSet(renderer.capabilities.getMaxAnisotropy());
      const worldRoot = new THREE.Group();
      scene.add(worldRoot);

      let activeDisposables: { geometries: THREE.BufferGeometry[]; materials: THREE.Material[] } = {
        geometries: [],
        materials: [],
      };
      let interactables: THREE.Mesh[] = [];
      let highlightLine: THREE.LineSegments | null = null;
      const highlightMat = new THREE.LineBasicMaterial({
        color: 0xe6c88a,
        transparent: true,
        opacity: 0.9,
      });

      const clearHighlight = () => {
        if (highlightLine) {
          scene.remove(highlightLine);
          highlightLine.geometry.dispose();
          highlightLine = null;
        }
      };

      // Camera transition & walk state
      let transitioning = false;
      const targetCamPos = new THREE.Vector3();
      const targetLookAt = new THREE.Vector3();

      // Walk mode state
      const keysDown = new Set<string>();
      let walkYaw = 0;
      let walkPitch = -0.04;
      let isDraggingWalk = false;
      let dragMoved = false;
      let lastPointerX = 0;
      let lastPointerY = 0;

      const raycaster = new THREE.Raycaster();

      // Loop & Render-on-Demand Pacing
      let frameId = 0;
      let renderBusy = false;
      let renderDirty = false;
      let disposed = false;
      let lastClockTime = performance.now();
      let lastTelemetryPush = 0;

      const pushTelemetry = (now: number, force = false) => {
        if (!force && now - lastTelemetryPush < 125) return;
        lastTelemetryPush = now;
        camera.getWorldDirection(_forward);
        const headingRad = Math.atan2(_forward.x, -_forward.z);
        const headingDeg = ((headingRad * 180) / Math.PI + 360) % 360;
        callbacksRef.current.onCameraTelemetry({
          x: camera.position.x,
          y: camera.position.y,
          z: camera.position.z,
          headingDeg,
        });
      };

      function afterDraw(cb: () => void) {
        if (disposed) return;
        const gl = renderer.getContext() as WebGL2RenderingContext;
        const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
        if (!sync) {
          frameId = window.setTimeout(cb, 80);
          return;
        }
        gl.flush();
        const poll = () => {
          if (disposed) {
            gl.deleteSync(sync);
            return;
          }
          const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      }

      function computePresetVectors(preset: CameraPreset, d: ParsedUrbanDistrict) {
        const sp = d.spawnPoint;
        const dirX = sp.lookAtX - sp.x;
        const dirZ = sp.lookAtZ - sp.z;
        const len = Math.hypot(dirX, dirZ) || 1;
        const nx = dirX / len;
        const nz = dirZ / len;
        const groundY = groundHeightAt(sp.x, sp.z, d.seed, d.terrainRelief, d.roads);

        if (preset === 'street') {
          targetCamPos.set(sp.x, groundY + 1.85, sp.z);
          targetLookAt.set(sp.x + nx * 24, groundY + 4.8, sp.z + nz * 24);
        } else if (preset === 'aerial') {
          targetCamPos.set(sp.x - nx * 42 + nz * 48, groundY + 86, sp.z - nz * 42 - nx * 48);
          targetLookAt.set(0, groundY + 4, 0);
        } else {
          // Vista: elevated survey down the open road corridor avoiding foreground walls
          targetCamPos.set(sp.x - nx * 28 + nz * 4, groundY + 16.5, sp.z - nz * 28 - nx * 4);
          targetLookAt.set(sp.x + nx * 24, groundY + 6.0, sp.z + nz * 24);
        }
      }

      function requestRender() {
        if (disposed) return;
        if (renderBusy) {
          renderDirty = true;
          return;
        }
        renderBusy = true;
        frameId = requestAnimationFrame((now) => {
          if (disposed) return;
          renderDirty = false;
          const dt = Math.min(0.05, Math.max(0.001, (now - lastClockTime) / 1000));
          lastClockTime = now;

          let needsAnotherFrame = false;

          if (cameraModeRef.current === 'walk') {
            const d = districtRef.current;
            const moveSpeed = (keysDown.has('ShiftLeft') || keysDown.has('ShiftRight') ? 16 : 9) * dt;
            let fwdInput = 0;
            let strafeInput = 0;
            if (keysDown.has('KeyW') || keysDown.has('ArrowUp')) fwdInput += 1;
            if (keysDown.has('KeyS') || keysDown.has('ArrowDown')) fwdInput -= 1;
            if (keysDown.has('KeyD') || keysDown.has('ArrowRight')) strafeInput += 1;
            if (keysDown.has('KeyA') || keysDown.has('ArrowLeft')) strafeInput -= 1;

            if (fwdInput !== 0 || strafeInput !== 0) {
              _forward.set(-Math.sin(walkYaw), 0, -Math.cos(walkYaw)).normalize();
              _right.crossVectors(_forward, _up).normalize();
              _vecA
                .set(0, 0, 0)
                .addScaledVector(_forward, fwdInput)
                .addScaledVector(_right, strafeInput)
                .normalize()
                .multiplyScalar(moveSpeed);

              camera.position.x = THREE.MathUtils.clamp(camera.position.x + _vecA.x, -165, 165);
              camera.position.z = THREE.MathUtils.clamp(camera.position.z + _vecA.z, -165, 165);
              needsAnotherFrame = true;
            }

            const targetEyeY =
              groundHeightAt(
                camera.position.x,
                camera.position.z,
                d.seed,
                d.terrainRelief,
                d.roads,
              ) + 1.75;
            const dampAlpha = 1 - Math.exp(-10 * dt);
            camera.position.y = THREE.MathUtils.lerp(camera.position.y, targetEyeY, dampAlpha);

            _vecB.set(
              camera.position.x - Math.sin(walkYaw) * Math.cos(walkPitch),
              camera.position.y + Math.sin(walkPitch),
              camera.position.z - Math.cos(walkYaw) * Math.cos(walkPitch),
            );
            camera.lookAt(_vecB);
          } else {
            if (transitioning) {
              if (isSoftwareGl) {
                camera.position.copy(targetCamPos);
                controls.target.copy(targetLookAt);
                transitioning = false;
              } else {
                const alpha = 1 - Math.exp(-7 * dt);
                camera.position.lerp(targetCamPos, alpha);
                controls.target.lerp(targetLookAt, alpha);
                if (
                  camera.position.distanceToSquared(targetCamPos) < 0.04 &&
                  controls.target.distanceToSquared(targetLookAt) < 0.04
                ) {
                  camera.position.copy(targetCamPos);
                  controls.target.copy(targetLookAt);
                  transitioning = false;
                } else {
                  needsAnotherFrame = true;
                }
              }
            }
            const changed = controls.update();
            if (changed && controls.enableDamping) {
              needsAnotherFrame = true;
            }
          }

          renderer.render(scene, camera);
          if (container) container.dataset.rendered = 'true';
          pushTelemetry(now, !needsAnotherFrame);

          const done = () => {
            renderBusy = false;
            if (disposed) return;
            if (renderDirty || needsAnotherFrame) {
              requestRender();
            }
          };

          if (isSoftwareGl) {
            afterDraw(done);
          } else {
            done();
          }
        });
      }

      const handleControlsChange = () => {
        if (cameraModeRef.current === 'orbit') {
          requestRender();
        }
      };
      const handleControlsStart = () => {
        transitioning = false;
      };
      controls.addEventListener('change', handleControlsChange);
      controls.addEventListener('start', handleControlsStart);

      const rebuildDistrict = (
        d: ParsedUrbanDistrict,
        decayVal: number,
        resetCam: boolean,
      ) => {
        clearHighlight();
        while (worldRoot.children.length > 0) {
          worldRoot.remove(worldRoot.children[0]);
        }
        activeDisposables.geometries.forEach((g) => g.dispose());
        activeDisposables.materials.forEach((m) => m.dispose());
        activeDisposables = { geometries: [], materials: [] };

        const terrainGroup = buildTerrainGroup(d, textures, activeDisposables);
        const roadGroup = buildRoadGroup(d, textures, activeDisposables);
        const bldResult = buildBuildingsGroup(d, textures, decayVal, activeDisposables);
        const propsGroup = buildPropsGroup(d, textures, decayVal, activeDisposables);

        worldRoot.add(terrainGroup, roadGroup, bldResult.group, propsGroup);
        interactables = bldResult.interactables;

        if (resetCam) {
          computePresetVectors('vista', d);
          camera.position.copy(targetCamPos);
          controls.target.copy(targetLookAt);
          controls.update();
          transitioning = false;

          camera.getWorldDirection(_forward);
          walkYaw = Math.atan2(-_forward.x, -_forward.z);
          walkPitch = -0.05;
        }

        if (!isSoftwareGl) {
          renderer.compile(scene, camera);
        }

        callbacksRef.current.onStatsReady({
          totalBays: bldResult.totalBays,
          totalDoors: bldResult.totalDoors,
        });

        requestRender();
      };

      const applyPreset = (preset: CameraPreset) => {
        const d = districtRef.current;
        computePresetVectors(preset, d);
        if (cameraModeRef.current === 'walk') {
          camera.position.copy(targetCamPos);
          _vecA.copy(targetLookAt).sub(targetCamPos).normalize();
          walkYaw = Math.atan2(-_vecA.x, -_vecA.z);
          walkPitch = Math.asin(THREE.MathUtils.clamp(_vecA.y, -0.8, 0.8));
          requestRender();
        } else {
          transitioning = true;
          requestRender();
        }
      };

      const applyAtmosphere = (mode: AtmosphereMode) => {
        const cfg = ATMOSPHERE_PRESETS[mode];
        (scene.background as THREE.Color).setHex(cfg.bgHex);
        if (scene.fog instanceof THREE.FogExp2) {
          scene.fog.color.setHex(cfg.bgHex);
          scene.fog.density = cfg.fogDensity;
        }
        sunLight.color.setHex(cfg.sunColor);
        sunLight.intensity = cfg.sunIntensity;
        sunLight.position.set(...cfg.sunPos);
        hemiLight.color.setHex(cfg.hemiSky);
        hemiLight.groundColor.setHex(cfg.hemiGround);
        hemiLight.intensity = cfg.hemiIntensity;
        renderer.toneMappingExposure = cfg.exposure;
        requestRender();
      };

      const applyCameraMode = (mode: CameraMode) => {
        if (mode === 'walk') {
          controls.enabled = false;
          transitioning = false;
          const d = districtRef.current;
          const sp = d.spawnPoint;
          const gy = groundHeightAt(sp.x, sp.z, d.seed, d.terrainRelief, d.roads);
          camera.position.set(sp.x, gy + 1.75, sp.z);
          const dx = sp.lookAtX - sp.x;
          const dz = sp.lookAtZ - sp.z;
          walkYaw = Math.atan2(-dx, -dz);
          walkPitch = 0.04;
          requestRender();
        } else {
          controls.enabled = true;
          camera.getWorldDirection(_forward);
          controls.target.copy(camera.position).addScaledVector(_forward, 18);
          controls.update();
          requestRender();
        }
      };

      engineRef.current = {
        applyPreset,
        rebuildDistrict,
        applyAtmosphere,
        applyCameraMode,
        clearHighlight,
      };

      // Input handlers for Walk mode & Building Selection
      const onPointerDown = (e: PointerEvent) => {
        lastPointerX = e.clientX;
        lastPointerY = e.clientY;
        dragMoved = false;
        if (cameraModeRef.current === 'walk') {
          isDraggingWalk = true;
        }
      };

      const onPointerMove = (e: PointerEvent) => {
        if (Math.hypot(e.clientX - lastPointerX, e.clientY - lastPointerY) > 4) {
          dragMoved = true;
        }
        if (cameraModeRef.current === 'walk' && isDraggingWalk) {
          const dx = e.clientX - lastPointerX;
          const dy = e.clientY - lastPointerY;
          lastPointerX = e.clientX;
          lastPointerY = e.clientY;
          walkYaw -= dx * 0.0042;
          walkPitch = THREE.MathUtils.clamp(walkPitch - dy * 0.0036, -0.75, 0.75);
          requestRender();
        }
      };

      const onPointerUp = (e: PointerEvent) => {
        isDraggingWalk = false;
        if (!dragMoved) {
          const rect = canvas.getBoundingClientRect();
          _pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          _pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
          raycaster.setFromCamera(_pointer, camera);
          const hits = raycaster.intersectObjects(interactables, false);
          clearHighlight();
          if (hits.length > 0) {
            const mesh = hits[0].object as THREE.Mesh;
            const info = mesh.userData.buildingInfo as SelectedBuildingInfo | undefined;
            if (info) {
              const edges = new THREE.EdgesGeometry(mesh.geometry, 25);
              highlightLine = new THREE.LineSegments(edges, highlightMat);
              scene.add(highlightLine);
              callbacksRef.current.onSelectBuilding(info);
              requestRender();
              return;
            }
          }
          callbacksRef.current.onSelectBuilding(null);
          requestRender();
        }
      };

      const onKeyDown = (e: KeyboardEvent) => {
        if (
          document.activeElement instanceof HTMLInputElement ||
          document.activeElement instanceof HTMLTextAreaElement
        ) {
          return;
        }
        if (
          e.code === 'KeyW' ||
          e.code === 'KeyA' ||
          e.code === 'KeyS' ||
          e.code === 'KeyD' ||
          e.code === 'ArrowUp' ||
          e.code === 'ArrowDown' ||
          e.code === 'ArrowLeft' ||
          e.code === 'ArrowRight' ||
          e.code === 'ShiftLeft' ||
          e.code === 'ShiftRight'
        ) {
          keysDown.add(e.code);
          if (cameraModeRef.current === 'walk') {
            requestRender();
          }
        }
      };

      const onKeyUp = (e: KeyboardEvent) => {
        keysDown.delete(e.code);
      };

      const onResize = () => {
        const w = container.clientWidth || window.innerWidth;
        const h = container.clientHeight || window.innerHeight;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        requestRender();
      };

      canvas.addEventListener('pointerdown', onPointerDown);
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      window.addEventListener('resize', onResize);

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        canvas.removeEventListener('pointerdown', onPointerDown);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('resize', onResize);
        canvas.removeEventListener('webglcontextlost', handleContextLost);
        canvas.removeEventListener('webglcontextrestored', handleContextRestored);
        controls.removeEventListener('change', handleControlsChange);
        controls.removeEventListener('start', handleControlsStart);
        controls.dispose();
        clearHighlight();
        highlightMat.dispose();
        activeDisposables.geometries.forEach((g) => g.dispose());
        activeDisposables.materials.forEach((m) => m.dispose());
        textures.dispose();
        envRT.dispose();
        renderer.dispose();
        if (canvas.parentElement === container) {
          container.removeChild(canvas);
        }
      };
    }, []);

    const firstBuildDoneRef = useRef<boolean>(false);

    // Rebuild world geometry when district or decay changes
    useEffect(() => {
      const districtChanged =
        !firstBuildDoneRef.current || prevDistrictNameRef.current !== district.name;
      firstBuildDoneRef.current = true;
      prevDistrictNameRef.current = district.name;
      engineRef.current?.rebuildDistrict(district, decay, districtChanged);
    }, [district, decay]);

    // Sync atmosphere
    useEffect(() => {
      engineRef.current?.applyAtmosphere(atmosphere);
    }, [atmosphere]);

    // Sync camera mode
    useEffect(() => {
      engineRef.current?.applyCameraMode(cameraMode);
    }, [cameraMode]);

    return (
      <div className="relative w-full h-full overflow-hidden bg-[#161819]">
        <div
          ref={mountRef}
          data-testid="urban-canvas-mount"
          className="w-full h-full"
        />
        {contextLost && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#181a1b] text-[#d8dcd8] p-6">
            <div className="border border-white/20 bg-[#202325] px-5 py-4 max-w-md text-sm">
              <p className="font-medium mb-1">WebGL Viewport Suspended</p>
              <p className="text-xs text-[#9ca39f]">
                Hardware graphics context was interrupted. Waiting for browser context restoration.
              </p>
            </div>
          </div>
        )}
      </div>
    );
  },
);
