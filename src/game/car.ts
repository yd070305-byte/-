import * as THREE from 'three';
import { createDriverCharacter, DriverCharacterParts } from './driver';
import { GameTextures } from './textures';
import { TrackSystem } from './track';
import { DriverSkinConfig, InputState } from './types';

export interface CarModelParts {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  driver: DriverCharacterParts;
  steeringWheel: THREE.Group;
  wheelSpinGroups: THREE.Group[]; // [FL, FR, RL, RR]
  frontSteerPivots: THREE.Group[]; // [FL, FR]
  brakeGlowMat: THREE.MeshBasicMaterial;
  nitroFlames: THREE.Mesh[];
  underglowMat: THREE.MeshBasicMaterial;
  cockpitAnchor: THREE.Object3D;
  cockpitLookAnchor: THREE.Object3D;
  applySkin: (skin: DriverSkinConfig) => void;
  dispose: () => void;
}

export interface CarPhysicsState {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  yaw: number;
  yawRate: number;
  steerAngle: number;
  pitch: number;
  roll: number;
  bodyPitch: number;
  bodyRoll: number;
  wheelRotation: number;
  nitro: number;
  nitroLatched: boolean;
  isBoosting: boolean;
  isDrifting: boolean;
  driftIntensity: number;
  speed: number;
  speedKmh: number;
  gear: string;
  wallHit: number; // 0..1 impulse for audio/sparks
  trackHintIndex: number;
  lastU: number;
  lap: number;
  lapTimeMs: number;
  bestLapMs: number | null;
  wrongWay: boolean;
  isAirborne: boolean;
  prevGroundY: number;
}

const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _groundNormal = new THREE.Vector3(0, 1, 0);
const _targetQuat = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

export function createSportsCarModel(
  textures: GameTextures,
  isSoftwareGl: boolean
): CarModelParts {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const disposables: { dispose: () => void }[] = [];

  // Materials — Y2K Electric Blue, Silver, Hot Pink & Deep Purple accents
  const primaryPaintMat = new THREE.MeshPhysicalMaterial({
    color: 0x0088ff,
    metalness: 0.72,
    roughness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    flatShading: true,
  });

  const silverTrimMat = new THREE.MeshStandardMaterial({
    color: 0xdce3ee,
    metalness: 0.88,
    roughness: 0.2,
    flatShading: true,
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x181326,
    metalness: 0.25,
    roughness: 0.72,
    flatShading: true,
  });

  const pinkAccentMat = new THREE.MeshStandardMaterial({
    color: 0xff1f8f,
    emissive: 0xff1f8f,
    emissiveIntensity: 0.65,
    metalness: 0.35,
    roughness: 0.28,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x8be9fd,
    metalness: 0.1,
    roughness: 0.08,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const headlightMat = new THREE.MeshBasicMaterial({ color: 0x9bf6ff });
  const brakeGlowMat = new THREE.MeshBasicMaterial({ color: 0xff1f8f });

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x15131c,
    roughness: 0.88,
    metalness: 0.08,
    flatShading: true,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.92,
    roughness: 0.18,
    flatShading: true,
  });

  disposables.push(
    primaryPaintMat,
    silverTrimMat,
    carbonMat,
    pinkAccentMat,
    glassMat,
    headlightMat,
    brakeGlowMat,
    tireMat,
    rimMat
  );

  // 1. Primary Sculpted Wedge Chassis (Extruded Side Profile along Z)
  const hullShape = new THREE.Shape();
  // X in shape = Z along car (-2.25 rear -> +2.3 front), Y in shape = height
  hullShape.moveTo(-2.22, 0.26);
  hullShape.lineTo(2.28, 0.24);  // Undertray
  hullShape.lineTo(2.35, 0.44);  // Low front splitter lip
  hullShape.lineTo(1.75, 0.66);  // Hood nose slope
  hullShape.lineTo(0.75, 0.80);  // Cowl base
  hullShape.lineTo(0.15, 0.82);  // Cabin beltline
  hullShape.lineTo(-1.35, 0.90); // Rear deck rising slightly
  hullShape.lineTo(-2.18, 0.88); // Tail deck
  hullShape.lineTo(-2.26, 0.50); // Rear diffuser
  hullShape.closePath();

  const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 1.84,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 1,
  });
  // Rotate so shape X -> world Z and extrude depth -> world X centered
  hullGeo.translate(0, 0, -0.92);
  hullGeo.rotateY(-Math.PI / 2);
  hullGeo.computeVertexNormals();

  const hullMesh = new THREE.Mesh(hullGeo, primaryPaintMat);
  hullMesh.castShadow = !isSoftwareGl;
  hullMesh.receiveShadow = true;
  bodyGroup.add(hullMesh);
  disposables.push(hullGeo);

  // 2. Sculpted Silver Side Skirts & Front Chin Splitter
  const splitterGeo = new THREE.BoxGeometry(1.96, 0.1, 0.48);
  const splitter = new THREE.Mesh(splitterGeo, silverTrimMat);
  splitter.position.set(0, 0.23, 2.16);
  bodyGroup.add(splitter);

  const skirtGeo = new THREE.BoxGeometry(2.04, 0.14, 2.35);
  const skirts = new THREE.Mesh(skirtGeo, carbonMat);
  skirts.position.set(0, 0.22, 0.02);
  bodyGroup.add(skirts);

  // Hot pink Y2K racing stripe down hood and rear deck
  const stripeGeo = new THREE.BoxGeometry(0.32, 0.025, 1.55);
  const hoodStripe = new THREE.Mesh(stripeGeo, pinkAccentMat);
  hoodStripe.position.set(0, 0.74, 1.48);
  hoodStripe.rotation.x = 0.135;
  bodyGroup.add(hoodStripe);

  const rearStripeGeo = new THREE.BoxGeometry(0.32, 0.025, 0.82);
  const rearStripe = new THREE.Mesh(rearStripeGeo, pinkAccentMat);
  rearStripe.position.set(0, 0.91, -1.78);
  bodyGroup.add(rearStripe);

  disposables.push(splitterGeo, skirtGeo, stripeGeo, rearStripeGeo);

  // 3. Sculpted Open-Targa Roadster Canopy Frame (Shows driver clearly in 3rd-person & clean framing in 1st-person)
  const rollHoopGeo = new THREE.BoxGeometry(1.28, 0.08, 0.14);
  const rollHoop = new THREE.Mesh(rollHoopGeo, silverTrimMat);
  rollHoop.position.set(0, 1.24, -0.58);
  rollHoop.castShadow = !isSoftwareGl;
  bodyGroup.add(rollHoop);

  const browGeo = new THREE.BoxGeometry(1.24, 0.06, 0.14);
  const browBar = new THREE.Mesh(browGeo, carbonMat);
  browBar.position.set(0, 1.24, 0.24);
  bodyGroup.add(browBar);

  const pillarGeo = new THREE.BoxGeometry(0.08, 0.56, 0.09);
  const aPillarL = new THREE.Mesh(pillarGeo, carbonMat);
  aPillarL.position.set(0.60, 1.03, 0.44);
  aPillarL.rotation.x = -0.68;
  aPillarL.rotation.z = 0.12;

  const aPillarR = new THREE.Mesh(pillarGeo, carbonMat);
  aPillarR.position.set(-0.60, 1.03, 0.44);
  aPillarR.rotation.x = -0.68;
  aPillarR.rotation.z = -0.12;

  const cPillarGeo = new THREE.BoxGeometry(0.11, 0.5, 0.78);
  const cPillarL = new THREE.Mesh(cPillarGeo, primaryPaintMat);
  cPillarL.position.set(0.62, 1.02, -0.98);
  cPillarL.rotation.x = 0.48;
  const cPillarR = new THREE.Mesh(cPillarGeo, primaryPaintMat);
  cPillarR.position.set(-0.62, 1.02, -0.98);
  cPillarR.rotation.x = 0.48;

  bodyGroup.add(aPillarL, aPillarR, cPillarL, cPillarR);

  // Tinted Low-Profile Windshield
  const windshieldGeo = new THREE.PlaneGeometry(1.18, 0.72);
  const windshield = new THREE.Mesh(windshieldGeo, glassMat);
  windshield.position.set(0, 1.05, 0.45);
  windshield.rotation.x = -0.92;
  windshield.renderOrder = 4;
  bodyGroup.add(windshield);

  disposables.push(rollHoopGeo, browGeo, pillarGeo, cPillarGeo, windshieldGeo);

  // 4. Detailed Cockpit Interior (Dashboard + Illuminated Cluster + Rotating Steering Wheel)
  const dashBodyGeo = new THREE.BoxGeometry(1.26, 0.24, 0.36);
  const dashBody = new THREE.Mesh(dashBodyGeo, carbonMat);
  dashBody.position.set(0, 0.84, 0.62);
  bodyGroup.add(dashBody);

  const dashScreenGeo = new THREE.PlaneGeometry(0.46, 0.13);
  const dashScreenMat = new THREE.MeshBasicMaterial({ map: textures.dashboard });
  const dashScreen = new THREE.Mesh(dashScreenGeo, dashScreenMat);
  dashScreen.position.set(0, 0.90, 0.435);
  dashScreen.rotation.y = Math.PI; // Faces backward toward driver (-Z)
  dashScreen.rotation.x = 0.18;
  bodyGroup.add(dashScreen);

  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(0, 0.87, 0.36);
  steeringWheel.rotation.x = -0.28;

  const wheelRimGeo = new THREE.TorusGeometry(0.145, 0.02, 6, 12);
  const wheelRim = new THREE.Mesh(wheelRimGeo, carbonMat);
  const wheelHubGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.04, 8);
  wheelHubGeo.rotateX(Math.PI / 2);
  const wheelHub = new THREE.Mesh(wheelHubGeo, silverTrimMat);
  const spokeGeo = new THREE.BoxGeometry(0.26, 0.025, 0.015);
  const spoke = new THREE.Mesh(spokeGeo, silverTrimMat);
  const topMarkerGeo = new THREE.BoxGeometry(0.03, 0.03, 0.045);
  const topMarker = new THREE.Mesh(topMarkerGeo, pinkAccentMat);
  topMarker.position.set(0, 0.145, 0);

  steeringWheel.add(wheelRim, wheelHub, spoke, topMarker);
  bodyGroup.add(steeringWheel);

  disposables.push(
    dashBodyGeo,
    dashScreenGeo,
    dashScreenMat,
    wheelRimGeo,
    wheelHubGeo,
    spokeGeo,
    topMarkerGeo
  );

  // 5. Rear GT Wing / Spoiler
  const wingStanchionGeo = new THREE.BoxGeometry(0.06, 0.36, 0.24);
  const stanchionL = new THREE.Mesh(wingStanchionGeo, carbonMat);
  stanchionL.position.set(0.56, 1.05, -2.02);
  const stanchionR = new THREE.Mesh(wingStanchionGeo, carbonMat);
  stanchionR.position.set(-0.56, 1.05, -2.02);

  const wingBladeGeo = new THREE.BoxGeometry(1.94, 0.055, 0.36);
  const wingBlade = new THREE.Mesh(wingBladeGeo, silverTrimMat);
  wingBlade.position.set(0, 1.24, -2.06);
  wingBlade.rotation.x = 0.12;
  wingBlade.castShadow = !isSoftwareGl;

  const wingEndplateGeo = new THREE.BoxGeometry(0.05, 0.22, 0.42);
  const endplateL = new THREE.Mesh(wingEndplateGeo, pinkAccentMat);
  endplateL.position.set(0.97, 1.23, -2.06);
  const endplateR = new THREE.Mesh(wingEndplateGeo, pinkAccentMat);
  endplateR.position.set(-0.97, 1.23, -2.06);

  bodyGroup.add(stanchionL, stanchionR, wingBlade, endplateL, endplateR);
  disposables.push(wingStanchionGeo, wingBladeGeo, wingEndplateGeo);

  // 6. Headlights, Rear Neon Tail Bar, Dual Exhaust & Nitro Flames
  const hlGeo = new THREE.BoxGeometry(0.38, 0.1, 0.12);
  const hlL = new THREE.Mesh(hlGeo, headlightMat);
  hlL.position.set(0.68, 0.53, 2.26);
  const hlR = new THREE.Mesh(hlGeo, headlightMat);
  hlR.position.set(-0.68, 0.53, 2.26);
  bodyGroup.add(hlL, hlR);

  const tailBarGeo = new THREE.BoxGeometry(1.76, 0.12, 0.08);
  const tailBar = new THREE.Mesh(tailBarGeo, brakeGlowMat);
  tailBar.position.set(0, 0.72, -2.25);
  bodyGroup.add(tailBar);

  const exhaustGeo = new THREE.CylinderGeometry(0.085, 0.095, 0.22, 8);
  exhaustGeo.rotateX(Math.PI / 2);
  const exL = new THREE.Mesh(exhaustGeo, silverTrimMat);
  exL.position.set(0.46, 0.33, -2.26);
  const exR = new THREE.Mesh(exhaustGeo, silverTrimMat);
  exR.position.set(-0.46, 0.33, -2.26);
  bodyGroup.add(exL, exR);

  const flameGeo = new THREE.ConeGeometry(0.11, 0.85, 7);
  flameGeo.rotateX(-Math.PI / 2);
  flameGeo.translate(0, 0, -0.45);
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0x00e5ff,
    transparent: true,
    opacity: 0.9,
  });
  const flameL = new THREE.Mesh(flameGeo, flameMat);
  flameL.position.set(0.46, 0.33, -2.32);
  flameL.visible = false;
  const flameR = new THREE.Mesh(flameGeo, flameMat);
  flameR.position.set(-0.46, 0.33, -2.32);
  flameR.visible = false;
  bodyGroup.add(flameL, flameR);

  disposables.push(hlGeo, tailBarGeo, exhaustGeo, flameGeo, flameMat);

  // 7. Four Low-Poly Wheels (Front Steer Pivots + Spin Groups + Alloy Star Rims)
  const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  const hubCapGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.295, 6);
  hubCapGeo.rotateZ(Math.PI / 2);
  const hubBoltGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.31, 6);
  hubBoltGeo.rotateZ(Math.PI / 2);
  disposables.push(wheelGeo, hubCapGeo, hubBoltGeo);

  const wheelCoords: [number, number, number][] = [
    [0.92, 0.36, 1.38],   // FL
    [-0.92, 0.36, 1.38],  // FR
    [0.94, 0.36, -1.36],  // RL
    [-0.94, 0.36, -1.36], // RR
  ];

  const wheelSpinGroups: THREE.Group[] = [];
  const frontSteerPivots: THREE.Group[] = [];

  wheelCoords.forEach(([wx, wy, wz], idx) => {
    const steerPivot = new THREE.Group();
    steerPivot.position.set(wx, wy, wz);
    const spinGroup = new THREE.Group();
    steerPivot.add(spinGroup);

    const tire = new THREE.Mesh(wheelGeo, tireMat);
    tire.castShadow = !isSoftwareGl;
    const rim = new THREE.Mesh(hubCapGeo, rimMat);
    const bolt = new THREE.Mesh(hubBoltGeo, pinkAccentMat);
    spinGroup.add(tire, rim, bolt);

    root.add(steerPivot);
    wheelSpinGroups.push(spinGroup);
    if (idx < 2) frontSteerPivots.push(steerPivot);
  });

  // 8. Grounded Contact Shadow & Electric Blue Neon Underglow
  const shadowGeo = new THREE.PlaneGeometry(2.8, 5.2);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.set(0, 0.025, 0);
  root.add(contactShadow);

  const underglowGeo = new THREE.PlaneGeometry(2.15, 4.4);
  underglowGeo.rotateX(-Math.PI / 2);
  const underglowMat = new THREE.MeshBasicMaterial({
    color: 0x00e5ff,
    transparent: true,
    opacity: 0.28,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const underglow = new THREE.Mesh(underglowGeo, underglowMat);
  underglow.position.set(0, 0.035, 0);
  root.add(underglow);
  disposables.push(shadowGeo, shadowMat, underglowGeo, underglowMat);

  // 9. Driver Character & Cockpit Camera Anchors
  const driver = createDriverCharacter(isSoftwareGl);
  bodyGroup.add(driver.root);

  const cockpitAnchor = new THREE.Object3D();
  cockpitAnchor.position.set(0, 1.14, -0.06);
  bodyGroup.add(cockpitAnchor);

  const cockpitLookAnchor = new THREE.Object3D();
  cockpitLookAnchor.position.set(0, 0.98, 16.0);
  bodyGroup.add(cockpitLookAnchor);

  return {
    root,
    bodyGroup,
    driver,
    steeringWheel,
    wheelSpinGroups,
    frontSteerPivots,
    brakeGlowMat,
    nitroFlames: [flameL, flameR],
    underglowMat,
    cockpitAnchor,
    cockpitLookAnchor,
    applySkin: (skin: DriverSkinConfig) => {
      primaryPaintMat.color.set(skin.carColor);
      pinkAccentMat.color.set(skin.visorColor);
      pinkAccentMat.emissive.set(skin.visorColor);
      driver.applySkin(skin);
    },
    dispose: () => {
      driver.dispose();
      disposables.forEach((d) => d.dispose());
    },
  };
}

export function createInitialCarState(track: TrackSystem): CarPhysicsState {
  const start = track.getSampleByU(0.005);
  const yaw = Math.atan2(start.tangent.x, start.tangent.z);
  return {
    position: start.position.clone(),
    velocity: new THREE.Vector3(),
    yaw,
    yawRate: 0,
    steerAngle: 0,
    pitch: 0,
    roll: 0,
    bodyPitch: 0,
    bodyRoll: 0,
    wheelRotation: 0,
    nitro: 100,
    nitroLatched: false,
    isBoosting: false,
    isDrifting: false,
    driftIntensity: 0,
    speed: 0,
    speedKmh: 0,
    gear: 'N',
    wallHit: 0,
    trackHintIndex: 3,
    lastU: start.u,
    lap: 1,
    lapTimeMs: 0,
    bestLapMs: null,
    wrongWay: false,
    isAirborne: false,
    prevGroundY: start.position.y,
  };
}

export function resetCarToTrack(state: CarPhysicsState, track: TrackSystem): void {
  const closest = track.findClosestSample(state.position, state.trackHintIndex);
  state.position.copy(closest.sample.position);
  state.velocity.set(0, 0, 0);
  state.yaw = Math.atan2(closest.sample.tangent.x, closest.sample.tangent.z);
  state.yawRate = 0;
  state.steerAngle = 0;
  state.pitch = 0;
  state.roll = 0;
  state.bodyPitch = 0;
  state.bodyRoll = 0;
  state.isDrifting = false;
  state.driftIntensity = 0;
  state.nitroLatched = false;
  state.isBoosting = false;
  state.speed = 0;
  state.speedKmh = 0;
  state.wallHit = 0;
  state.trackHintIndex = closest.index;
  state.wrongWay = false;
  state.isAirborne = false;
  state.prevGroundY = closest.sample.position.y;
}

export function stepCarPhysics(
  state: CarPhysicsState,
  input: InputState,
  track: TrackSystem,
  carModel: CarModelParts,
  dt: number,
  elapsed: number
): void {
  const clampedDt = Math.min(dt, 0.05);

  // Forward & Right unit vectors from current yaw
  _fwd.set(Math.sin(state.yaw), 0, Math.cos(state.yaw));
  _right.crossVectors(_fwd, _up).normalize(); // +X-ish when facing +Z? Actually (0,0,1)x(0,1,0)=(-1,0,0)

  // Decompose current velocity into local forward and lateral speeds
  let forwardSpeed = state.velocity.x * _fwd.x + state.velocity.z * _fwd.z;
  let lateralSpeed = state.velocity.x * _right.x + state.velocity.z * _right.z;

  // Nitro logic (one-tap latch stays active until empty, brake, or toggled off)
  if (input.brake || state.nitro <= 0.5) {
    state.nitroLatched = false;
  }
  const wantsNitro = (input.nitro || state.nitroLatched) && state.nitro > 0.5 && !input.brake;
  state.isBoosting = wantsNitro;
  if (wantsNitro) {
    state.nitro = Math.max(0, state.nitro - 22 * clampedDt);
    if (state.nitro <= 0.5) {
      state.nitroLatched = false;
    }
  } else {
    // Steady recharge + extra reward when drifting
    const driftBonus = state.isDrifting ? 15 : 0;
    state.nitro = Math.min(100, state.nitro + (5.5 + driftBonus) * clampedDt);
  }

  // Throttle & Brake / Reverse (only apply drive force when grounded)
  const maxForwardSpeed = wantsNitro ? 84 : 64; // ~302 km/h nitro, ~230 km/h normal
  const maxReverseSpeed = -20;

  let longAccel = 0;
  if (!state.isAirborne) {
    if (input.accelerate || wantsNitro) {
      const accelFactor = 1.0 - Math.pow(Math.max(0, forwardSpeed) / maxForwardSpeed, 1.85);
      const boostMult = wantsNitro ? 1.85 : 1.0;
      longAccel = 38 * Math.max(0.05, accelFactor) * boostMult;
    } else if (input.brake) {
      if (forwardSpeed > 1.5) {
        longAccel = -56;
      } else {
        longAccel = -22;
      }
    } else {
      longAccel = -forwardSpeed * 0.48;
    }
  } else {
    longAccel = -forwardSpeed * 0.08;
  }

  forwardSpeed += longAccel * clampedDt;
  forwardSpeed = THREE.MathUtils.clamp(forwardSpeed, maxReverseSpeed, maxForwardSpeed);

  // Steering Input (-1 right, +1 left in yaw radians)
  const steerInput = (input.steerLeft ? 1 : 0) - (input.steerRight ? 1 : 0);
  state.steerAngle = THREE.MathUtils.damp(state.steerAngle, steerInput * 0.52, 12, clampedDt);

  const absForward = Math.abs(forwardSpeed);
  const speedRatio = Math.min(1, absForward / 14);
  const highSpeedSteerDamp = THREE.MathUtils.lerp(1.0, 0.56, Math.min(1, absForward / 70));

  // Handbrake / Drift State
  const handbrakeActive = input.handbrake && absForward > 7 && !state.isAirborne;
  const slipRatio = Math.abs(lateralSpeed) / Math.max(8, absForward);
  state.isDrifting = !state.isAirborne && (handbrakeActive || slipRatio > 0.24) && absForward > 10;
  state.driftIntensity = THREE.MathUtils.clamp(slipRatio * 1.45, 0, 1);

  const reverseSign = forwardSpeed >= -0.5 ? 1 : -1;
  const driftTurnBoost = handbrakeActive ? 1.42 : 1.0;
  const airSteerScale = state.isAirborne ? 0.35 : 1.0;
  const targetYawRate =
    steerInput * 2.45 * speedRatio * highSpeedSteerDamp * driftTurnBoost * airSteerScale * reverseSign;

  state.yawRate = THREE.MathUtils.damp(
    state.yawRate,
    targetYawRate,
    handbrakeActive ? 8.5 : 13.0,
    clampedDt
  );
  state.yaw += state.yawRate * clampedDt;

  // Recompute basis after yaw update
  _fwd.set(Math.sin(state.yaw), 0, Math.cos(state.yaw));
  _right.crossVectors(_fwd, _up).normalize();

  // Lateral grip: crisp normally, loose & slidey during handbrake / drift
  const lateralGrip = state.isAirborne ? 0.6 : handbrakeActive ? 2.3 : state.isDrifting ? 4.4 : 9.2;
  lateralSpeed = THREE.MathUtils.damp(lateralSpeed, 0, lateralGrip, clampedDt);

  if (handbrakeActive && !wantsNitro) {
    forwardSpeed *= 1 - 0.16 * clampedDt;
  }

  // Reconstruct world XZ velocity
  state.velocity.x = _fwd.x * forwardSpeed + _right.x * lateralSpeed;
  state.velocity.z = _fwd.z * forwardSpeed + _right.z * lateralSpeed;

  // Integrate XZ position
  state.position.x += state.velocity.x * clampedDt;
  state.position.z += state.velocity.z * clampedDt;

  // Soft outer-world island perimeter only at extreme map boundary (660m radius around (-100, 100))
  state.wallHit = Math.max(0, state.wallHit - clampedDt * 4.5);
  const worldCenterX = -100;
  const worldCenterZ = 100;
  const dxCenter = state.position.x - worldCenterX;
  const dzCenter = state.position.z - worldCenterZ;
  const distFromCenter = Math.hypot(dxCenter, dzCenter);
  if (distFromCenter > track.worldRadius) {
    const nx = dxCenter / distFromCenter;
    const nz = dzCenter / distFromCenter;
    state.position.x = worldCenterX + nx * track.worldRadius;
    state.position.z = worldCenterZ + nz * track.worldRadius;
    const vn = state.velocity.x * nx + state.velocity.z * nz;
    if (vn > 0) {
      state.velocity.x -= nx * vn * 1.35;
      state.velocity.z -= nz * vn * 1.35;
      state.wallHit = Math.min(1, vn / 22);
    }
  }

  // Free-Roam Ground Height + 3D Jump / Gravity Physics
  const groundY = track.getGroundHeightAt(state.position.x, state.position.z);
  const groundSlopeVy = (groundY - state.prevGroundY) / Math.max(0.001, clampedDt);

  if (!state.isAirborne) {
    // Follow terrain upward or launch cleanly off ramp crests
    if (state.position.y > groundY + 0.18 && state.velocity.y > 2.5) {
      state.isAirborne = true;
    } else {
      const prevY = state.position.y;
      state.position.y = groundY;
      // Inherit upward launch velocity when climbing ramps/dunes fast
      const targetVy = THREE.MathUtils.clamp((groundY - prevY) / Math.max(0.001, clampedDt), -6, 26);
      state.velocity.y = Math.max(targetVy, groundSlopeVy * 0.85);
      // Launch if cresting a steep ramp
      if (groundY < prevY - 0.14 && state.velocity.y > 4.5) {
        state.isAirborne = true;
      }
    }
  }

  if (state.isAirborne) {
    state.velocity.y -= 24 * clampedDt;
    state.position.y += state.velocity.y * clampedDt;
    if (state.position.y <= groundY) {
      const impact = Math.abs(state.velocity.y);
      state.position.y = groundY;
      state.velocity.y = 0;
      state.isAirborne = false;
      state.bodyPitch = THREE.MathUtils.clamp(impact * 0.005, 0, 0.08);
    }
  }
  state.prevGroundY = groundY;

  // Closest road sample (for optional Lap Counter when cruising along the coastal highway)
  const closest = track.findClosestSample(state.position, state.trackHintIndex);
  state.trackHintIndex = closest.index;
  const onRoad = Math.abs(closest.lateralOffset) <= track.roadHalfWidth + 2.0;

  state.lapTimeMs += clampedDt * 1000;
  const u = closest.sample.u;
  if (onRoad && state.lastU > 0.85 && u < 0.15) {
    if (state.lapTimeMs > 6000) {
      if (state.bestLapMs === null || state.lapTimeMs < state.bestLapMs) {
        state.bestLapMs = state.lapTimeMs;
      }
      state.lap += 1;
    }
    state.lapTimeMs = 0;
  }
  state.lastU = u;
  state.wrongWay = false; // Never nag in free-roam mode

  // Derived Telemetry
  state.speed = Math.hypot(state.velocity.x, state.velocity.z);
  state.speedKmh = Math.round(state.speed * 3.6);
  if (forwardSpeed < -1) state.gear = 'R';
  else if (state.speedKmh < 4) state.gear = 'N';
  else if (state.speedKmh < 55) state.gear = '1';
  else if (state.speedKmh < 105) state.gear = '2';
  else if (state.speedKmh < 155) state.gear = '3';
  else if (state.speedKmh < 210) state.gear = '4';
  else state.gear = '5';

  // Terrain Normal Pitch & Roll Alignment + Dynamic Body Suspension Lean
  if (!state.isAirborne) {
    track.getGroundNormalAt(state.position.x, state.position.z, _groundNormal);
    const fwdDotN = _fwd.x * _groundNormal.x + _fwd.z * _groundNormal.z;
    const rightDotN = _right.x * _groundNormal.x + _right.z * _groundNormal.z;
    const targetPitch = Math.asin(THREE.MathUtils.clamp(-fwdDotN, -0.55, 0.55));
    const targetRoll = Math.asin(THREE.MathUtils.clamp(rightDotN, -0.45, 0.45));
    state.pitch = THREE.MathUtils.damp(state.pitch, targetPitch, 14, clampedDt);
    state.roll = THREE.MathUtils.damp(state.roll, targetRoll, 14, clampedDt);
  } else {
    const airPitch = THREE.MathUtils.clamp(-state.velocity.y * 0.016, -0.25, 0.25);
    state.pitch = THREE.MathUtils.damp(state.pitch, airPitch, 5, clampedDt);
    state.roll = THREE.MathUtils.damp(state.roll, 0, 5, clampedDt);
  }

  const targetBodyPitch = THREE.MathUtils.clamp(-longAccel * 0.0011, -0.055, 0.055);
  const targetBodyRoll = THREE.MathUtils.clamp(
    (-state.yawRate * 0.045) + (lateralSpeed * 0.0045),
    -0.09,
    0.09
  );
  state.bodyPitch = THREE.MathUtils.damp(state.bodyPitch, targetBodyPitch, 10, clampedDt);
  state.bodyRoll = THREE.MathUtils.damp(state.bodyRoll, targetBodyRoll, 10, clampedDt);

  // Sync Three.js Car Group Transforms
  carModel.root.position.copy(state.position);
  _euler.set(state.pitch, state.yaw, state.roll, 'YXZ');
  _targetQuat.setFromEuler(_euler);
  carModel.root.quaternion.copy(_targetQuat);

  carModel.bodyGroup.rotation.x = state.bodyPitch;
  carModel.bodyGroup.rotation.z = state.bodyRoll;

  // Steering wheel & front wheel pivots
  carModel.steeringWheel.rotation.z = -state.steerAngle * 1.9;
  carModel.frontSteerPivots.forEach((p) => {
    p.rotation.y = state.steerAngle * 0.85;
  });

  // Spin wheels proportionally to forward speed
  state.wheelRotation += (forwardSpeed / 0.36) * clampedDt;
  carModel.wheelSpinGroups.forEach((w) => {
    w.rotation.x = state.wheelRotation;
  });

  // Brake light intensity & Nitro flames / underglow
  carModel.brakeGlowMat.color.setHex(input.brake || input.handbrake ? 0xff4fa3 : 0x990f4b);
  carModel.underglowMat.color.setHex(wantsNitro ? 0xff1f8f : 0x00e5ff);
  carModel.underglowMat.opacity = wantsNitro ? 0.5 : 0.28;

  carModel.nitroFlames.forEach((flame, idx) => {
    flame.visible = wantsNitro;
    if (wantsNitro) {
      const flicker = 0.85 + Math.sin(elapsed * 55 + idx * 2.1) * 0.3;
      flame.scale.set(1, 1, flicker * 1.45);
    }
  });
}
