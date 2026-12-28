import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GRAPHICS_PRESETS } from '../../config/graphicsPresets';
import { getMotorcycleById } from '../../config/motorcycles';
import type {
  BikeCustomization,
  CameraMode,
  ControlInput,
  GameMode,
  GameSettings,
  HeadlightMode,
  TelemetryData,
  WorldPOI,
} from '../../config/types';
import { createProceduralTextures, type ProceduralTexturePack } from '../../utils/proceduralTextures';
import { AudioEngine } from '../audio/AudioEngine';
import { CameraController } from '../camera/CameraController';
import { AtmosphereSystem } from '../environment/AtmosphereSystem';
import { VolumetricFogSystem } from '../environment/VolumetricFogSystem';
import { WeatherSystem } from '../environment/WeatherSystem';
import { buildMotorcycleRig, type BuiltMotorcycleRig } from '../motorcycle/MotorcycleBuilder';
import { LAMP_SPECS, type LampProfileId } from '../motorcycle/lampOptics';
import { buildRiderRig, type BuiltRiderRig } from '../motorcycle/RiderBuilder';
import { MotorcycleController } from '../physics/MotorcycleController';
import { RapierPhysicsWorld } from '../physics/RapierPhysicsWorld';
import { RoadNetwork } from '../world/RoadNetwork';
import { SEA_LEVEL, TerrainSystem } from '../world/TerrainSystem';
import { WorldObjects } from '../world/WorldObjects';
import { InputManager } from './InputManager';

export interface EngineCallbacks {
  onTelemetry: (telemetry: TelemetryData) => void;
  onModeChange: (mode: GameMode) => void;
  onNotification: (message: string) => void;
  onWebGLContextLost?: () => void;
}

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class GameEngine {
  public readonly roadNetwork: RoadNetwork;
  public readonly inputManager: InputManager;
  public readonly cameraController: CameraController;
  public readonly audioEngine: AudioEngine;

  private readonly container: HTMLElement;
  private readonly isSoftwareGl: boolean;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly textures: ProceduralTexturePack;
  private readonly terrain: TerrainSystem;
  private readonly worldObjects: WorldObjects;
  private readonly atmosphere: AtmosphereSystem;
  private readonly volumetricFog: VolumetricFogSystem;
  private readonly weatherSystem: WeatherSystem;
  private readonly rapier: RapierPhysicsWorld;
  private readonly controller: MotorcycleController;
  private readonly envRenderTarget: THREE.WebGLRenderTarget;
  private readonly mirrorRenderTarget: THREE.WebGLRenderTarget;
  private readonly mirrorCamera: THREE.PerspectiveCamera;
  private readonly mirrorCamPos = new THREE.Vector3();
  private readonly mirrorCamLook = new THREE.Vector3();
  private readonly mirrorCamUp = new THREE.Vector3();
  private mirrorFrameCounter = 0;

  private readonly oceanReflTarget: THREE.WebGLRenderTarget;
  private readonly oceanReflCamera: THREE.PerspectiveCamera;
  private readonly oceanReflMatrix = new THREE.Matrix4();
  private readonly oceanClipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.05);

  private readonly roadReflTarget: THREE.WebGLRenderTarget;
  private readonly roadReflCamera: THREE.PerspectiveCamera;
  private readonly roadReflMatrix = new THREE.Matrix4();
  private readonly roadClipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  private readonly reflBiasMatrix = new THREE.Matrix4().set(
    0.5, 0.0, 0.0, 0.5,
    0.0, 0.5, 0.0, 0.5,
    0.0, 0.0, 0.5, 0.5,
    0.0, 0.0, 0.0, 1.0,
  );
  private readonly reflCamPos = new THREE.Vector3();
  private readonly reflCamDir = new THREE.Vector3();
  private readonly reflLookTarget = new THREE.Vector3();
  private readonly reflViewProj = new THREE.Matrix4();
  private reflFrameCounter = 0;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private pointerDownClientX = 0;
  private pointerDownClientY = 0;
  private pointerDownId: number | null = null;
  private hoverBookCheckTimer = 0;

  private bikeRig: BuiltMotorcycleRig;
  private riderRig: BuiltRiderRig;
  private settings: GameSettings;
  private customization: BikeCustomization;
  private callbacks: EngineCallbacks;

  private gameMode: GameMode = 'title';
  private frameId = 0;
  private disposed = false;
  private lastTimestamp = 0;
  private elapsedTime = 0;
  private telemetryTimer = 0;
  private fpsSamples = 0;
  private fpsAccum = 0;
  private currentFps = 60;
  private currentZoneMemo = '';
  private headlightMode: HeadlightMode = 'off';
  private nightLightHintShown = false;

  constructor(
    container: HTMLElement,
    initialSettings: GameSettings,
    initialCustomization: BikeCustomization,
    initialOdometerKm: number,
    callbacks: EngineCallbacks,
  ) {
    this.container = container;
    this.settings = { ...initialSettings, audio: { ...initialSettings.audio } };
    this.customization = { ...initialCustomization };
    this.callbacks = callbacks;

    this.isSoftwareGl = detectSoftwareWebGL();
    const preset = GRAPHICS_PRESETS[this.settings.graphicsPreset];

    // 1. Three.js Modern PBR Renderer + Software-WebGL Guard
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && preset.antialias,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, preset.maxPixelRatio),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && preset.shadowsEnabled;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';

    // 2. Scene + Mandatory Studio Environment Map (PMREM RoomEnvironment)
    this.scene = new THREE.Scene();
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.envRenderTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    pmremGenerator.dispose();

    // 3. Camera
    const aspect = (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(58, aspect, 0.12, 2200);
    this.cameraController = new CameraController();
    this.cameraController.distanceMultiplier = this.settings.cameraDistance;

    // 4. Procedural PBR Textures
    const maxAniso = this.isSoftwareGl ? 2 : Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.textures = createProceduralTextures(maxAniso);

    // 5. Mediterranean Open World (Roads, Terrain, Landmarks, Rapier Physics)
    this.roadNetwork = new RoadNetwork();
    this.terrain = new TerrainSystem(this.roadNetwork, this.textures);
    this.scene.add(this.terrain.group);

    const startPoint = this.roadNetwork.pois[0]; // Costa Azzurra Coastal Highway start
    const startGround = this.terrain.sampleGround(startPoint.x, startPoint.z);

    this.rapier = new RapierPhysicsWorld();
    void this.rapier.init({ x: startPoint.x, y: startGround.height, z: startPoint.z });

    this.worldObjects = new WorldObjects(this.roadNetwork, this.terrain, this.textures, this.rapier);
    this.scene.add(this.worldObjects.group);

    // 6. Atmosphere (GTA-Style Day/Night Sky Dome, Sun Flare & Lighting) & Weather
    this.atmosphere = new AtmosphereSystem(this.scene, this.textures, this.isSoftwareGl);
    this.volumetricFog = new VolumetricFogSystem(this.scene);
    this.weatherSystem = new WeatherSystem(this.scene);

    // 7. Motorcycle Physics Controller + Composite 3D Bike & Rider Rigs
    const bikeSpec = getMotorcycleById(this.customization.bikeId);
    this.controller = new MotorcycleController(
      bikeSpec,
      {
        x: startPoint.x,
        y: startGround.height,
        z: startPoint.z,
        heading: startPoint.heading,
      },
      initialOdometerKm,
    );

    this.bikeRig = buildMotorcycleRig(bikeSpec, this.customization, this.textures, this.isSoftwareGl);
    this.mirrorRenderTarget = new THREE.WebGLRenderTarget(128, 128, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      depthBuffer: true,
    });
    this.mirrorRenderTarget.texture.colorSpace = THREE.SRGBColorSpace;
    this.mirrorCamera = new THREE.PerspectiveCamera(62, 1, 0.35, 420);
    this.bikeRig.setMirrorTexture(this.mirrorRenderTarget.texture);

    const reflRes = this.isSoftwareGl ? 256 : 512;
    const reflOpts: THREE.RenderTargetOptions = {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      depthBuffer: true,
    };
    this.oceanReflTarget = new THREE.WebGLRenderTarget(reflRes, reflRes, reflOpts);
    this.oceanReflCamera = new THREE.PerspectiveCamera(58, aspect, 0.12, 2200);
    this.roadReflTarget = new THREE.WebGLRenderTarget(reflRes, reflRes, reflOpts);
    this.roadReflCamera = new THREE.PerspectiveCamera(58, aspect, 0.12, 2200);
    this.bikeRig.setSpeedUnit(this.settings.useMetric);
    this.riderRig = buildRiderRig(bikeSpec.category);
    this.riderRig.setFirstPerson(this.cameraController.mode === 'first_person');
    this.bikeRig.chassisGroup.add(this.riderRig.root);
    this.scene.add(this.bikeRig.root);
    this.bikeRig.updateFromPhysics(this.controller.state, false, this.headlightMode, 0);

    // 8. Audio & Input Systems
    this.audioEngine = new AudioEngine();
    this.audioEngine.updateSettings(this.settings.audio);

    this.inputManager = new InputManager({
      onToggleCamera: () => {
        if (this.gameMode === 'riding') {
          const next = this.toggleCamera();
          this.callbacks.onNotification(
            next === 'first_person' ? 'First-Person Cockpit View' : 'Third-Person Chase View',
          );
        }
      },
      onInteract: () => this.handleInteract(),
      onTogglePause: () => {
        if (this.gameMode === 'riding') {
          this.setGameMode('paused');
        } else if (
          this.gameMode === 'paused' ||
          this.gameMode === 'garage' ||
          this.gameMode === 'vista' ||
          this.gameMode === 'book'
        ) {
          this.setGameMode('riding');
        }
      },
      onToggleGarage: () => {
        if (this.gameMode === 'riding') {
          this.setGameMode('garage');
        } else if (this.gameMode === 'garage') {
          this.setGameMode('riding');
        }
      },
      onResetBike: () => {
        if (this.gameMode === 'riding') {
          this.resetBikeToNearestRoad();
        }
      },
      onToggleLeftSignal: () => {
        if (this.gameMode === 'riding') {
          this.toggleTurnSignal('left');
        }
      },
      onToggleRightSignal: () => {
        if (this.gameMode === 'riding') {
          this.toggleTurnSignal('right');
        }
      },
      onToggleHazardSignal: () => {
        if (this.gameMode === 'riding') {
          this.toggleTurnSignal('hazard');
        }
      },
      onToggleHeadlight: () => {
        if (this.gameMode === 'riding') {
          this.cycleHeadlightMode();
        }
      },
    });
    this.inputManager.attach();

    // Apply initial graphics preset
    this.applySettings(this.settings);
    this.cameraController.snapToBike(this.controller.state);

    // Pre-warm shaders once on GPU devices
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Event listeners (resize, WebGL context loss, universal 360° free-look drag & zoom)
    this.renderer.domElement.style.touchAction = 'none';
    this.renderer.domElement.style.cursor = 'grab';
    window.addEventListener('resize', this.handleResize);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('wheel', this.handleWheel, { passive: false });
    this.renderer.domElement.addEventListener('dblclick', this.handleDoubleClick);
    this.renderer.domElement.addEventListener('contextmenu', this.handleContextMenu);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);

    // Start frame loop
    this.lastTimestamp = performance.now();
    this.scheduleNextFrame();
  }

  public startRiding(): void {
    this.audioEngine.unlock();
    this.setGameMode('riding');
  }

  public setGameMode(mode: GameMode): void {
    this.gameMode = mode;
    if (mode === 'riding') {
      this.audioEngine.unlock();
    }
    if (mode !== 'riding') {
      this.inputManager.clearAll();
    }
    // Hide rider only during Garage showcase; in First-Person show articulated cockpit arms/hands
    this.riderRig.setVisible(mode !== 'garage');
    this.riderRig.setFirstPerson(mode === 'riding' && this.cameraController.mode === 'first_person');
    this.callbacks.onModeChange(mode);
  }

  public toggleCamera(): CameraMode {
    const next = this.cameraController.toggleMode();
    this.riderRig.setVisible(this.gameMode !== 'garage');
    this.riderRig.setFirstPerson(this.gameMode === 'riding' && next === 'first_person');
    return next;
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraController.setMode(mode);
    this.riderRig.setVisible(this.gameMode !== 'garage');
    this.riderRig.setFirstPerson(this.gameMode === 'riding' && mode === 'first_person');
  }

  public setTouchControl(partial: Partial<ControlInput>): void {
    this.audioEngine.unlock();
    this.inputManager.setTouchControl(partial);
  }

  public toggleTurnSignal(target: 'left' | 'right' | 'hazard'): void {
    this.audioEngine.unlock();
    this.controller.toggleTurnSignal(target);
  }

  public cycleHeadlightMode(): HeadlightMode {
    this.audioEngine.unlock();
    this.headlightMode =
      this.headlightMode === 'off'
        ? 'low'
        : this.headlightMode === 'low'
          ? 'high'
          : 'off';
    const spec = this.controller.spec;
    const profileId: LampProfileId =
      spec.id in LAMP_SPECS
        ? (spec.id as LampProfileId)
        : spec.category === 'cruiser'
          ? 'cafe_racer'
          : spec.category;
    const lampLabel = LAMP_SPECS[profileId].label;
    if (this.headlightMode === 'off') {
      this.callbacks.onNotification(`${spec.name} · Lights Off`);
    } else if (this.headlightMode === 'low') {
      this.callbacks.onNotification(`${spec.name} · Low Beam (${lampLabel})`);
    } else {
      this.callbacks.onNotification(`${spec.name} · High Beam (${lampLabel})`);
    }
    return this.headlightMode;
  }

  public applySettings(next: GameSettings): void {
    const prevPreset = this.settings.graphicsPreset;
    this.settings = { ...next, audio: { ...next.audio } };
    const preset = GRAPHICS_PRESETS[next.graphicsPreset];

    this.cameraController.distanceMultiplier = next.cameraDistance;
    this.bikeRig.setSpeedUnit(next.useMetric);
    this.audioEngine.updateSettings(next.audio);
    this.worldObjects.setFoliageDensity(preset.foliageDensity);
    this.weatherSystem.setRainCount(preset.rainCount);

    if (prevPreset !== next.graphicsPreset || !this.isSoftwareGl) {
      this.renderer.setPixelRatio(
        this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, preset.maxPixelRatio),
      );
      this.renderer.shadowMap.enabled = !this.isSoftwareGl && preset.shadowsEnabled;
      this.atmosphere.applyGraphicsPreset(preset, this.isSoftwareGl);
    }
  }

  public applyCustomization(custom: BikeCustomization): void {
    const bikeChanged = custom.bikeId !== this.customization.bikeId;
    this.customization = { ...custom };
    const spec = getMotorcycleById(custom.bikeId);
    this.controller.setSpec(spec);

    if (bikeChanged) {
      // Rebuild 3D motorcycle & rider silhouette cleanly
      this.scene.remove(this.bikeRig.root);
      this.bikeRig.dispose();
      this.riderRig.dispose();

      this.bikeRig = buildMotorcycleRig(spec, custom, this.textures, this.isSoftwareGl);
      this.bikeRig.setMirrorTexture(this.mirrorRenderTarget.texture);
      this.bikeRig.setSpeedUnit(this.settings.useMetric);
      this.riderRig = buildRiderRig(spec.category);
      this.bikeRig.chassisGroup.add(this.riderRig.root);
      this.riderRig.setVisible(this.gameMode !== 'garage');
      this.riderRig.setFirstPerson(
        this.gameMode === 'riding' && this.cameraController.mode === 'first_person',
      );
      this.scene.add(this.bikeRig.root);
      this.bikeRig.updateFromPhysics(
        this.controller.state,
        this.atmosphere.skyNightFactor > 0.25 || this.controller.state.isInTunnel,
        this.headlightMode,
        this.atmosphere.skyNightFactor,
      );
    } else {
      this.bikeRig.applyCustomization(custom);
    }
  }

  public fastTravelToPoi(poi: WorldPOI): void {
    const ground = this.terrain.sampleGround(poi.x, poi.z);
    this.controller.teleport(poi.x, ground.height, poi.z, poi.heading);
    this.cameraController.snapToBike(this.controller.state);
    this.setGameMode('riding');
    this.callbacks.onNotification(`Arrived at ${poi.name}`);
  }

  public resetBikeToNearestRoad(): void {
    const s = this.controller.state;
    const nearest = this.roadNetwork.findNearestRoadPoint(s.x, s.z);
    this.controller.teleport(nearest.x, nearest.y, nearest.z, nearest.heading);
    this.cameraController.snapToBike(this.controller.state);
    this.callbacks.onNotification('Motorcycle returned to road');
  }

  public isNearInteractiveBook(): boolean {
    const pos = this.worldObjects.interactiveBookWorldPos;
    if (!pos) return false;
    const s = this.controller.state;
    return Math.hypot(s.x - pos.x, s.z - pos.z) <= 11.5;
  }

  public openBook(): void {
    this.inputManager.clearAll();
    this.cameraController.onPointerUp();
    this.controller.state.vx *= 0.1;
    this.controller.state.vz *= 0.1;
    this.setGameMode('book');
  }

  public handleInteract(): void {
    if (this.gameMode === 'vista' || this.gameMode === 'book') {
      this.setGameMode('riding');
      return;
    }
    if (this.gameMode !== 'riding') return;

    if (this.isNearInteractiveBook()) {
      this.openBook();
      return;
    }

    const s = this.controller.state;
    const poi = this.roadNetwork.findNearbyPoi(s.x, s.z);
    if (!poi) return;

    if (poi.type === 'gas_station') {
      this.controller.refuel();
      this.callbacks.onNotification(`${poi.name} — Tank refueled to 100%`);
    } else if (poi.type === 'cafe' || poi.type === 'viewpoint' || poi.type === 'village') {
      // Slow bike smoothly to a relaxed stop and enter panoramic Scenic Vista mode
      this.controller.state.vx *= 0.1;
      this.controller.state.vz *= 0.1;
      this.setGameMode('vista');
      this.callbacks.onNotification(`Relaxing at ${poi.name} · Press E or ESC to ride`);
    }
  }

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.callbacks.onWebGLContextLost?.();
  };

  private raycastInteractiveBook(clientX: number, clientY: number): boolean {
    const target = this.worldObjects.interactiveBookTarget;
    if (!target) return false;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObject(target, true);
    return hits.length > 0 && hits[0].distance < 95;
  }

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.gameMode === 'paused' || this.gameMode === 'book') return;
    // Allow left-click, right-click, or touch drag anywhere on the 3D viewport
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2) return;
    this.pointerDownClientX = e.clientX;
    this.pointerDownClientY = e.clientY;
    this.pointerDownId = e.pointerId;
    this.cameraController.onPointerDown(e.pointerId, e.clientX, e.clientY);
    this.renderer.domElement.style.cursor = 'grabbing';
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.gameMode === 'paused' || this.gameMode === 'book') return;
    this.cameraController.onPointerMove(e.pointerId, e.clientX, e.clientY, this.gameMode);

    // Subtle pointer cursor feedback when hovering Dostoevsky's book on desktop
    if (
      !this.cameraController.dragging &&
      e.pointerType === 'mouse' &&
      (this.gameMode === 'riding' || this.gameMode === 'vista')
    ) {
      const now = performance.now();
      if (now - this.hoverBookCheckTimer > 70) {
        this.hoverBookCheckTimer = now;
        this.renderer.domElement.style.cursor = this.raycastInteractiveBook(e.clientX, e.clientY)
          ? 'pointer'
          : 'grab';
      }
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    const wasTapOrClick =
      this.pointerDownId === e.pointerId &&
      Math.hypot(e.clientX - this.pointerDownClientX, e.clientY - this.pointerDownClientY) < 10;

    if (this.pointerDownId === e.pointerId) {
      this.pointerDownId = null;
    }

    this.cameraController.onPointerUp(e.pointerId);
    if (!this.cameraController.dragging) {
      this.renderer.domElement.style.cursor = 'grab';
    }

    if (
      wasTapOrClick &&
      (this.gameMode === 'riding' || this.gameMode === 'vista') &&
      this.raycastInteractiveBook(e.clientX, e.clientY)
    ) {
      this.openBook();
    }
  };

  private handleWheel = (e: WheelEvent): void => {
    if (this.gameMode === 'paused' || this.gameMode === 'book') return;
    e.preventDefault();
    this.cameraController.onWheel(e.deltaY, this.gameMode);
  };

  private handleDoubleClick = (): void => {
    if (this.gameMode === 'riding' || this.gameMode === 'vista') {
      this.cameraController.resetFreeLook();
    }
  };

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastTimestamp) / 1000;
    this.lastTimestamp = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.04);
    this.elapsedTime += dt;

    // FPS tracking
    this.fpsSamples += 1;
    this.fpsAccum += rawDt;
    if (this.fpsAccum >= 0.5) {
      this.currentFps = Math.round(this.fpsSamples / this.fpsAccum);
      this.fpsSamples = 0;
      this.fpsAccum = 0;
    }

    // Dynamic Day/Night Cycle progression when enabled
    if (this.settings.autoTimeCycle && this.gameMode !== 'paused' && this.gameMode !== 'book') {
      this.settings.timeOfDay = (this.settings.timeOfDay + dt * 0.18) % 24;
    }

    const preset = GRAPHICS_PRESETS[this.settings.graphicsPreset];
    const s = this.controller.state;

    // Step Motorcycle Physics in uniform substeps (<= 1/120s) for silky-smooth frame-independent motion
    if (this.gameMode === 'riding' || this.gameMode === 'vista') {
      const input =
        this.gameMode === 'riding'
          ? this.inputManager.getInput()
          : { throttle: 0, brake: 0.6, steer: 0, clutch: false, handbrake: false };
      const subSteps = dt > 0.014 ? 2 : 1;
      const subDt = dt / subSteps;
      for (let stepIdx = 0; stepIdx < subSteps; stepIdx += 1) {
        this.controller.step(
          subDt,
          input,
          this.settings.weather,
          this.roadNetwork,
          (x, z) => this.terrain.sampleGround(x, z),
          this.rapier,
        );
      }
    }

    // Update Atmosphere, GTA 6 Ocean Waves, Night Lights & Weather
    this.atmosphere.update(
      this.settings.timeOfDay,
      this.settings.weather,
      preset,
      this.elapsedTime,
      s.x,
      s.y,
      s.z,
      this.camera,
      s.isInTunnel,
      this.scene,
    );

    this.terrain.update({
      elapsedTime: this.elapsedTime,
      sunElevation: this.atmosphere.sunElevation,
      sunsetFactor: this.atmosphere.sunsetFactor,
      sunDir: this.atmosphere.sunDir,
      sunColor: this.atmosphere.cSun,
      skyZenith: this.atmosphere.cZenith,
      skyHorizon: this.atmosphere.cHorizon,
      fogColor: this.atmosphere.cFog,
      fogDensity: this.atmosphere.fog.density,
    });
    this.worldObjects.setNightFactor(this.atmosphere.nightFactor);
    this.worldObjects.updateFoliage(dt, this.elapsedTime, this.settings.weather, s);
    this.renderer.toneMappingExposure = 1.12 - this.atmosphere.skyNightFactor * 0.28;

    this.weatherSystem.update(
      dt,
      this.settings.weather,
      s.x,
      s.y,
      s.z,
      s.vx,
      s.vz,
      s.isInTunnel,
    );
    this.terrain.setRoadWetness(this.weatherSystem.wetness);

    // Update 3D Motorcycle & Rider meshes with bike-specific headlights & night calibration
    const darkFactor = Math.max(this.atmosphere.skyNightFactor, s.isInTunnel ? 0.92 : 0);
    const isNightOrTunnel = darkFactor > 0.25 || s.isInTunnel;
    if (
      this.gameMode === 'riding' &&
      !this.nightLightHintShown &&
      this.headlightMode === 'off' &&
      darkFactor > 0.65
    ) {
      this.nightLightHintShown = true;
      this.callbacks.onNotification('Nightfall — Press L or tap the light icon for headlights');
    } else if (darkFactor < 0.25) {
      this.nightLightHintShown = false;
    }
    this.bikeRig.updateFromPhysics(s, isNightOrTunnel, this.headlightMode, darkFactor);
    this.riderRig.updateFromPhysics(s);
    this.bikeRig.root.updateMatrixWorld(true);

    // Update Camera (hold current scenic frame gently while reading Dostoevsky's book)
    if (this.gameMode !== 'book') {
      this.cameraController.update(
        dt,
        this.camera,
        s,
        this.gameMode,
        (x, z) => this.terrain.sampleGround(x, z).height,
        this.bikeRig.chassisGroup.matrixWorld,
      );
    }

    // Update Procedural Audio
    this.audioEngine.update(
      s,
      this.controller.spec,
      this.settings.weather,
      this.cameraController.mode,
      this.gameMode === 'paused' || this.gameMode === 'title' || this.gameMode === 'book',
    );

    this.volumetricFog.update({
      elapsedTime: this.elapsedTime,
      weather: this.settings.weather,
      sunDir: this.atmosphere.sunDir,
      sunColor: this.atmosphere.cSun,
      fogColor: this.atmosphere.cFog,
      sunElevation: this.atmosphere.sunElevation,
      sunsetFactor: this.atmosphere.sunsetFactor,
      nightFactor: this.atmosphere.nightFactor,
      isInTunnel: s.isInTunnel,
      fogDensityScale: preset.fogDensityScale,
      camera: this.camera,
      focusX: s.x,
      focusZ: s.z,
      speedMs: s.speedMs,
      isRiding: this.gameMode === 'riding',
    });

    // Update live rear-view mirror & planar reflection passes without re-rendering shadow maps
    this.renderer.shadowMap.needsUpdate = false;
    this.volumetricFog.setOverlayVisible(false);
    this.mirrorFrameCounter += 1;
    const mirrorStride = this.isSoftwareGl
      ? 6
      : this.cameraController.mode === 'first_person'
        ? 2
        : 4;
    if (
      this.gameMode !== 'title' &&
      (this.mirrorFrameCounter === 1 || this.mirrorFrameCounter % mirrorStride === 0)
    ) {
      this.renderRearViewMirrors();
    }

    this.reflFrameCounter += 1;
    const reflStride = this.isSoftwareGl ? 2 : 1;
    if (this.reflFrameCounter === 1 || this.reflFrameCounter % reflStride === 0) {
      this.renderPlanarReflections(s.y);
    }

    // Update shadow map strictly once for the main scene render (not for mirrors/reflections!)
    this.volumetricFog.setOverlayVisible(true);
    this.renderer.setRenderTarget(null);
    this.renderer.shadowMap.needsUpdate = this.renderer.shadowMap.enabled;
    this.renderer.render(this.scene, this.camera);

    // Emit React HUD telemetry at ~24 Hz
    this.telemetryTimer += dt;
    if (this.telemetryTimer >= 0.042) {
      this.telemetryTimer = 0;
      const nearbyPoi = this.roadNetwork.findNearbyPoi(s.x, s.z);

      if (this.gameMode === 'riding' && s.currentZone !== this.currentZoneMemo) {
        this.currentZoneMemo = s.currentZone;
      }

      this.callbacks.onTelemetry({
        speedKmh: Math.round(s.speedMs * 3.6),
        rpm: Math.round(s.rpm),
        maxRpm: this.controller.spec.maxRpm,
        redlineRpm: this.controller.spec.redlineRpm,
        gear: s.speedMs < 0.4 && s.throttleApplied < 0.05 ? 0 : s.gear,
        fuelPercent: s.fuelPercent,
        leanAngleDeg: (s.leanAngle * 180) / Math.PI,
        throttle: s.throttleApplied,
        brake: s.brakeApplied,
        suspensionFront: s.suspensionFront,
        suspensionRear: s.suspensionRear,
        positionX: s.x,
        positionY: s.y,
        positionZ: s.z,
        headingRad: s.heading,
        isOnRoad: s.isOnRoad,
        isInTunnel: s.isInTunnel,
        currentZone: s.currentZone,
        nearbyPoi,
        nearBook: this.isNearInteractiveBook(),
        distanceTraveledKm: s.distanceTraveledKm,
        timeOfDay: this.settings.timeOfDay,
        weather: this.settings.weather,
        cameraMode: this.cameraController.mode,
        turnSignal: s.turnSignal,
        turnSignalLit: s.turnSignalLit,
        headlightMode: this.headlightMode,
        fps: this.currentFps,
      });
    }

    this.scheduleNextFrame();
  };

  private renderRearViewMirrors(): void {
    const m = this.bikeRig.chassisGroup.matrixWorld;
    // Position rear-view reflection camera right behind the mirrors looking straight back along -Z
    this.mirrorCamPos.set(0, 1.18, -0.04).applyMatrix4(m);
    this.mirrorCamLook.set(0, 1.12, -26).applyMatrix4(m);
    this.mirrorCamUp.set(0, 1, 0).transformDirection(m).normalize();

    this.mirrorCamera.position.copy(this.mirrorCamPos);
    this.mirrorCamera.up.copy(this.mirrorCamUp);
    this.mirrorCamera.lookAt(this.mirrorCamLook);

    const prevBikeVisible = this.bikeRig.root.visible;
    this.bikeRig.root.visible = false;
    this.renderer.setRenderTarget(this.mirrorRenderTarget);
    this.renderer.render(this.scene, this.mirrorCamera);
    this.renderer.setRenderTarget(null);
    this.bikeRig.root.visible = prevBikeVisible;
  }

  private renderPlanarReflections(roadY: number): void {
    this.camera.updateMatrixWorld();
    this.camera.getWorldPosition(this.reflCamPos);
    this.camera.getWorldDirection(this.reflCamDir);

    const prevClippingPlanes = this.renderer.clippingPlanes;
    const prevLocalClipping = this.renderer.localClippingEnabled;
    const prevTarget = this.renderer.getRenderTarget();

    // 1. Ocean planar reflection (mirror plane y = SEA_LEVEL)
    const seaMesh = this.terrain.seaMesh;
    if (seaMesh && this.reflCamPos.y > SEA_LEVEL + 0.15) {
      const planeY = SEA_LEVEL;
      this.oceanReflCamera.fov = this.camera.fov;
      this.oceanReflCamera.aspect = this.camera.aspect;
      this.oceanReflCamera.near = this.camera.near;
      this.oceanReflCamera.far = this.camera.far;
      this.oceanReflCamera.position.set(
        this.reflCamPos.x,
        2 * planeY - this.reflCamPos.y,
        this.reflCamPos.z,
      );
      this.reflLookTarget.set(
        this.reflCamPos.x + this.reflCamDir.x * 100,
        2 * planeY - (this.reflCamPos.y + this.reflCamDir.y * 100),
        this.reflCamPos.z + this.reflCamDir.z * 100,
      );
      this.oceanReflCamera.up.set(0, 1, 0);
      this.oceanReflCamera.lookAt(this.reflLookTarget);
      this.oceanReflCamera.updateMatrixWorld();
      this.oceanReflCamera.updateProjectionMatrix();

      this.reflViewProj.multiplyMatrices(
        this.oceanReflCamera.projectionMatrix,
        this.oceanReflCamera.matrixWorldInverse,
      );
      this.oceanReflMatrix.multiplyMatrices(this.reflBiasMatrix, this.reflViewProj);

      this.oceanClipPlane.constant = -planeY + 0.05;
      this.renderer.clippingPlanes = [this.oceanClipPlane];
      this.renderer.localClippingEnabled = true;

      const prevSeaVisible = seaMesh.visible;
      seaMesh.visible = false;
      this.renderer.setRenderTarget(this.oceanReflTarget);
      this.renderer.render(this.scene, this.oceanReflCamera);
      seaMesh.visible = prevSeaVisible;

      this.terrain.setOceanPlanarReflection(this.oceanReflTarget.texture, this.oceanReflMatrix);
    } else {
      this.terrain.setOceanPlanarReflection(null, null);
    }

    // 2. Wet-road planar reflection (active only when asphalt is wet)
    const roadMeshes = this.terrain.roadMeshes;
    if (
      this.weatherSystem.wetness > 0.03 &&
      roadMeshes.length > 0 &&
      this.reflCamPos.y > roadY + 0.2
    ) {
      const planeY = roadY + 0.08;
      this.roadReflCamera.fov = this.camera.fov;
      this.roadReflCamera.aspect = this.camera.aspect;
      this.roadReflCamera.near = this.camera.near;
      this.roadReflCamera.far = this.camera.far;
      this.roadReflCamera.position.set(
        this.reflCamPos.x,
        2 * planeY - this.reflCamPos.y,
        this.reflCamPos.z,
      );
      this.reflLookTarget.set(
        this.reflCamPos.x + this.reflCamDir.x * 100,
        2 * planeY - (this.reflCamPos.y + this.reflCamDir.y * 100),
        this.reflCamPos.z + this.reflCamDir.z * 100,
      );
      this.roadReflCamera.up.set(0, 1, 0);
      this.roadReflCamera.lookAt(this.reflLookTarget);
      this.roadReflCamera.updateMatrixWorld();
      this.roadReflCamera.updateProjectionMatrix();

      this.reflViewProj.multiplyMatrices(
        this.roadReflCamera.projectionMatrix,
        this.roadReflCamera.matrixWorldInverse,
      );
      this.roadReflMatrix.multiplyMatrices(this.reflBiasMatrix, this.reflViewProj);

      this.roadClipPlane.constant = -(roadY - 0.1);
      this.renderer.clippingPlanes = [this.roadClipPlane];
      this.renderer.localClippingEnabled = true;

      for (let i = 0; i < roadMeshes.length; i += 1) {
        roadMeshes[i].visible = false;
      }
      this.renderer.setRenderTarget(this.roadReflTarget);
      this.renderer.render(this.scene, this.roadReflCamera);
      for (let i = 0; i < roadMeshes.length; i += 1) {
        roadMeshes[i].visible = true;
      }

      this.terrain.setRoadPlanarReflection(this.roadReflTarget.texture, this.roadReflMatrix);
    } else {
      this.terrain.setRoadPlanarReflection(null, null);
    }

    this.renderer.clippingPlanes = prevClippingPlanes;
    this.renderer.localClippingEnabled = prevLocalClipping;
    this.renderer.setRenderTarget(prevTarget);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('wheel', this.handleWheel);
    this.renderer.domElement.removeEventListener('dblclick', this.handleDoubleClick);
    this.renderer.domElement.removeEventListener('contextmenu', this.handleContextMenu);

    this.inputManager.detach();
    this.audioEngine.dispose();
    this.rapier.dispose();
    this.bikeRig.dispose();
    this.riderRig.dispose();
    this.worldObjects.dispose();
    this.terrain.dispose();
    this.volumetricFog.dispose();
    this.atmosphere.dispose();
    this.weatherSystem.dispose();
    this.textures.dispose();
    this.mirrorRenderTarget.dispose();
    this.oceanReflTarget.dispose();
    this.roadReflTarget.dispose();
    this.envRenderTarget.dispose();
    this.renderer.dispose();

    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
