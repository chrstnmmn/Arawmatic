import * as THREE from 'three';
import { CutawayMode } from '../data/slides';

export interface SolarUpsController {
  group: THREE.Group;
  update: (opts: {
    showSolarUPS: boolean;
    cutawayMode: CutawayMode;
    blackoutMode: boolean;
    timeSec: number;
    dt: number;
  }) => void;
}

function createSolarPanelTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 768;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0B1726';
  ctx.fillRect(0, 0, 512, 768);

  const cols = 6;
  const rows = 10;
  const pad = 16;
  const cellW = (512 - pad * 2) / cols;
  const cellH = (768 - pad * 2) / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = pad + c * cellW + 2;
      const y = pad + r * cellH + 2;
      const w = cellW - 4;
      const h = cellH - 4;

      // Monocrystalline dark wafer cell
      ctx.fillStyle = '#112238';
      ctx.fillRect(x, y, w, h);

      // Chamfered white diamond corners characteristic of mono cells
      ctx.fillStyle = '#dce6ee';
      const ch = 7;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + ch, y);
      ctx.lineTo(x, y + ch);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x + w, y);
      ctx.lineTo(x + w - ch, y);
      ctx.lineTo(x + w, y + ch);
      ctx.fill();

      // 10BB fine silver busbar lines
      ctx.strokeStyle = 'rgba(205, 224, 240, 0.42)';
      ctx.lineWidth = 1;
      for (let b = 1; b <= 4; b++) {
        const bx = x + (w * b) / 5;
        ctx.beginPath();
        ctx.moveTo(bx, y);
        ctx.lineTo(bx, y + h);
        ctx.stroke();
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildSolarUPS(): SolarUpsController {
  const group = new THREE.Group();
  group.name = 'SolarUPSGroup';

  const register = (obj: THREE.Object3D, id: string) => {
    obj.userData.componentId = id;
    obj.traverse((c) => {
      c.userData.componentId = id;
    });
  };

  // --- Base Pedestal Cabinet (y = 0.0 .. 0.42) ---
  const pedMat = new THREE.MeshStandardMaterial({
    color: 0x454e55,
    metalness: 0.65,
    roughness: 0.42,
    transparent: true,
    opacity: 1,
  });
  const pedFrontMat = pedMat.clone();

  const pedBottom = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.02, 0.58), pedMat);
  pedBottom.position.set(0, 0.01, 0);
  pedBottom.receiveShadow = true;
  group.add(pedBottom);

  const pedTop = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.02, 0.58), pedMat);
  pedTop.position.set(0, 0.41, 0);
  pedTop.receiveShadow = true;
  pedTop.castShadow = true;
  group.add(pedTop);

  const pedLeft = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.38, 0.58), pedMat);
  pedLeft.position.set(-0.33, 0.21, 0);
  group.add(pedLeft);

  const pedRight = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.38, 0.58), pedFrontMat);
  pedRight.position.set(0.33, 0.21, 0);
  group.add(pedRight);

  const pedBack = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.38, 0.02), pedMat);
  pedBack.position.set(0, 0.21, -0.28);
  group.add(pedBack);

  const pedFront = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.38, 0.018), pedFrontMat);
  pedFront.position.set(0, 0.21, 0.28);
  group.add(pedFront);

  // 1) PowMr 1kW 12V Hybrid Solar Inverter (left inside pedestal, x = -0.17, y = 0.22)
  const invGroup = new THREE.Group();
  invGroup.position.set(-0.17, 0.22, 0.04);

  const invChassis = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.30, 0.14),
    new THREE.MeshStandardMaterial({ color: 0x3f4347, metalness: 0.55, roughness: 0.4 })
  );
  invGroup.add(invChassis);

  // Signature PowMr Orange lower front panel
  const invOrange = new THREE.Mesh(
    new THREE.BoxGeometry(0.222, 0.09, 0.012),
    new THREE.MeshStandardMaterial({ color: 0xf27d24, roughness: 0.4 })
  );
  invOrange.position.set(0, -0.095, 0.068);
  invGroup.add(invOrange);

  // LCD screen on inverter
  const invLcdMat = new THREE.MeshStandardMaterial({
    color: 0x0f2429,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.75,
  });
  const invLcd = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.048, 0.008), invLcdMat);
  invLcd.position.set(0, 0.065, 0.07);
  invGroup.add(invLcd);

  register(invGroup, 'inverter');
  group.add(invGroup);

  // 2) 2× JSL II 12V 150Ah Deep-Cycle GEL Batteries (right inside pedestal)
  const battGroup = new THREE.Group();
  battGroup.position.set(0.14, 0.15, 0.0);

  const battMat = new THREE.MeshStandardMaterial({ color: 0x1d2126, roughness: 0.55, metalness: 0.2 });
  const battTopMat = new THREE.MeshStandardMaterial({ color: 0x8a5b32, roughness: 0.5 });

  [-0.075, 0.075].forEach((bx) => {
    const battBody = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.22, 0.36), battMat);
    battBody.position.set(bx, 0, 0);
    battGroup.add(battBody);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.128, 0.024, 0.362), battTopMat);
    cap.position.set(bx, 0.115, 0);
    battGroup.add(cap);
  });

  register(battGroup, 'battery');
  group.add(battGroup);

  // 3) 2× 300W Monocrystalline 12V Solar Panels beside the dryer (x = +0.76)
  const solarGroup = new THREE.Group();
  solarGroup.position.set(0.76, 0.0, -0.04);

  const solarTex = createSolarPanelTexture();
  const panelFrameMat = new THREE.MeshStandardMaterial({ color: 0xc2cbd2, metalness: 0.78, roughness: 0.28 });
  const panelCellMat = new THREE.MeshStandardMaterial({
    map: solarTex,
    roughness: 0.18,
    metalness: 0.35,
  });

  [-0.23, 0.23].forEach((sz) => {
    const rackGroup = new THREE.Group();
    rackGroup.position.set(0, 0.52, sz);
    rackGroup.rotation.z = 0.34; // tilted toward sun

    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.022, 0.40), panelFrameMat);
    frame.castShadow = true;
    rackGroup.add(frame);

    const cells = new THREE.Mesh(new THREE.PlaneGeometry(0.53, 0.37), panelCellMat);
    cells.rotation.x = -Math.PI / 2;
    cells.position.y = 0.012;
    rackGroup.add(cells);

    solarGroup.add(rackGroup);

    // Support struts down to floor
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.52, 8), panelFrameMat);
    strut.position.set(-0.04, 0.26, sz);
    solarGroup.add(strut);
    const strutRear = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.60, 8), panelFrameMat);
    strutRear.position.set(0.14, 0.30, sz);
    solarGroup.add(strutRear);
  });

  register(solarGroup, 'solar');
  group.add(solarGroup);

  // 4) Power Conduits & Animated Energy Pulses
  const solarCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.55, 0.42, -0.04),
    new THREE.Vector3(0.36, 0.24, -0.04),
    new THREE.Vector3(-0.06, 0.24, 0.04),
  ]);
  const solarWire = new THREE.Mesh(
    new THREE.TubeGeometry(solarCurve, 20, 0.006, 8, false),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.4 })
  );
  group.add(solarWire);

  const gridCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.68, 0.06, -0.10),
    new THREE.Vector3(-0.42, 0.14, -0.06),
    new THREE.Vector3(-0.24, 0.18, 0.02),
  ]);
  const gridWireMat = new THREE.MeshStandardMaterial({ color: 0xf5b841, roughness: 0.4 });
  const gridWire = new THREE.Mesh(new THREE.TubeGeometry(gridCurve, 16, 0.006, 8, false), gridWireMat);
  group.add(gridWire);

  const upsToDryerCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.17, 0.36, -0.02),
    new THREE.Vector3(-0.12, 0.46, -0.18),
    new THREE.Vector3(0.15, 0.85, -0.22),
    new THREE.Vector3(0.15, 1.04, -0.12),
  ]);
  const upsWire = new THREE.Mesh(
    new THREE.TubeGeometry(upsToDryerCurve, 24, 0.0065, 8, false),
    new THREE.MeshStandardMaterial({ color: 0x34d399, roughness: 0.4 })
  );
  group.add(upsWire);

  const pulseGeo = new THREE.SphereGeometry(0.013, 10, 10);
  const solarPulseMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const gridPulseMat = new THREE.MeshBasicMaterial({ color: 0xf5b841 });
  const upsPulseMat = new THREE.MeshBasicMaterial({ color: 0x34d399 });

  const solarPulses = [0, 0.33, 0.66].map((offset) => {
    const m = new THREE.Mesh(pulseGeo, solarPulseMat);
    group.add(m);
    return { m, offset };
  });
  const gridPulses = [0, 0.5].map((offset) => {
    const m = new THREE.Mesh(pulseGeo, gridPulseMat);
    group.add(m);
    return { m, offset };
  });
  const upsPulses = [0, 0.25, 0.5, 0.75].map((offset) => {
    const m = new THREE.Mesh(pulseGeo, upsPulseMat);
    group.add(m);
    return { m, offset };
  });

  function update({
    showSolarUPS,
    cutawayMode,
    blackoutMode,
    timeSec,
    dt,
  }: {
    showSolarUPS: boolean;
    cutawayMode: CutawayMode;
    blackoutMode: boolean;
    timeSec: number;
    dt: number;
  }) {
    solarGroup.visible = showSolarUPS;
    solarWire.visible = showSolarUPS;
    gridWire.visible = showSolarUPS;
    upsWire.visible = showSolarUPS;

    const frontOpacity = cutawayMode === 'solid' ? 1 : 0.1;
    pedFrontMat.opacity += (frontOpacity - pedFrontMat.opacity) * Math.min(1, dt * 8);
    pedFrontMat.depthWrite = pedFrontMat.opacity > 0.6;

    invLcdMat.emissive.setHex(blackoutMode ? 0xf59e0b : 0x38bdf8);
    gridWireMat.color.setHex(blackoutMode ? 0x3a3f44 : 0xf5b841);

    solarPulses.forEach(({ m, offset }) => {
      m.visible = showSolarUPS;
      const t = (timeSec * 0.45 + offset) % 1;
      solarCurve.getPointAt(t, m.position);
    });

    gridPulses.forEach(({ m, offset }) => {
      m.visible = showSolarUPS && !blackoutMode;
      const t = (timeSec * 0.55 + offset) % 1;
      gridCurve.getPointAt(t, m.position);
    });

    upsPulses.forEach(({ m, offset }) => {
      m.visible = showSolarUPS;
      upsPulseMat.color.setHex(blackoutMode ? 0xf59e0b : 0x34d399);
      const t = (timeSec * 0.65 + offset) % 1;
      upsToDryerCurve.getPointAt(t, m.position);
    });
  }

  return { group, update };
}
