import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { HARDWARE_COMPONENTS } from '../data/hardwareSpecs';
import { CameraPreset } from '../data/slides';
import { SimulationState, stepSimulation } from '../simulation/arawmaticSim';
import { buildChamberHardware } from './buildChamberHardware';
import { buildEffects } from './buildEffects';
import { buildEnclosure } from './buildEnclosure';
import { buildSolarUPS } from './buildSolarUPS';
import { buildTopCompartment } from './buildTopCompartment';
import { createHmiTextureController } from './hmiTexture';

export interface ProjectedPin {
  id: string;
  label: string;
  x: number;
  y: number;
  visible: boolean;
  accentColor: string;
}

export interface ArawmaticSceneCallbacks {
  getSimState: () => SimulationState;
  getHighlightIds: () => string[];
  getExploreMode: () => boolean;
  onSimTick: (sim: SimulationState) => void;
  onPinsProjected: (pins: ProjectedPin[]) => void;
  onSelectComponent: (componentId: string | null) => void;
}

export class ArawmaticScene {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private resizeObserver: ResizeObserver;
  private animId = 0;
  private disposed = false;

  private targetCamPos = new THREE.Vector3(1.65, 1.38, 1.88);
  private targetLookAt = new THREE.Vector3(0.16, 0.72, 0.0);
  private isTweeningCamera = false;
  private lastExploreMode = false;

  private hmiTex = createHmiTextureController();
  private enclosure = buildEnclosure();
  private chamber = buildChamberHardware();
  private topBay = buildTopCompartment(this.hmiTex);
  private solarUPS = buildSolarUPS();
  private effects = buildEffects();

  private callbacks: ArawmaticSceneCallbacks;
  private container: HTMLElement;

  private raycaster = new THREE.Raycaster();
  private pointerDownPos = new THREE.Vector2();
  private projVec = new THREE.Vector3();

  constructor(container: HTMLElement, callbacks: ArawmaticSceneCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.scene = new THREE.Scene();

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.05, 30);
    this.camera.position.copy(this.targetCamPos);
    this.applyCameraViewOffset(width, height);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 0.55;
    this.controls.maxDistance = 4.2;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.target.copy(this.targetLookAt);

    // Stop auto camera tween as soon as user interacts manually
    this.controls.addEventListener('start', () => {
      this.isTweeningCamera = false;
    });

    this.setupLightingAndFloor();

    // Add Arawmatic sub-assemblies
    this.scene.add(this.enclosure.group);
    this.scene.add(this.chamber.group);
    this.scene.add(this.topBay.group);
    this.scene.add(this.solarUPS.group);
    this.scene.add(this.effects.group);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);

    this.startLoop();
  }

  private setupLightingAndFloor() {
    const hemi = new THREE.HemisphereLight(0xd9f2f0, 0x2b221b, 0.95);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff5e4, 1.85);
    keyLight.position.set(2.4, 3.6, 2.5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 10;
    keyLight.shadow.camera.left = -1.8;
    keyLight.shadow.camera.right = 1.8;
    keyLight.shadow.camera.top = 1.8;
    keyLight.shadow.camera.bottom = -1.8;
    keyLight.shadow.bias = -0.0005;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x4ad6c5, 0.85);
    rimLight.position.set(-2.2, 2.0, -2.1);
    this.scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0xe5a94c, 0.45);
    fillLight.position.set(0.5, 1.2, 2.6);
    this.scene.add(fillLight);

    // Subtle dark architectural floor + grid
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(3.2, 48),
      new THREE.MeshStandardMaterial({
        color: 0x161c20,
        roughness: 0.82,
        metalness: 0.15,
      })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    const grid = new THREE.GridHelper(5.2, 26, 0x284b47, 0x1e282d);
    grid.position.y = 0.002;
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.55;
    this.scene.add(grid);
  }

  public flyTo(preset: CameraPreset) {
    this.targetCamPos.set(...preset.position);
    this.targetLookAt.set(...preset.target);
    this.isTweeningCamera = true;
  }

  public applyCameraViewOffset(width: number, height: number) {
    const explore = this.callbacks.getExploreMode();
    this.lastExploreMode = explore;
    if (explore || width < 720) {
      this.camera.clearViewOffset();
    } else {
      // Shift optical center rightward into the unobstructed 62% viewport area
      const panelWidth = Math.min(410, Math.round(width * 0.36));
      const shiftLeft = -Math.round(panelWidth * 0.45);
      this.camera.setViewOffset(width, height, shiftLeft, 0, width, height);
    }
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  private handleResize() {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.applyCameraViewOffset(width, height);
    this.renderer.setSize(width, height);
  }

  private handlePointerDown = (e: PointerEvent) => {
    this.pointerDownPos.set(e.clientX, e.clientY);
  };

  private handlePointerUp = (e: PointerEvent) => {
    const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    if (dist > 6) return; // Was an orbit drag, not a click

    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);

    const hits = this.raycaster.intersectObjects(
      [this.enclosure.group, this.chamber.group, this.topBay.group, this.solarUPS.group],
      true
    );

    for (const hit of hits) {
      const compId = hit.object.userData?.componentId;
      if (compId && HARDWARE_COMPONENTS[compId]) {
        this.callbacks.onSelectComponent(compId);
        return;
      }
    }
    this.callbacks.onSelectComponent(null);
  };

  private startLoop() {
    let lastTime = performance.now();
    let uiEmitTimer = 0;

    const tick = (now: number) => {
      if (this.disposed) return;
      this.animId = requestAnimationFrame(tick);

      const dt = Math.max(0.001, Math.min(0.05, (now - lastTime) / 1000));
      lastTime = now;
      const timeSec = now / 1000;

      if (this.callbacks.getExploreMode() !== this.lastExploreMode) {
        this.applyCameraViewOffset(
          Math.max(1, this.container.clientWidth),
          Math.max(1, this.container.clientHeight)
        );
      }

      const sim = this.callbacks.getSimState();
      stepSimulation(sim, timeSec, dt);

      if (this.isTweeningCamera) {
        const alpha = Math.min(1, dt * 4.5);
        this.camera.position.lerp(this.targetCamPos, alpha);
        this.controls.target.lerp(this.targetLookAt, alpha);
        if (
          this.camera.position.distanceTo(this.targetCamPos) < 0.012 &&
          this.controls.target.distanceTo(this.targetLookAt) < 0.012
        ) {
          this.isTweeningCamera = false;
        }
      }
      this.controls.update();

      // Update 3D sub-assemblies
      this.hmiTex.update(sim, timeSec);
      this.enclosure.setVisualMode(sim.cutawayMode, sim.doorOpen, sim.showDimensions, dt);
      this.chamber.update({
        halogenOn: sim.halogenOn,
        cheOn: sim.cheOn,
        fanMode: sim.fanMode,
        thermalCamActive: sim.thermalCamActive,
        timeSec,
        dt,
      });
      this.topBay.update({
        topLidOpen: sim.topLidOpen,
        halogenOn: sim.halogenOn,
        cheOn: sim.cheOn,
        fanMode: sim.fanMode,
        timeSec,
        dt,
      });
      this.solarUPS.update({
        showSolarUPS: sim.showSolarUPS,
        cutawayMode: sim.cutawayMode,
        blackoutMode: sim.blackoutMode,
        timeSec,
        dt,
      });
      this.effects.update(sim, timeSec, dt);

      this.renderer.render(this.scene, this.camera);

      // Project highlighted 3D pins to 2D screen coordinates
      this.emitProjectedPins();

      uiEmitTimer += dt;
      if (uiEmitTimer >= 0.12) {
        uiEmitTimer = 0;
        this.callbacks.onSimTick({ ...sim });
      }
    };

    this.animId = requestAnimationFrame(tick);
  }

  private emitProjectedPins() {
    const ids = this.callbacks.getHighlightIds();
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (width <= 0 || height <= 0) return;

    const projected: ProjectedPin[] = [];
    const explore = this.callbacks.getExploreMode();
    const minLeftX = explore ? 30 : Math.min(410, Math.round(width * 0.36)) + 36;

    for (const id of ids) {
      const spec = HARDWARE_COMPONENTS[id];
      if (!spec) continue;
      this.projVec.set(...spec.anchor3D);
      this.projVec.project(this.camera);

      const px = (this.projVec.x * 0.5 + 0.5) * width;
      const py = (-this.projVec.y * 0.5 + 0.5) * height;

      const visible =
        this.projVec.z >= -1 &&
        this.projVec.z <= 1 &&
        px >= minLeftX &&
        px <= width - 30 &&
        py >= 84 &&
        py <= height - 80;

      projected.push({
        id,
        label: spec.shortLabel,
        x: px,
        y: py,
        visible,
        accentColor: spec.accentColor,
      });
    }

    // Light 2D vertical de-overlap pass so nearby pins never stack directly on top of each other
    const visPins = projected.filter((p) => p.visible).sort((a, b) => a.y - b.y);
    for (let i = 1; i < visPins.length; i++) {
      for (let j = 0; j < i; j++) {
        const dx = Math.abs(visPins[i].x - visPins[j].x);
        const dy = visPins[i].y - visPins[j].y;
        if (dx < 145 && dy >= 0 && dy < 27) {
          visPins[i].y = visPins[j].y + 27;
        }
      }
    }

    this.callbacks.onPinsProjected(projected);
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.animId);
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp);
    this.controls.dispose();
    this.hmiTex.dispose();
    this.effects.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
