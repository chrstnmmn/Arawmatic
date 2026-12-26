import * as THREE from 'three';
import { CutawayMode } from '../data/slides';

export interface EnclosureController {
  group: THREE.Group;
  doorPivot: THREE.Group;
  dimensionsGroup: THREE.Group;
  setVisualMode: (mode: CutawayMode, doorOpen: boolean, showDimensions: boolean, dt: number) => void;
}

function makeDimensionLabelSprite(text: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 80;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(15, 22, 26, 0.92)';
  ctx.beginPath();
  ctx.roundRect(12, 12, 232, 56, 14);
  ctx.fill();
  ctx.strokeStyle = '#4AD6C5';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 28px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 41);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.18, 0.056, 1);
  sprite.renderOrder = 20;
  return sprite;
}

/**
 * Builds the 610mm (W) × 790mm (H) × 550mm (D) insulated aluminum enclosure
 * positioned on top of the UPS pedestal (y = 0.44 .. 1.23).
 *
 * Coordinate convention (1 unit = 1 meter):
 *  - Width (X): -0.305 .. +0.305  (610mm)
 *  - Height (Y): 0.44 .. 1.23     (790mm, with 44mm feet + main chamber 0.46..1.00 + top bay 1.00..1.23)
 *  - Depth (Z): -0.275 .. +0.275  (550mm)
 */
export function buildEnclosure(): EnclosureController {
  const group = new THREE.Group();
  group.name = 'EnclosureGroup';

  const outerAlMat = new THREE.MeshStandardMaterial({
    color: 0x5c666e,
    metalness: 0.72,
    roughness: 0.34,
    transparent: true,
    opacity: 1,
  });

  const rightCutawayMat = outerAlMat.clone();
  const frontTopMat = outerAlMat.clone();

  const innerMirrorMat = new THREE.MeshStandardMaterial({
    color: 0xd9e1e6,
    metalness: 0.88,
    roughness: 0.16,
    transparent: true,
    opacity: 1,
  });

  const rockwoolMat = new THREE.MeshStandardMaterial({
    color: 0xc29b58,
    metalness: 0.05,
    roughness: 0.92,
    transparent: true,
    opacity: 1,
  });

  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x262c31,
    metalness: 0.5,
    roughness: 0.45,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xcbe8f0,
    transparent: true,
    opacity: 0.24,
    roughness: 0.06,
    metalness: 0.05,
    reflectivity: 0.85,
    depthWrite: false,
  });

  const registerComponent = (mesh: THREE.Object3D, id: string) => {
    mesh.userData.componentId = id;
    mesh.traverse((child) => {
      child.userData.componentId = id;
    });
  };

  // Rubber/metal feet (4 corners, y = 0.42 .. 0.45)
  const footGeo = new THREE.CylinderGeometry(0.022, 0.025, 0.03, 16);
  const footOffsets: [number, number][] = [
    [-0.255, -0.22],
    [0.255, -0.22],
    [-0.255, 0.22],
    [0.255, 0.22],
  ];
  footOffsets.forEach(([fx, fz]) => {
    const foot = new THREE.Mesh(footGeo, darkTrimMat);
    foot.position.set(fx, 0.435, fz);
    foot.castShadow = true;
    group.add(foot);
  });

  // Bottom floor (outer + rockwool + inner mirror floor)
  const bottomOuter = new THREE.Mesh(new THREE.BoxGeometry(0.61, 0.02, 0.55), outerAlMat);
  bottomOuter.position.set(0, 0.46, 0);
  bottomOuter.receiveShadow = true;
  group.add(bottomOuter);

  const bottomInner = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.012, 0.49), innerMirrorMat);
  bottomInner.position.set(0, 0.476, 0);
  bottomInner.receiveShadow = true;
  group.add(bottomInner);

  // Left wall sandwich (1mm outer + Rockwool core + 4.5mm mirror inner)
  const leftOuter = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.54, 0.55), outerAlMat);
  leftOuter.position.set(-0.299, 0.74, 0);
  leftOuter.castShadow = true;
  registerComponent(leftOuter, 'enclosure');
  group.add(leftOuter);

  const leftRockwool = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.51, 0.51), rockwoolMat);
  leftRockwool.position.set(-0.284, 0.74, 0);
  registerComponent(leftRockwool, 'enclosure');
  group.add(leftRockwool);

  const leftInner = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.50, 0.49), innerMirrorMat);
  leftInner.position.set(-0.271, 0.74, 0);
  registerComponent(leftInner, 'enclosure');
  group.add(leftInner);

  // Right wall sandwich (fades smoothly in cutaway mode so viewer sees right into chamber)
  const rightOuter = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.54, 0.55), rightCutawayMat);
  rightOuter.position.set(0.299, 0.74, 0);
  registerComponent(rightOuter, 'enclosure');
  group.add(rightOuter);

  const rightRockwool = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.51, 0.51), rockwoolMat.clone());
  rightRockwool.position.set(0.284, 0.74, 0);
  group.add(rightRockwool);

  const rightInner = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.50, 0.49), innerMirrorMat.clone());
  rightInner.position.set(0.271, 0.74, 0);
  group.add(rightInner);

  // Rear chamber wall (with center cutout opening around fan/sensor area)
  const rearTopStrip = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.14, 0.025), outerAlMat);
  rearTopStrip.position.set(0, 0.93, -0.262);
  group.add(rearTopStrip);

  const rearBotStrip = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.14, 0.025), outerAlMat);
  rearBotStrip.position.set(0, 0.54, -0.262);
  group.add(rearBotStrip);

  const rearLeftWing = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.25, 0.025), outerAlMat);
  rearLeftWing.position.set(-0.175, 0.735, -0.262);
  group.add(rearLeftWing);

  const rearRightWing = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.25, 0.025), outerAlMat);
  rearRightWing.position.set(0.175, 0.735, -0.262);
  group.add(rearRightWing);

  // Inner reflective rear backing wings
  const rearInnerLeft = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.49, 0.006), innerMirrorMat);
  rearInnerLeft.position.set(-0.175, 0.735, -0.246);
  group.add(rearInnerLeft);

  const rearInnerRight = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.49, 0.006), innerMirrorMat);
  rearInnerRight.position.set(0.175, 0.735, -0.246);
  group.add(rearInnerRight);

  // Side Tray Slide Channels (per Screenshot 6811)
  const railGeo = new THREE.BoxGeometry(0.014, 0.018, 0.46);
  [-0.262, 0.262].forEach((rx) => {
    const railUpper = new THREE.Mesh(railGeo, darkTrimMat);
    railUpper.position.set(rx, 0.655, 0);
    group.add(railUpper);
    const railLower = new THREE.Mesh(railGeo, darkTrimMat);
    railLower.position.set(rx, 0.625, 0);
    group.add(railLower);
  });

  // Top Compartment Shell (y = 1.00 .. 1.23)
  const topFloor = new THREE.Mesh(new THREE.BoxGeometry(0.61, 0.018, 0.55), outerAlMat);
  topFloor.position.set(0, 1.005, 0);
  group.add(topFloor);

  const topLeftWall = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.22, 0.55), frontTopMat);
  topLeftWall.position.set(-0.297, 1.12, 0);
  group.add(topLeftWall);

  const topRightWall = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.22, 0.55), rightCutawayMat);
  topRightWall.position.set(0.297, 1.12, 0);
  group.add(topRightWall);

  const topRearWall = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.22, 0.016), frontTopMat);
  topRearWall.position.set(0, 1.12, -0.267);
  group.add(topRearWall);

  // Front top bezel around HMI cutout
  const bezelTop = new THREE.Mesh(new THREE.BoxGeometry(0.61, 0.045, 0.018), darkTrimMat);
  bezelTop.position.set(0, 1.207, 0.266);
  group.add(bezelTop);
  const bezelBot = new THREE.Mesh(new THREE.BoxGeometry(0.61, 0.045, 0.018), darkTrimMat);
  bezelBot.position.set(0, 1.033, 0.266);
  group.add(bezelBot);
  const bezelLeft = new THREE.Mesh(new THREE.BoxGeometry(0.185, 0.13, 0.018), darkTrimMat);
  bezelLeft.position.set(-0.212, 1.12, 0.266);
  group.add(bezelLeft);
  const bezelRight = new THREE.Mesh(new THREE.BoxGeometry(0.185, 0.13, 0.018), darkTrimMat);
  bezelRight.position.set(0.212, 1.12, 0.266);
  group.add(bezelRight);

  // Front Hinged Door (hinge at x = -0.305, z = +0.275)
  const doorPivot = new THREE.Group();
  doorPivot.position.set(-0.305, 0.735, 0.275);
  group.add(doorPivot);

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x9aa4ac,
    metalness: 0.78,
    roughness: 0.28,
    transparent: true,
    opacity: 1,
  });

  // Door frame 4 bars forming a 250x200mm tempered glass viewing window
  const dTop = new THREE.Mesh(new THREE.BoxGeometry(0.61, 0.13, 0.022), frameMat);
  dTop.position.set(0.305, 0.195, 0);
  doorPivot.add(dTop);
  const dBot = new THREE.Mesh(new THREE.BoxGeometry(0.61, 0.13, 0.022), frameMat);
  dBot.position.set(0.305, -0.195, 0);
  doorPivot.add(dBot);
  const dLeft = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.26, 0.022), frameMat);
  dLeft.position.set(0.085, 0, 0);
  doorPivot.add(dLeft);
  const dRight = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.26, 0.022), frameMat);
  dRight.position.set(0.525, 0, 0);
  doorPivot.add(dRight);

  // Door handle
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.14, 0.024), darkTrimMat);
  handle.position.set(0.575, 0, 0.018);
  doorPivot.add(handle);

  // 6mm UV-filtering Heat-Resistant Tempered Glass
  const doorGlass = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.26, 0.008), glassMat);
  doorGlass.position.set(0.305, 0, 0);
  doorGlass.renderOrder = 2;
  registerComponent(doorGlass, 'enclosure');
  doorPivot.add(doorGlass);

  // Dimension guide lines (610mm W × 790mm H × 550mm D) matching Screenshot 6810
  const dimensionsGroup = new THREE.Group();
  dimensionsGroup.visible = false;
  const lineMat = new THREE.LineBasicMaterial({ color: 0x4ad6c5 });

  const addDimLine = (a: THREE.Vector3, b: THREE.Vector3, label: string, offset: THREE.Vector3) => {
    const geo = new THREE.BufferGeometry().setFromPoints([a, b]);
    const line = new THREE.Line(geo, lineMat);
    dimensionsGroup.add(line);
    // End ticks
    const tickA = new THREE.BufferGeometry().setFromPoints([
      a.clone().add(new THREE.Vector3(0, -0.02, 0)),
      a.clone().add(new THREE.Vector3(0, 0.02, 0)),
    ]);
    const tickB = new THREE.BufferGeometry().setFromPoints([
      b.clone().add(new THREE.Vector3(0, -0.02, 0)),
      b.clone().add(new THREE.Vector3(0, 0.02, 0)),
    ]);
    dimensionsGroup.add(new THREE.Line(tickA, lineMat));
    dimensionsGroup.add(new THREE.Line(tickB, lineMat));

    const sprite = makeDimensionLabelSprite(label);
    sprite.position.copy(a.clone().lerp(b, 0.5).add(offset));
    dimensionsGroup.add(sprite);
  };

  addDimLine(
    new THREE.Vector3(-0.305, 1.31, 0.275),
    new THREE.Vector3(0.305, 1.31, 0.275),
    '610 mm (W)',
    new THREE.Vector3(0, 0.055, 0)
  );
  addDimLine(
    new THREE.Vector3(0.38, 0.44, 0.275),
    new THREE.Vector3(0.38, 1.23, 0.275),
    '790 mm (H)',
    new THREE.Vector3(0.11, 0, 0)
  );
  addDimLine(
    new THREE.Vector3(0.38, 0.44, -0.275),
    new THREE.Vector3(0.38, 0.44, 0.275),
    '550 mm (D)',
    new THREE.Vector3(0.10, -0.04, 0)
  );

  group.add(dimensionsGroup);

  let currentDoorAngle = 0;

  function setVisualMode(mode: CutawayMode, doorOpen: boolean, showDimensions: boolean, dt: number) {
    dimensionsGroup.visible = showDimensions;

    const targetDoor = doorOpen ? -1.42 : 0;
    currentDoorAngle += (targetDoor - currentDoorAngle) * Math.min(1, dt * 6);
    doorPivot.rotation.y = currentDoorAngle;

    const rightOpacity = mode === 'solid' ? 1 : mode === 'cutaway' ? 0.08 : 0.14;
    const outerOpacity = mode === 'xray' ? 0.16 : 1;
    const rockOpacity = mode === 'xray' ? 0.14 : mode === 'cutaway' ? 0.85 : 1;

    rightCutawayMat.opacity += (rightOpacity - rightCutawayMat.opacity) * Math.min(1, dt * 8);
    rightCutawayMat.depthWrite = rightCutawayMat.opacity > 0.6;
    rightRockwool.material.opacity = mode === 'cutaway' || mode === 'xray' ? 0.06 : 1;
    rightRockwool.material.depthWrite = rightRockwool.material.opacity > 0.6;
    rightInner.material.opacity = mode === 'cutaway' || mode === 'xray' ? 0.05 : 1;
    rightInner.material.depthWrite = rightInner.material.opacity > 0.6;

    outerAlMat.opacity += (outerOpacity - outerAlMat.opacity) * Math.min(1, dt * 8);
    outerAlMat.depthWrite = outerAlMat.opacity > 0.6;
    frontTopMat.opacity = outerAlMat.opacity;
    frontTopMat.depthWrite = outerAlMat.depthWrite;
    innerMirrorMat.opacity = mode === 'xray' ? 0.16 : 1;
    innerMirrorMat.depthWrite = mode !== 'xray';
    rockwoolMat.opacity = rockOpacity;
    frameMat.opacity = mode === 'xray' ? 0.35 : 1;
    frameMat.depthWrite = mode !== 'xray';
  }

  return { group, doorPivot, dimensionsGroup, setVisualMode };
}
