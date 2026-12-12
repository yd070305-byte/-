import * as THREE from 'three';
import { GameTextures } from './textures';

export interface TrackSample {
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  u: number; // 0..1 along closed spline
}

export interface ClosestTrackResult {
  sample: TrackSample;
  index: number;
  lateralOffset: number;
  distance: number;
}

interface RampDef {
  x: number;
  z: number;
  yaw: number;
  width: number;
  length: number;
  height: number;
}

export interface TrackSystem {
  group: THREE.Group;
  roadHalfWidth: number;
  worldRadius: number;
  totalLength: number;
  samples: TrackSample[];
  findClosestSample: (pos: THREE.Vector3, hintIndex?: number) => ClosestTrackResult;
  getSampleByU: (u: number) => TrackSample;
  getGroundHeightAt: (x: number, z: number) => number;
  getGroundNormalAt: (x: number, z: number, out: THREE.Vector3) => THREE.Vector3;
  isOnRoad: (x: number, z: number, hintIndex?: number) => boolean;
  update: (elapsed: number) => void;
  dispose: () => void;
}

const _up = new THREE.Vector3(0, 1, 0);
const _diff = new THREE.Vector3();

export function createCoastalTrack(textures: GameTextures): TrackSystem {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];

  const roadHalfWidth = 11.0; // Wide open 22m coastal highway with no side walls
  const curbWidth = 1.6;
  const worldRadius = 660;

  // Closed-loop coastal circuit control points
  const controlPoints = [
    new THREE.Vector3(0, 2.2, 220),
    new THREE.Vector3(0, 2.2, 40),
    new THREE.Vector3(-24, 2.5, -140),
    new THREE.Vector3(-115, 3.8, -270),
    new THREE.Vector3(-255, 5.2, -310),
    new THREE.Vector3(-375, 6.8, -220),
    new THREE.Vector3(-365, 8.2, -60),
    new THREE.Vector3(-255, 9.6, 60),
    new THREE.Vector3(-235, 8.2, 210),
    new THREE.Vector3(-330, 5.8, 340),
    new THREE.Vector3(-240, 3.8, 470),
    new THREE.Vector3(-70, 2.8, 490),
    new THREE.Vector3(70, 2.5, 410),
    new THREE.Vector3(48, 2.2, 310),
  ];

  const curve = new THREE.CatmullRomCurve3(controlPoints, true, 'catmullrom', 0.45);
  const totalLength = curve.getLength();
  const sampleCount = 600;
  const samples: TrackSample[] = [];

  for (let i = 0; i < sampleCount; i++) {
    const u = i / sampleCount;
    const position = curve.getPointAt(u);
    const tangent = curve.getTangentAt(u).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, _up).normalize();
    samples.push({ position, tangent, right, u });
  }

  // Fast coarse grid acceleration for min distance to road XZ
  function minDistToRoadXZ(x: number, z: number): { dist: number; roadY: number } {
    let minSq = Infinity;
    let bestIdx = 0;
    for (let i = 0; i < sampleCount; i += 4) {
      const p = samples[i].position;
      const dx = x - p.x;
      const dz = z - p.z;
      const sq = dx * dx + dz * dz;
      if (sq < minSq) {
        minSq = sq;
        bestIdx = i;
      }
    }
    // Refine locally around bestIdx
    for (let o = -4; o <= 4; o++) {
      const idx = (bestIdx + o + sampleCount) % sampleCount;
      const p = samples[idx].position;
      const dx = x - p.x;
      const dz = z - p.z;
      const sq = dx * dx + dz * dz;
      if (sq < minSq) {
        minSq = sq;
        bestIdx = idx;
      }
    }
    return { dist: Math.sqrt(minSq), roadY: samples[bestIdx].position.y };
  }

  // Neon Stunt Ramps placed in open free-roam zones
  const ramps: RampDef[] = [
    { x: 90, z: 120, yaw: Math.PI, width: 14, length: 24, height: 5.2 },
    { x: -130, z: 40, yaw: -Math.PI * 0.35, width: 14, length: 24, height: 5.5 },
    { x: -145, z: -135, yaw: Math.PI * 0.75, width: 14, length: 22, height: 4.8 },
    { x: 115, z: 245, yaw: 0, width: 16, length: 26, height: 5.8 },
  ];

  // Open Neon Drift Plaza center (wide flat tarmac beside the start straight)
  const plazaCenterX = 105;
  const plazaCenterZ = 180;
  const plazaRadius = 85;
  const plazaHeight = 2.0;

  function baseTerrainHeight(x: number, z: number): number {
    // Rolling coastal dunes/hills on inland areas, shallow drivable neon beach/lagoon flats near bay
    const wave1 = Math.sin(x * 0.011) * Math.cos(z * 0.012) * 5.2;
    const wave2 = Math.sin(x * 0.025 + z * 0.019) * 2.1;
    const inlandRise = THREE.MathUtils.smoothstep(x, -120, 260) * 9.5;
    const westCliff = THREE.MathUtils.smoothstep(-x, 240, 440) * 6.5;
    // Keep minimum >= 0.05 inside the island so the shallow bay & beaches are smoothly drivable everywhere
    const raw = 0.8 + inlandRise + westCliff + wave1 + wave2;
    return Math.max(0.05, raw);
  }

  function getGroundHeightAt(x: number, z: number): number {
    let h = baseTerrainHeight(x, z);

    // Blend smoothly into the open Neon Drift Plaza
    const pdx = x - plazaCenterX;
    const pdz = z - plazaCenterZ;
    const pDist = Math.hypot(pdx, pdz);
    if (pDist < plazaRadius + 24) {
      const t = 1 - THREE.MathUtils.smoothstep(pDist, plazaRadius - 6, plazaRadius + 24);
      h = THREE.MathUtils.lerp(h, plazaHeight, t);
    }

    // Blend smoothly onto the coastal racing highway so leaving/entering road has zero cliff drop
    const { dist, roadY } = minDistToRoadXZ(x, z);
    const flatEdge = roadHalfWidth + curbWidth;
    if (dist <= flatEdge) {
      h = roadY;
    } else if (dist < flatEdge + 18) {
      const t = THREE.MathUtils.smoothstep(dist, flatEdge, flatEdge + 18);
      h = THREE.MathUtils.lerp(roadY, h, t);
    }

    // Add Neon Stunt Ramps
    for (let i = 0; i < ramps.length; i++) {
      const r = ramps[i];
      const dx = x - r.x;
      const dz = z - r.z;
      const cosY = Math.cos(-r.yaw);
      const sinY = Math.sin(-r.yaw);
      const lx = dx * cosY - dz * sinY;
      const lz = dx * sinY + dz * cosY;

      if (Math.abs(lx) <= r.width * 0.5 && Math.abs(lz) <= r.length * 0.5) {
        const progress = (lz + r.length * 0.5) / r.length; // 0 at entry -> 1 at lip
        const rampH = h + Math.pow(progress, 1.35) * r.height;
        if (rampH > h) h = rampH;
      }
    }

    return h;
  }

  function getGroundNormalAt(x: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    const eps = 0.8;
    const hL = getGroundHeightAt(x - eps, z);
    const hR = getGroundHeightAt(x + eps, z);
    const hD = getGroundHeightAt(x, z - eps);
    const hU = getGroundHeightAt(x, z + eps);
    return out.set(hL - hR, 2 * eps, hD - hU).normalize();
  }

  // 1. Open Coastal Road Surface & Flush Rumble Curbs (No Side Walls!)
  const roadSegs = sampleCount;
  const roadPos: number[] = [];
  const roadUvs: number[] = [];
  const roadIndices: number[] = [];

  const curbPos: number[] = [];
  const curbUvs: number[] = [];
  const curbIndices: number[] = [];

  const uvTileLength = 16;

  for (let i = 0; i <= roadSegs; i++) {
    const idx = i % sampleCount;
    const s = samples[idx];
    const vCoord = (i / sampleCount) * (totalLength / uvTileLength);

    const leftEdge = s.position.clone().addScaledVector(s.right, -roadHalfWidth);
    const rightEdge = s.position.clone().addScaledVector(s.right, roadHalfWidth);

    roadPos.push(leftEdge.x, leftEdge.y + 0.03, leftEdge.z);
    roadPos.push(rightEdge.x, rightEdge.y + 0.03, rightEdge.z);
    roadUvs.push(0, vCoord, 1, vCoord);

    const lCurbOuter = s.position.clone().addScaledVector(s.right, -(roadHalfWidth + curbWidth));
    const rCurbOuter = s.position.clone().addScaledVector(s.right, roadHalfWidth + curbWidth);

    curbPos.push(
      lCurbOuter.x, lCurbOuter.y + 0.02, lCurbOuter.z,
      leftEdge.x, leftEdge.y + 0.035, leftEdge.z,
      rightEdge.x, rightEdge.y + 0.035, rightEdge.z,
      rCurbOuter.x, rCurbOuter.y + 0.02, rCurbOuter.z
    );
    const curbV = vCoord * 2.2;
    curbUvs.push(0, curbV, 1, curbV, 0, curbV, 1, curbV);

    if (i < roadSegs) {
      const rBase = i * 2;
      roadIndices.push(rBase, rBase + 2, rBase + 1);
      roadIndices.push(rBase + 1, rBase + 2, rBase + 3);

      const cBase = i * 4;
      curbIndices.push(cBase, cBase + 4, cBase + 1);
      curbIndices.push(cBase + 1, cBase + 4, cBase + 5);
      curbIndices.push(cBase + 2, cBase + 6, cBase + 3);
      curbIndices.push(cBase + 3, cBase + 6, cBase + 7);
    }
  }

  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadPos, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2));
  roadGeo.setIndex(roadIndices);
  roadGeo.computeVertexNormals();

  const roadMat = new THREE.MeshStandardMaterial({
    map: textures.road,
    roughness: 0.7,
    metalness: 0.08,
  });
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);
  disposables.push(roadGeo, roadMat);

  const curbGeo = new THREE.BufferGeometry();
  curbGeo.setAttribute('position', new THREE.Float32BufferAttribute(curbPos, 3));
  curbGeo.setAttribute('uv', new THREE.Float32BufferAttribute(curbUvs, 2));
  curbGeo.setIndex(curbIndices);
  curbGeo.computeVertexNormals();

  const curbMat = new THREE.MeshStandardMaterial({
    map: textures.curb,
    roughness: 0.6,
    metalness: 0.1,
  });
  const curbMesh = new THREE.Mesh(curbGeo, curbMat);
  curbMesh.receiveShadow = true;
  group.add(curbMesh);
  disposables.push(curbGeo, curbMat);

  // 2. Vast Free-Roam Coastal Island Terrain (Beaches, Dunes, Shallow Synth Lagoon Flats)
  const terrainSize = 1520;
  const terrainSegs = 110;
  const terrainGeo = new THREE.PlaneGeometry(terrainSize, terrainSize, terrainSegs, terrainSegs);
  terrainGeo.rotateX(-Math.PI / 2);
  const tPos = terrainGeo.attributes.position;
  const tColors = new Float32Array(tPos.count * 3);

  const colLagoon = new THREE.Color(0x16195a); // Shallow glowing retro bay floor
  const colBeach = new THREE.Color(0x3e2463);  // Twilight purple beach
  const colHill = new THREE.Color(0x5d2172);   // Sunset magenta dune
  const colRidge = new THREE.Color(0x882479);  // Warm coral-pink ridge
  const tmpCol = new THREE.Color();

  for (let i = 0; i < tPos.count; i++) {
    const x = tPos.getX(i) - 100;
    const z = tPos.getZ(i) + 100;
    tPos.setX(i, x);
    tPos.setZ(i, z);

    // Terrain stays seamlessly beneath the road surface (-0.06 near centerline)
    const { dist, roadY } = minDistToRoadXZ(x, z);
    let h = baseTerrainHeight(x, z);

    const pdx = x - plazaCenterX;
    const pdz = z - plazaCenterZ;
    const pDist = Math.hypot(pdx, pdz);
    if (pDist < plazaRadius + 24) {
      const t = 1 - THREE.MathUtils.smoothstep(pDist, plazaRadius - 6, plazaRadius + 24);
      h = THREE.MathUtils.lerp(h, plazaHeight - 0.05, t);
    }

    const flatEdge = roadHalfWidth + curbWidth;
    if (dist <= flatEdge) {
      h = roadY - 0.06;
    } else if (dist < flatEdge + 18) {
      const t = THREE.MathUtils.smoothstep(dist, flatEdge, flatEdge + 18);
      h = THREE.MathUtils.lerp(roadY - 0.06, h, t);
    }

    tPos.setY(i, h);

    if (h < 1.0) tmpCol.copy(colLagoon);
    else if (h < 4.5) tmpCol.copy(colBeach);
    else if (h < 10.0) tmpCol.copy(colHill);
    else tmpCol.copy(colRidge);

    tColors[i * 3] = tmpCol.r;
    tColors[i * 3 + 1] = tmpCol.g;
    tColors[i * 3 + 2] = tmpCol.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(tColors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.08,
    flatShading: true,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);
  disposables.push(terrainGeo, terrainMat);

  // 3. Open Neon Drift Plaza Deck (Synth-Grid Tarmac for Donuts & Free Driving)
  const plazaGeo = new THREE.CircleGeometry(plazaRadius, 36);
  plazaGeo.rotateX(-Math.PI / 2);
  const plazaTex = textures.ocean.clone();
  plazaTex.needsUpdate = true;
  plazaTex.repeat.set(14, 14);
  const plazaMat = new THREE.MeshStandardMaterial({
    map: plazaTex,
    color: 0xd8b4fe,
    roughness: 0.35,
    metalness: 0.45,
    emissive: 0x1a0b3a,
    emissiveIntensity: 0.4,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const plazaMesh = new THREE.Mesh(plazaGeo, plazaMat);
  plazaMesh.position.set(plazaCenterX, plazaHeight + 0.02, plazaCenterZ);
  plazaMesh.receiveShadow = true;
  group.add(plazaMesh);
  disposables.push(plazaGeo, plazaMat, plazaTex);

  // 4. Shimmering Outer Retro Ocean Surface
  const oceanGeo = new THREE.PlaneGeometry(3400, 3400, 1, 1);
  oceanGeo.rotateX(-Math.PI / 2);
  textures.ocean.repeat.set(95, 95);
  const oceanMat = new THREE.MeshStandardMaterial({
    map: textures.ocean,
    roughness: 0.2,
    metalness: 0.65,
    emissive: 0x100838,
    emissiveIntensity: 0.35,
  });
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
  oceanMesh.position.set(-100, -0.15, 100);
  group.add(oceanMesh);
  disposables.push(oceanGeo, oceanMat);

  // 5. Neon Stunt Launch Ramps (Physical Meshes Matching getGroundHeightAt)
  const rampMat = new THREE.MeshStandardMaterial({
    color: 0x1e1340,
    roughness: 0.45,
    metalness: 0.35,
    flatShading: true,
  });
  const rampGlowCyan = new THREE.MeshBasicMaterial({ color: 0x00e5ff });
  const rampGlowPink = new THREE.MeshBasicMaterial({ color: 0xff1f8f });
  disposables.push(rampMat, rampGlowCyan, rampGlowPink);

  ramps.forEach((r, rIdx) => {
    const baseY = baseTerrainHeight(r.x, r.z);
    const segs = 10;
    const rGeo = new THREE.BoxGeometry(r.width, 0.4, r.length, 1, 1, segs);
    const posAttr = rGeo.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      const vz = posAttr.getZ(i);
      const progress = (vz + r.length * 0.5) / r.length;
      const lift = Math.pow(Math.max(0, progress), 1.35) * r.height;
      posAttr.setY(i, posAttr.getY(i) + lift);
    }
    rGeo.computeVertexNormals();

    const rampGroup = new THREE.Group();
    rampGroup.position.set(r.x, baseY, r.z);
    rampGroup.rotation.y = r.yaw;

    const rMesh = new THREE.Mesh(rGeo, rampMat);
    rampGroup.add(rMesh);

    const lipGeo = new THREE.BoxGeometry(r.width, 0.3, 0.5);
    const lip = new THREE.Mesh(lipGeo, rIdx % 2 === 0 ? rampGlowCyan : rampGlowPink);
    lip.position.set(0, r.height + 0.12, r.length * 0.5);
    rampGroup.add(lip);

    group.add(rampGroup);
    disposables.push(rGeo, lipGeo);
  });

  // 6. Start / Finish Gantry ("NEON SLIDE") at u = 0
  const startSample = samples[0];
  const gantry = new THREE.Group();
  gantry.position.copy(startSample.position);
  gantry.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), startSample.tangent);

  const silverMat = new THREE.MeshStandardMaterial({
    color: 0xd6dce5,
    metalness: 0.85,
    roughness: 0.22,
  });
  const neonPinkMat = new THREE.MeshStandardMaterial({
    color: 0xff1f8f,
    emissive: 0xff1f8f,
    emissiveIntensity: 1.4,
    roughness: 0.3,
  });
  const neonCyanMat = new THREE.MeshStandardMaterial({
    color: 0x00e5ff,
    emissive: 0x00e5ff,
    emissiveIntensity: 1.4,
    roughness: 0.3,
  });

  const pillarGeo = new THREE.BoxGeometry(1.1, 9.2, 1.1);
  const leftPillar = new THREE.Mesh(pillarGeo, silverMat);
  leftPillar.position.set(-(roadHalfWidth + 2.2), 4.6, 0);
  const rightPillar = new THREE.Mesh(pillarGeo, silverMat);
  rightPillar.position.set(roadHalfWidth + 2.2, 4.6, 0);
  gantry.add(leftPillar, rightPillar);

  const spanWidth = (roadHalfWidth + 2.8) * 2;
  const headerGeo = new THREE.BoxGeometry(spanWidth, 2.8, 1.3);
  const headerMesh = new THREE.Mesh(headerGeo, silverMat);
  headerMesh.position.set(0, 8.2, 0);
  gantry.add(headerMesh);

  const bannerGeo = new THREE.PlaneGeometry(spanWidth - 1.2, 2.4);
  const bannerMat = new THREE.MeshBasicMaterial({ map: textures.finishBanner });
  const frontBanner = new THREE.Mesh(bannerGeo, bannerMat);
  frontBanner.position.set(0, 8.2, -0.68);
  frontBanner.rotation.y = Math.PI;
  const backBanner = new THREE.Mesh(bannerGeo, bannerMat);
  backBanner.position.set(0, 8.2, 0.68);
  gantry.add(frontBanner, backBanner);

  const lineGeo = new THREE.PlaneGeometry(roadHalfWidth * 2 - 0.5, 2.4);
  lineGeo.rotateX(-Math.PI / 2);
  const lineMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const finishLine = new THREE.Mesh(lineGeo, lineMat);
  finishLine.position.set(0, 0.05, 0);
  gantry.add(finishLine);

  group.add(gantry);
  disposables.push(
    silverMat,
    neonPinkMat,
    neonCyanMat,
    pillarGeo,
    headerGeo,
    bannerGeo,
    bannerMat,
    lineGeo,
    lineMat
  );

  // 7. Sector Neon Arches along the Circuit
  const archIndices = [95, 200, 320, 430, 520];
  const archPillarGeo = new THREE.BoxGeometry(0.55, 7.6, 0.55);
  const archTopGeo = new THREE.BoxGeometry((roadHalfWidth + 2.3) * 2, 0.6, 0.7);
  disposables.push(archPillarGeo, archTopGeo);

  archIndices.forEach((idx, aIdx) => {
    const s = samples[idx % sampleCount];
    const arch = new THREE.Group();
    arch.position.copy(s.position);
    arch.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), s.tangent);

    const glowMat = aIdx % 2 === 0 ? neonCyanMat : neonPinkMat;
    const pL = new THREE.Mesh(archPillarGeo, silverMat);
    pL.position.set(-(roadHalfWidth + 2.1), 3.8, 0);
    const pR = new THREE.Mesh(archPillarGeo, silverMat);
    pR.position.set(roadHalfWidth + 2.1, 3.8, 0);
    const top = new THREE.Mesh(archTopGeo, glowMat);
    top.position.set(0, 7.6, 0);

    arch.add(pL, pR, top);
    group.add(arch);
  });

  // 8. Instanced Roadside Light Poles (Placed Well Clear Outside Curbs)
  const poleCount = 54;
  const polePostGeo = new THREE.CylinderGeometry(0.11, 0.16, 6.2, 6);
  polePostGeo.translate(0, 3.1, 0);
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    metalness: 0.85,
    roughness: 0.25,
  });
  const poleInst = new THREE.InstancedMesh(polePostGeo, poleMat, poleCount);

  const lampGeo = new THREE.BoxGeometry(1.3, 0.25, 0.45);
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const lampInst = new THREE.InstancedMesh(lampGeo, lampMat, poleCount);

  const dummy = new THREE.Object3D();
  const cCyan = new THREE.Color(0x00e5ff);
  const cPink = new THREE.Color(0xff1f8f);

  for (let i = 0; i < poleCount; i++) {
    const idx = Math.floor((i / poleCount) * sampleCount);
    const s = samples[idx];
    const side = i % 2 === 0 ? 1 : -1;
    const offset = roadHalfWidth + curbWidth + 2.4;

    const px = s.position.x + s.right.x * side * offset;
    const pz = s.position.z + s.right.z * side * offset;
    const py = getGroundHeightAt(px, pz);

    dummy.position.set(px, py, pz);
    dummy.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), s.tangent);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(i, dummy.matrix);

    dummy.position.y += 6.1;
    dummy.position.addScaledVector(s.right, -side * 0.65);
    dummy.updateMatrix();
    lampInst.setMatrixAt(i, dummy.matrix);
    lampInst.setColorAt(i, i % 2 === 0 ? cCyan : cPink);
  }
  poleInst.instanceMatrix.needsUpdate = true;
  lampInst.instanceMatrix.needsUpdate = true;
  if (lampInst.instanceColor) lampInst.instanceColor.needsUpdate = true;
  poleInst.computeBoundingSphere();
  lampInst.computeBoundingSphere();
  group.add(poleInst, lampInst);
  disposables.push(polePostGeo, poleMat, lampGeo, lampMat);

  // 9. Instanced Low-Poly Retro Palm Trees (Grounded to Terrain Height)
  const palmPositions: { pos: THREE.Vector3; rot: number; scale: number }[] = [];
  for (let i = 0; i < sampleCount; i += 8) {
    const s = samples[i];
    const side = (i / 8) % 2 === 0 ? 1 : -1;
    const distFromCenter = roadHalfWidth + 10 + ((i * 17) % 16);
    const px = s.position.x + s.right.x * side * distFromCenter;
    const pz = s.position.z + s.right.z * side * distFromCenter;
    const { dist } = minDistToRoadXZ(px, pz);
    const pDist = Math.hypot(px - plazaCenterX, pz - plazaCenterZ);
    if (dist > roadHalfWidth + 6.5 && pDist > plazaRadius + 4) {
      palmPositions.push({
        pos: new THREE.Vector3(px, getGroundHeightAt(px, pz), pz),
        rot: (i * 1.7) % (Math.PI * 2),
        scale: 0.85 + ((i * 29) % 30) / 100,
      });
    }
  }

  if (palmPositions.length > 0) {
    const trunkGeo = new THREE.CylinderGeometry(0.22, 0.42, 8.5, 6);
    trunkGeo.translate(0, 4.25, 0);
    trunkGeo.rotateZ(0.08);
    const trunkMat = new THREE.MeshStandardMaterial({
      map: textures.palmBark,
      roughness: 0.85,
      flatShading: true,
    });
    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, palmPositions.length);

    const frondGeo = new THREE.ConeGeometry(3.6, 1.5, 7, 1);
    frondGeo.scale(1, 0.55, 1);
    frondGeo.translate(-0.65, 8.6, 0);
    const frondMat = new THREE.MeshStandardMaterial({
      color: 0x0fd9b8,
      emissive: 0x072b47,
      emissiveIntensity: 0.35,
      roughness: 0.65,
      flatShading: true,
    });
    const frondInst = new THREE.InstancedMesh(frondGeo, frondMat, palmPositions.length);

    const tintA = new THREE.Color(0x00e5c3);
    const tintB = new THREE.Color(0x38bdf8);
    const tintC = new THREE.Color(0xd946ef);

    palmPositions.forEach((p, idx) => {
      dummy.position.copy(p.pos);
      dummy.rotation.set(0, p.rot, 0);
      dummy.scale.setScalar(p.scale);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(idx, dummy.matrix);
      frondInst.setMatrixAt(idx, dummy.matrix);
      frondInst.setColorAt(idx, idx % 5 === 0 ? tintC : idx % 2 === 0 ? tintA : tintB);
    });

    trunkInst.instanceMatrix.needsUpdate = true;
    frondInst.instanceMatrix.needsUpdate = true;
    if (frondInst.instanceColor) frondInst.instanceColor.needsUpdate = true;
    trunkInst.computeBoundingSphere();
    frondInst.computeBoundingSphere();
    group.add(trunkInst, frondInst);
    disposables.push(trunkGeo, trunkMat, frondGeo, frondMat);
  }

  // 10. Distant Retro Coastal Skyline Silhouettes & Neon Monoliths across the Bay
  const skylineCount = 34;
  const bldgGeo = new THREE.BoxGeometry(1, 1, 1);
  bldgGeo.translate(0, 0.5, 0);
  const bldgMat = new THREE.MeshStandardMaterial({
    color: 0x160a33,
    emissive: 0x2a0f5e,
    emissiveIntensity: 0.45,
    roughness: 0.5,
    metalness: 0.4,
  });
  const bldgInst = new THREE.InstancedMesh(bldgGeo, bldgMat, skylineCount);
  const trimGeo = new THREE.BoxGeometry(1.02, 0.08, 1.02);
  const trimMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const trimInst = new THREE.InstancedMesh(trimGeo, trimMat, skylineCount);

  for (let i = 0; i < skylineCount; i++) {
    const angle = -Math.PI * 0.85 + (i / skylineCount) * Math.PI * 0.9;
    const dist = 760 + (i % 4) * 65;
    const bx = Math.cos(angle) * dist - 140;
    const bz = Math.sin(angle) * dist + 40;
    const bw = 24 + (i % 5) * 9;
    const bh = 42 + ((i * 23) % 100);

    dummy.position.set(bx, -2, bz);
    dummy.rotation.set(0, angle * 0.4, 0);
    dummy.scale.set(bw, bh, bw * 0.85);
    dummy.updateMatrix();
    bldgInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(bx, bh - 6, bz);
    dummy.scale.set(bw * 1.01, 2.4, bw * 0.86);
    dummy.updateMatrix();
    trimInst.setMatrixAt(i, dummy.matrix);
    trimInst.setColorAt(i, i % 2 === 0 ? cPink : cCyan);
  }
  bldgInst.instanceMatrix.needsUpdate = true;
  trimInst.instanceMatrix.needsUpdate = true;
  if (trimInst.instanceColor) trimInst.instanceColor.needsUpdate = true;
  bldgInst.computeBoundingSphere();
  trimInst.computeBoundingSphere();
  group.add(bldgInst, trimInst);
  disposables.push(bldgGeo, bldgMat, trimGeo, trimMat);

  function findClosestSample(pos: THREE.Vector3, hintIndex?: number): ClosestTrackResult {
    let bestIdx = 0;
    let bestDistSq = Infinity;

    if (hintIndex !== undefined) {
      const windowRadius = 28;
      for (let offset = -windowRadius; offset <= windowRadius; offset++) {
        const idx = (hintIndex + offset + sampleCount) % sampleCount;
        _diff.subVectors(pos, samples[idx].position);
        const sq = _diff.x * _diff.x + _diff.z * _diff.z;
        if (sq < bestDistSq) {
          bestDistSq = sq;
          bestIdx = idx;
        }
      }
      if (bestDistSq > 45 * 45) {
        bestDistSq = Infinity;
        for (let i = 0; i < sampleCount; i++) {
          _diff.subVectors(pos, samples[i].position);
          const sq = _diff.x * _diff.x + _diff.z * _diff.z;
          if (sq < bestDistSq) {
            bestDistSq = sq;
            bestIdx = i;
          }
        }
      }
    } else {
      for (let i = 0; i < sampleCount; i++) {
        _diff.subVectors(pos, samples[i].position);
        const sq = _diff.x * _diff.x + _diff.z * _diff.z;
        if (sq < bestDistSq) {
          bestDistSq = sq;
          bestIdx = i;
        }
      }
    }

    const sample = samples[bestIdx];
    _diff.subVectors(pos, sample.position);
    const lateralOffset = _diff.x * sample.right.x + _diff.z * sample.right.z;

    return {
      sample,
      index: bestIdx,
      lateralOffset,
      distance: Math.sqrt(bestDistSq),
    };
  }

  function getSampleByU(u: number): TrackSample {
    const norm = ((u % 1) + 1) % 1;
    const idx = Math.floor(norm * sampleCount) % sampleCount;
    return samples[idx];
  }

  function isOnRoad(x: number, z: number, hintIndex?: number): boolean {
    const tmp = _diff.set(x, 0, z);
    const res = findClosestSample(tmp, hintIndex);
    return Math.abs(res.lateralOffset) <= roadHalfWidth + curbWidth;
  }

  return {
    group,
    roadHalfWidth,
    worldRadius,
    totalLength,
    samples,
    findClosestSample,
    getSampleByU,
    getGroundHeightAt,
    getGroundNormalAt,
    isOnRoad,
    update: (elapsed: number) => {
      textures.ocean.offset.x = (elapsed * 0.018) % 1;
      textures.ocean.offset.y = (elapsed * 0.024) % 1;
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
