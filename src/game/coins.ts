import * as THREE from 'three';
import { TrackSystem } from './track';

export interface CoinSystem {
  group: THREE.Group;
  update: (
    carPos: THREE.Vector3,
    dt: number,
    elapsed: number,
    onCollect: (worldPos: THREE.Vector3) => void
  ) => void;
  dispose: () => void;
}

interface CoinItem {
  basePos: THREE.Vector3;
  phase: number;
  collected: boolean;
  respawnTimer: number;
}

const _dummy = new THREE.Object3D();
const _collectPos = new THREE.Vector3();

export function createFloatingCoins(track: TrackSystem): CoinSystem {
  const group = new THREE.Group();
  const coins: CoinItem[] = [];

  // 1. Place floating coin arcs along the coastal road
  const roadCoinCount = 46;
  for (let i = 0; i < roadCoinCount; i++) {
    const u = (i + 0.5) / roadCoinCount;
    const sample = track.getSampleByU(u);
    // Alternate gentle S-wave across road lanes so collecting lines feels rewarding
    const laneOffset = Math.sin(i * 0.65) * (track.roadHalfWidth * 0.52);
    const x = sample.position.x + sample.right.x * laneOffset;
    const z = sample.position.z + sample.right.z * laneOffset;
    const y = track.getGroundHeightAt(x, z) + 1.35;
    coins.push({
      basePos: new THREE.Vector3(x, y, z),
      phase: i * 0.45,
      collected: false,
      respawnTimer: 0,
    });
  }

  // 2. Ring of floating coins inside the Neon Drift Plaza
  const plazaX = 105;
  const plazaZ = 180;
  const plazaCoins = 12;
  for (let i = 0; i < plazaCoins; i++) {
    const ang = (i / plazaCoins) * Math.PI * 2;
    const r = 42;
    const x = plazaX + Math.cos(ang) * r;
    const z = plazaZ + Math.sin(ang) * r;
    const y = track.getGroundHeightAt(x, z) + 1.35;
    coins.push({
      basePos: new THREE.Vector3(x, y, z),
      phase: i * 0.52,
      collected: false,
      respawnTimer: 0,
    });
  }

  // 3. Bonus elevated jump coins floating right over the 4 Neon Stunt Ramps
  const rampCenters = [
    { x: 90, z: 120, yaw: Math.PI },
    { x: -130, z: 40, yaw: -Math.PI * 0.35 },
    { x: -145, z: -135, yaw: Math.PI * 0.75 },
    { x: 115, z: 245, yaw: 0 },
  ];
  rampCenters.forEach((r, idx) => {
    const sinY = Math.sin(r.yaw);
    const cosY = Math.cos(r.yaw);
    const x = r.x + sinY * 16;
    const z = r.z + cosY * 16;
    const y = track.getGroundHeightAt(r.x, r.z) + 6.8;
    coins.push({
      basePos: new THREE.Vector3(x, y, z),
      phase: idx * 0.8,
      collected: false,
      respawnTimer: 0,
    });
  });

  const totalCoins = coins.length;

  // Outer Golden Metallic Octagonal Coin Ring
  const outerGeo = new THREE.CylinderGeometry(0.95, 0.95, 0.24, 8);
  outerGeo.rotateX(Math.PI / 2);
  const outerMat = new THREE.MeshStandardMaterial({
    color: 0xffd54f,
    emissive: 0xff9f1c,
    emissiveIntensity: 0.45,
    metalness: 0.85,
    roughness: 0.18,
    flatShading: true,
  });
  const outerInst = new THREE.InstancedMesh(outerGeo, outerMat, totalCoins);
  outerInst.frustumCulled = false;

  // Inner Glowing Neon Core Disc (Alternating Cyan & Hot Pink)
  const coreGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.29, 8);
  coreGeo.rotateX(Math.PI / 2);
  const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const coreInst = new THREE.InstancedMesh(coreGeo, coreMat, totalCoins);
  coreInst.frustumCulled = false;

  const cCyan = new THREE.Color(0x00e5ff);
  const cPink = new THREE.Color(0xff1f8f);

  for (let i = 0; i < totalCoins; i++) {
    coreInst.setColorAt(i, i % 2 === 0 ? cCyan : cPink);
  }
  if (coreInst.instanceColor) coreInst.instanceColor.needsUpdate = true;

  group.add(outerInst, coreInst);

  return {
    group,
    update: (carPos, dt, elapsed, onCollect) => {
      for (let i = 0; i < totalCoins; i++) {
        const coin = coins[i];

        if (coin.collected) {
          coin.respawnTimer -= dt;
          if (coin.respawnTimer <= 0) {
            coin.collected = false;
          } else {
            _dummy.scale.set(0, 0, 0);
            _dummy.updateMatrix();
            outerInst.setMatrixAt(i, _dummy.matrix);
            coreInst.setMatrixAt(i, _dummy.matrix);
            continue;
          }
        }

        const bobY = Math.sin(elapsed * 3.2 + coin.phase) * 0.32;
        const cy = coin.basePos.y + bobY;

        // Generous arcade pickup radius
        const dx = carPos.x - coin.basePos.x;
        const dz = carPos.z - coin.basePos.z;
        const dy = carPos.y + 0.8 - cy;
        if (dx * dx + dz * dz < 3.4 * 3.4 && Math.abs(dy) < 2.8) {
          coin.collected = true;
          coin.respawnTimer = 18;
          _dummy.scale.set(0, 0, 0);
          _dummy.updateMatrix();
          outerInst.setMatrixAt(i, _dummy.matrix);
          coreInst.setMatrixAt(i, _dummy.matrix);
          _collectPos.set(coin.basePos.x, cy, coin.basePos.z);
          onCollect(_collectPos);
          continue;
        }

        _dummy.position.set(coin.basePos.x, cy, coin.basePos.z);
        _dummy.rotation.set(0, elapsed * 2.6 + coin.phase, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        outerInst.setMatrixAt(i, _dummy.matrix);
        coreInst.setMatrixAt(i, _dummy.matrix);
      }

      outerInst.instanceMatrix.needsUpdate = true;
      coreInst.instanceMatrix.needsUpdate = true;
    },
    dispose: () => {
      outerGeo.dispose();
      outerMat.dispose();
      coreGeo.dispose();
      coreMat.dispose();
    },
  };
}
