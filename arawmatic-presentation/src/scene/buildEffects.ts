import * as THREE from 'three';
import { SimulationState, renderThermalCanvas } from '../simulation/arawmaticSim';

export interface EffectsController {
  group: THREE.Group;
  update: (sim: SimulationState, timeSec: number, dt: number) => void;
  dispose: () => void;
}

function createSoftParticleSprite(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.65)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

export function buildEffects(): EffectsController {
  const group = new THREE.Group();
  group.name = 'EffectsGroup';

  const particleSprite = createSoftParticleSprite();

  // =========================================================================
  // 1) AIRFLOW & VOC PARTICLE STREAMLINES (~560 particles)
  // =========================================================================
  const AIR_COUNT = 560;
  const airPositions = new Float32Array(AIR_COUNT * 3);
  const airColors = new Float32Array(AIR_COUNT * 3);
  const airMeta: { progress: number; laneX: number; laneY: number; speed: number; kind: number }[] = [];

  for (let i = 0; i < AIR_COUNT; i++) {
    airMeta.push({
      progress: Math.random(),
      laneX: (Math.random() - 0.5) * 0.42,
      laneY: 0.65 + Math.random() * 0.14,
      speed: 0.25 + Math.random() * 0.25,
      kind: Math.random(), // determines cyan-moisture vs amber-VOC hue
    });
  }

  const airGeo = new THREE.BufferGeometry();
  airGeo.setAttribute('position', new THREE.BufferAttribute(airPositions, 3));
  airGeo.setAttribute('color', new THREE.BufferAttribute(airColors, 3));

  const airMat = new THREE.PointsMaterial({
    size: 0.022,
    map: particleSprite,
    vertexColors: true,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const airPoints = new THREE.Points(airGeo, airMat);
  airPoints.frustumCulled = false;
  airPoints.renderOrder = 6;
  group.add(airPoints);

  // =========================================================================
  // 2) HALOGEN UVA/UVB VOLUMETRIC CONE + CHE CONCENTRIC IR HEAT RINGS
  // =========================================================================
  // UV Cone originating at (-0.155, 0.92, 0.02) down onto cacao tray (y = 0.65)
  const uvConeGroup = new THREE.Group();
  uvConeGroup.position.set(-0.155, 0.785, 0.02);

  const uvOuterMat = new THREE.MeshBasicMaterial({
    color: 0x9e6bff,
    transparent: true,
    opacity: 0.16,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const uvOuterCone = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.21, 0.27, 28, 1, true), uvOuterMat);
  uvConeGroup.add(uvOuterCone);

  const uvInnerMat = new THREE.MeshBasicMaterial({
    color: 0xffe49c,
    transparent: true,
    opacity: 0.19,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const uvInnerCone = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.14, 0.27, 24, 1, true), uvInnerMat);
  uvConeGroup.add(uvInnerCone);
  uvConeGroup.renderOrder = 5;
  group.add(uvConeGroup);

  // Cacao Vapor / VOC Rising Particles above tray (120 particles)
  const VAPOR_COUNT = 120;
  const vaporPos = new Float32Array(VAPOR_COUNT * 3);
  const vaporCol = new Float32Array(VAPOR_COUNT * 3);
  const vaporMeta = Array.from({ length: VAPOR_COUNT }, () => ({
    x: (Math.random() - 0.5) * 0.42,
    z: (Math.random() - 0.5) * 0.34,
    phase: Math.random(),
    speed: 0.2 + Math.random() * 0.25,
  }));
  const vaporGeo = new THREE.BufferGeometry();
  vaporGeo.setAttribute('position', new THREE.BufferAttribute(vaporPos, 3));
  vaporGeo.setAttribute('color', new THREE.BufferAttribute(vaporCol, 3));
  const vaporMat = new THREE.PointsMaterial({
    size: 0.026,
    map: particleSprite,
    vertexColors: true,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const vaporPoints = new THREE.Points(vaporGeo, vaporMat);
  vaporPoints.frustumCulled = false;
  vaporPoints.renderOrder = 6;
  group.add(vaporPoints);

  // CHE Concentric IR Heat Rings descending from (+0.155, 0.92, 0.02)
  const cheRings: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; phase: number }[] = [];
  for (let r = 0; r < 4; r++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xff5733,
      transparent: true,
      opacity: 0.4,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.003, 10, 32), mat);
    ring.rotation.x = Math.PI / 2;
    ring.renderOrder = 6;
    group.add(ring);
    cheRings.push({ mesh: ring, mat, phase: r / 4 });
  }

  // =========================================================================
  // 3) MLX90640 THERMAL MATRIX READING: FOV FRUSTUM + SCANLINE + LIVE HEATMAP
  // =========================================================================
  const thermalGroup = new THREE.Group();
  group.add(thermalGroup);

  // Pyramidal FOV frustum from (0, 0.945, 0.02) to tray corners at y = 0.665
  const apex = new THREE.Vector3(0, 0.945, 0.02);
  const corners = [
    new THREE.Vector3(-0.22, 0.665, -0.17),
    new THREE.Vector3(0.22, 0.665, -0.17),
    new THREE.Vector3(0.22, 0.665, 0.19),
    new THREE.Vector3(-0.22, 0.665, 0.19),
  ];

  const frustumVerts: number[] = [];
  corners.forEach((c, idx) => {
    const next = corners[(idx + 1) % 4];
    frustumVerts.push(apex.x, apex.y, apex.z, c.x, c.y, c.z);
    frustumVerts.push(c.x, c.y, c.z, next.x, next.y, next.z);
  });
  const frustumGeo = new THREE.BufferGeometry();
  frustumGeo.setAttribute('position', new THREE.Float32BufferAttribute(frustumVerts, 3));
  const frustumLines = new THREE.LineSegments(
    frustumGeo,
    new THREE.LineBasicMaterial({ color: 0x4ad6c5, transparent: true, opacity: 0.55 })
  );
  thermalGroup.add(frustumLines);

  // Translucent FOV cone mesh
  const fovMeshGeo = new THREE.CylinderGeometry(0.014, 0.27, 0.28, 4, 1, true);
  fovMeshGeo.rotateY(Math.PI / 4);
  const fovMesh = new THREE.Mesh(
    fovMeshGeo,
    new THREE.MeshBasicMaterial({
      color: 0x4ad6c5,
      transparent: true,
      opacity: 0.07,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  fovMesh.position.set(0, 0.805, 0.01);
  fovMesh.renderOrder = 4;
  thermalGroup.add(fovMesh);

  // Live Bilinear / Raw 32x24 Thermal Heatmap Canvas draped over the cacao bed (y = 0.666)
  const hmCanvas = document.createElement('canvas');
  hmCanvas.width = 192;
  hmCanvas.height = 144;
  const hmCtx = hmCanvas.getContext('2d')!;
  const hmTex = new THREE.CanvasTexture(hmCanvas);
  hmTex.colorSpace = THREE.SRGBColorSpace;
  hmTex.minFilter = THREE.LinearFilter;
  hmTex.magFilter = THREE.LinearFilter;

  const heatmapPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(0.45, 0.37),
    new THREE.MeshBasicMaterial({
      map: hmTex,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  heatmapPlane.rotation.x = -Math.PI / 2;
  heatmapPlane.position.set(0, 0.666, 0.01);
  heatmapPlane.renderOrder = 5;
  thermalGroup.add(heatmapPlane);

  // Animated IR horizontal scanline sweeping across the tray
  const scanLineBar = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 0.004, 0.012),
    new THREE.MeshBasicMaterial({
      color: 0x4ad6c5,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  scanLineBar.position.set(0, 0.672, 0);
  scanLineBar.renderOrder = 7;
  thermalGroup.add(scanLineBar);

  // Hotspot Alert Reticle (>40°C target lock)
  const hotspotGroup = new THREE.Group();
  const hsRingMat = new THREE.MeshBasicMaterial({
    color: 0xff3b1f,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const hsRing = new THREE.Mesh(new THREE.RingGeometry(0.036, 0.048, 28), hsRingMat);
  hsRing.rotation.x = -Math.PI / 2;
  hotspotGroup.add(hsRing);
  const hsOuter = new THREE.Mesh(
    new THREE.RingGeometry(0.06, 0.066, 28),
    new THREE.MeshBasicMaterial({ color: 0xffb703, transparent: true, opacity: 0.8, depthWrite: false })
  );
  hsOuter.rotation.x = -Math.PI / 2;
  hotspotGroup.add(hsOuter);
  hotspotGroup.position.set(-0.09, 0.676, 0.04);
  hotspotGroup.renderOrder = 8;
  thermalGroup.add(hotspotGroup);

  let lastHeatmapDraw = -1;

  function update(sim: SimulationState, timeSec: number, dt: number) {
    // 1) Airflow particles along tray -> fan vortex -> BME680 exhaust plume
    const fanSpeedMult =
      sim.fanMode === 'aeration' ? 2.1 : sim.fanMode === 'extract' ? 1.25 : 0.22;
    airMat.opacity = sim.fanMode === 'off' ? 0.35 : 0.88;

    const posAttr = airGeo.getAttribute('position') as THREE.BufferAttribute;
    const colAttr = airGeo.getAttribute('color') as THREE.BufferAttribute;

    for (let i = 0; i < AIR_COUNT; i++) {
      const m = airMeta[i];
      const safeDt = Math.max(0, dt);
      m.progress = (m.progress + safeDt * m.speed * fanSpeedMult) % 1;
      if (m.progress < 0) m.progress += 1;
      const p = Math.max(0, Math.min(1, m.progress));

      let x = 0;
      let y = 0.70;
      let z = 0;

      if (p < 0.62) {
        // Stage 1: Flowing across the cacao bed toward rear fan
        const t = Math.max(0, p / 0.62);
        x = m.laneX * (1 - t * 0.82);
        y = m.laneY + (0.70 - m.laneY) * Math.pow(t, 1.5) + Math.sin(timeSec * 2 + i) * 0.008;
        z = 0.21 - t * 0.45;
      } else if (p < 0.78) {
        // Stage 2: Tight vortex funnel through 120mm fan & BME680 louver
        const t = (p - 0.62) / 0.16;
        const swirlAngle = timeSec * 10 + i * 0.7;
        const radius = 0.042 * (1 - t * 0.25);
        x = Math.cos(swirlAngle) * radius;
        y = 0.70 + Math.sin(swirlAngle) * radius;
        z = -0.24 - t * 0.06;
      } else {
        // Stage 3: Exhaust plume exiting rear grate past BME680
        const t = (p - 0.78) / 0.22;
        const spread = 0.035 + t * 0.11;
        const angle = i * 1.9 + timeSec * 1.2;
        x = Math.cos(angle) * spread;
        y = 0.70 + Math.sin(angle) * spread * 0.6 + t * 0.06;
        z = -0.30 - t * 0.28;
      }

      posAttr.setXYZ(i, x, y, z);

      // Color coding: moisture (cyan) vs escaping acetic acid VOC (warm amber)
      const fade = p > 0.88 ? (1 - p) / 0.12 : p < 0.08 ? p / 0.08 : 1;
      if (sim.fanMode === 'aeration') {
        colAttr.setXYZ(i, 0.22 * fade, 0.78 * fade, 1.0 * fade);
      } else if (m.kind > 0.65 && (sim.halogenOn || sim.cheOn)) {
        // Amber VOC acetic acid particles
        colAttr.setXYZ(i, 0.96 * fade, 0.68 * fade, 0.25 * fade);
      } else {
        // Humid teal air particles
        colAttr.setXYZ(i, 0.28 * fade, 0.85 * fade, 0.78 * fade);
      }
    }
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;

    // 2) Halogen UV Cone + CHE IR Rings + Bean Vapor
    uvConeGroup.visible = sim.halogenOn;
    if (sim.halogenOn) {
      const pulse = 0.88 + 0.12 * Math.sin(timeSec * 3.5);
      uvOuterMat.opacity = 0.15 * pulse;
      uvInnerMat.opacity = 0.2 * pulse;
    }

    cheRings.forEach((r) => {
      r.mesh.visible = sim.cheOn;
      if (sim.cheOn) {
        const t = (timeSec * 0.55 + r.phase) % 1;
        r.mesh.position.set(0.155, 0.91 - t * 0.25, 0.02);
        const s = 0.55 + t * 1.95;
        r.mesh.scale.set(s, s, 1);
        r.mat.opacity = (1 - t) * 0.55;
      }
    });

    // Bean Vapor / VOC wisps rising when either UV or CHE is active
    const heatingActive = sim.halogenOn || sim.cheOn;
    vaporPoints.visible = heatingActive;
    if (heatingActive) {
      const vPos = vaporGeo.getAttribute('position') as THREE.BufferAttribute;
      const vCol = vaporGeo.getAttribute('color') as THREE.BufferAttribute;
      for (let i = 0; i < VAPOR_COUNT; i++) {
        const vm = vaporMeta[i];
        const t = (timeSec * vm.speed + vm.phase) % 1;
        const driftZ = vm.z - t * 0.08;
        vPos.setXYZ(i, vm.x + Math.sin(timeSec * 2 + i) * 0.012, 0.66 + t * 0.19, driftZ);
        const alpha = Math.sin(t * Math.PI);
        if (sim.halogenOn && vm.x < 0.02) {
          // UV moisture evaporation (golden-violet)
          vCol.setXYZ(i, 0.85 * alpha, 0.72 * alpha, 1.0 * alpha);
        } else {
          // Acetic acid VOC off-gassing (amber)
          vCol.setXYZ(i, 0.95 * alpha, 0.62 * alpha, 0.22 * alpha);
        }
      }
      vPos.needsUpdate = true;
      vCol.needsUpdate = true;
    }

    // 3) MLX90640 Thermal Reading Visuals
    thermalGroup.visible = sim.thermalCamActive;
    if (sim.thermalCamActive) {
      frustumLines.visible = true;
      fovMesh.visible = true;
      scanLineBar.visible = true;
      heatmapPlane.visible = sim.showThermalOverlay;

      // Smooth sweep back and forth across cacao bed
      scanLineBar.position.z = Math.sin(timeSec * 1.9) * 0.17 + 0.01;

      if (sim.showThermalOverlay && timeSec - lastHeatmapDraw > 0.1) {
        lastHeatmapDraw = timeSec;
        renderThermalCanvas(hmCtx, sim.thermalGrid, 192, 144, sim.bilinearSmooth);
        hmTex.needsUpdate = true;
      }

      const showHs = sim.hotspotAlert || sim.injectHotspot;
      hotspotGroup.visible = showHs;
      if (showHs) {
        hotspotGroup.position.set(sim.hotspotPos.x, 0.676, sim.hotspotPos.z);
        const s = 1 + 0.22 * Math.sin(timeSec * 8);
        hsRing.scale.set(s, s, 1);
        hsOuter.rotation.z = timeSec * 2.2;
      }
    }
  }

  return {
    group,
    update,
    dispose: () => {
      particleSprite.dispose();
      hmTex.dispose();
      airGeo.dispose();
      vaporGeo.dispose();
    },
  };
}
