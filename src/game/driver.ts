import * as THREE from 'three';
import { DEFAULT_DRIVER_SKIN, DriverSkinConfig } from './types';

export interface DriverCharacterParts {
  root: THREE.Group;
  headGroup: THREE.Group;
  leftArmGroup: THREE.Group;
  rightArmGroup: THREE.Group;
  applySkin: (skin: DriverSkinConfig) => void;
  updatePose: (steerAngle: number, speedKmh: number, elapsed: number, headVisible: boolean) => void;
  dispose: () => void;
}

export function createDriverCharacter(isSoftwareGl: boolean): DriverCharacterParts {
  const root = new THREE.Group();
  root.position.set(0, 0.44, -0.18);

  const disposables: { dispose: () => void }[] = [];

  // Customizable Materials
  const suitMat = new THREE.MeshStandardMaterial({
    color: DEFAULT_DRIVER_SKIN.suitColor,
    roughness: 0.58,
    metalness: 0.18,
    flatShading: true,
  });

  const suitDarkMat = new THREE.MeshStandardMaterial({
    color: 0x161128,
    roughness: 0.78,
    metalness: 0.1,
    flatShading: true,
  });

  const helmetMat = new THREE.MeshPhysicalMaterial({
    color: DEFAULT_DRIVER_SKIN.helmetColor,
    metalness: 0.55,
    roughness: 0.2,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
    flatShading: true,
  });

  const visorMat = new THREE.MeshStandardMaterial({
    color: DEFAULT_DRIVER_SKIN.visorColor,
    emissive: DEFAULT_DRIVER_SKIN.visorColor,
    emissiveIntensity: 0.95,
    metalness: 0.65,
    roughness: 0.12,
  });

  const skinToneMat = new THREE.MeshStandardMaterial({
    color: 0xe6b89c,
    roughness: 0.72,
    metalness: 0.05,
    flatShading: true,
  });

  const gloveMat = new THREE.MeshStandardMaterial({
    color: 0x1a152e,
    roughness: 0.7,
    metalness: 0.15,
    flatShading: true,
  });

  disposables.push(suitMat, suitDarkMat, helmetMat, visorMat, skinToneMat, gloveMat);

  // 1. Racing Bucket Seat
  const seatBaseGeo = new THREE.BoxGeometry(0.56, 0.12, 0.52);
  const seatBase = new THREE.Mesh(seatBaseGeo, suitDarkMat);
  seatBase.position.set(0, 0.02, 0.04);

  const seatBackGeo = new THREE.BoxGeometry(0.54, 0.68, 0.12);
  const seatBack = new THREE.Mesh(seatBackGeo, suitDarkMat);
  seatBack.position.set(0, 0.34, -0.2);
  seatBack.rotation.x = -0.18;

  const seatTrimGeo = new THREE.BoxGeometry(0.58, 0.06, 0.14);
  const seatTrim = new THREE.Mesh(seatTrimGeo, visorMat);
  seatTrim.position.set(0, 0.64, -0.24);
  seatTrim.rotation.x = -0.18;

  root.add(seatBase, seatBack, seatTrim);
  disposables.push(seatBaseGeo, seatBackGeo, seatTrimGeo);

  // 2. Driver Torso & Racing Suit Shoulders
  const torsoGeo = new THREE.CylinderGeometry(0.24, 0.2, 0.48, 8);
  const torso = new THREE.Mesh(torsoGeo, suitMat);
  torso.position.set(0, 0.32, -0.02);
  torso.rotation.x = 0.12;
  torso.castShadow = !isSoftwareGl;

  const chestStripeGeo = new THREE.BoxGeometry(0.14, 0.42, 0.28);
  const chestStripe = new THREE.Mesh(chestStripeGeo, visorMat);
  chestStripe.position.set(0, 0.32, 0.04);
  chestStripe.rotation.x = 0.12;

  const shoulderGeo = new THREE.BoxGeometry(0.6, 0.14, 0.24);
  const shoulders = new THREE.Mesh(shoulderGeo, suitMat);
  shoulders.position.set(0, 0.5, 0.01);
  shoulders.castShadow = !isSoftwareGl;

  const collarGeo = new THREE.CylinderGeometry(0.11, 0.14, 0.08, 8);
  const collar = new THREE.Mesh(collarGeo, suitDarkMat);
  collar.position.set(0, 0.58, 0.02);

  root.add(torso, chestStripe, shoulders, collar);
  disposables.push(torsoGeo, chestStripeGeo, shoulderGeo, collarGeo);

  // 3. Articulated Left & Right Racing Arms + Gloves reaching toward Steering Wheel
  function buildArm(side: number): THREE.Group {
    const armGroup = new THREE.Group();
    armGroup.position.set(side * 0.27, 0.49, 0.03);

    const upperGeo = new THREE.BoxGeometry(0.11, 0.11, 0.3);
    upperGeo.translate(0, 0, 0.14);
    const upper = new THREE.Mesh(upperGeo, suitMat);
    upper.rotation.y = -side * 0.25;
    upper.rotation.x = 0.22;

    const forearmGeo = new THREE.BoxGeometry(0.095, 0.095, 0.28);
    forearmGeo.translate(0, 0, 0.14);
    const forearm = new THREE.Mesh(forearmGeo, suitDarkMat);
    forearm.position.set(-side * 0.06, -0.06, 0.26);
    forearm.rotation.y = -side * 0.15;
    forearm.rotation.x = -0.1;

    const gloveGeo = new THREE.BoxGeometry(0.1, 0.1, 0.11);
    const glove = new THREE.Mesh(gloveGeo, gloveMat);
    glove.position.set(-side * 0.1, -0.04, 0.51);

    const cuffGeo = new THREE.BoxGeometry(0.105, 0.105, 0.04);
    const cuff = new THREE.Mesh(cuffGeo, visorMat);
    cuff.position.set(-side * 0.09, -0.045, 0.45);

    armGroup.add(upper, forearm, glove, cuff);
    disposables.push(upperGeo, forearmGeo, gloveGeo, cuffGeo);
    return armGroup;
  }

  const leftArmGroup = buildArm(1);
  const rightArmGroup = buildArm(-1);
  root.add(leftArmGroup, rightArmGroup);

  // 4. Head Pivot + 3 Selectable Helmet / Character Styles
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.72, 0.03);
  root.add(headGroup);

  // Style A: Cyber Visor Helmet
  const styleVisor = new THREE.Group();
  const vShellGeo = new THREE.IcosahedronGeometry(0.21, 1);
  vShellGeo.scale(0.95, 1.04, 1.08);
  const vShell = new THREE.Mesh(vShellGeo, helmetMat);
  vShell.castShadow = !isSoftwareGl;

  const vShieldGeo = new THREE.CylinderGeometry(0.205, 0.205, 0.12, 10, 1, false, -Math.PI * 0.36, Math.PI * 0.72);
  const vShield = new THREE.Mesh(vShieldGeo, visorMat);
  vShield.position.set(0, 0.01, 0.035);

  const vPodGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.44, 8);
  vPodGeo.rotateZ(Math.PI / 2);
  const vPods = new THREE.Mesh(vPodGeo, suitDarkMat);
  vPods.position.set(0, -0.01, 0);

  styleVisor.add(vShell, vShield, vPods);
  disposables.push(vShellGeo, vShieldGeo, vPodGeo);

  // Style B: Aero Fin Racing Helmet
  const styleFin = new THREE.Group();
  const fShellGeo = new THREE.BoxGeometry(0.36, 0.38, 0.42);
  const fShell = new THREE.Mesh(fShellGeo, helmetMat);
  fShell.castShadow = !isSoftwareGl;

  const fFinGeo = new THREE.BoxGeometry(0.06, 0.14, 0.46);
  const fFin = new THREE.Mesh(fFinGeo, visorMat);
  fFin.position.set(0, 0.22, -0.03);

  const fVisorGeo = new THREE.BoxGeometry(0.37, 0.11, 0.22);
  const fVisor = new THREE.Mesh(fVisorGeo, visorMat);
  fVisor.position.set(0, 0.03, 0.12);

  const fChinGeo = new THREE.BoxGeometry(0.34, 0.14, 0.16);
  const fChin = new THREE.Mesh(fChinGeo, suitDarkMat);
  fChin.position.set(0, -0.12, 0.15);

  styleFin.add(fShell, fFin, fVisor, fChin);
  disposables.push(fShellGeo, fFinGeo, fVisorGeo, fChinGeo);

  // Style C: Y2K Street Racer (Cap + Glowing Tech Shades + Headset)
  const styleStreet = new THREE.Group();
  const sFaceGeo = new THREE.IcosahedronGeometry(0.18, 1);
  sFaceGeo.scale(0.92, 1.0, 0.96);
  const sFace = new THREE.Mesh(sFaceGeo, skinToneMat);
  sFace.castShadow = !isSoftwareGl;

  const sCapDomeGeo = new THREE.SphereGeometry(0.195, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.52);
  const sCapDome = new THREE.Mesh(sCapDomeGeo, helmetMat);
  sCapDome.position.set(0, 0.03, 0);

  const sCapBrimGeo = new THREE.BoxGeometry(0.28, 0.035, 0.22);
  const sCapBrim = new THREE.Mesh(sCapBrimGeo, helmetMat);
  sCapBrim.position.set(0, 0.07, 0.18);
  sCapBrim.rotation.x = 0.12;

  const sShadesGeo = new THREE.BoxGeometry(0.32, 0.075, 0.14);
  const sShades = new THREE.Mesh(sShadesGeo, visorMat);
  sShades.position.set(0, 0.015, 0.13);

  const sHeadsetGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.42, 8);
  sHeadsetGeo.rotateZ(Math.PI / 2);
  const sHeadset = new THREE.Mesh(sHeadsetGeo, suitDarkMat);
  sHeadset.position.set(0, 0.0, 0);

  styleStreet.add(sFace, sCapDome, sCapBrim, sShades, sHeadset);
  disposables.push(sFaceGeo, sCapDomeGeo, sCapBrimGeo, sShadesGeo, sHeadsetGeo);

  headGroup.add(styleVisor, styleFin, styleStreet);

  function applySkin(skin: DriverSkinConfig): void {
    suitMat.color.set(skin.suitColor);
    helmetMat.color.set(skin.helmetColor);
    visorMat.color.set(skin.visorColor);
    visorMat.emissive.set(skin.visorColor);

    styleVisor.visible = skin.helmetStyle === 'visor';
    styleFin.visible = skin.helmetStyle === 'fin';
    styleStreet.visible = skin.helmetStyle === 'street';
  }

  applySkin(DEFAULT_DRIVER_SKIN);

  return {
    root,
    headGroup,
    leftArmGroup,
    rightArmGroup,
    applySkin,
    updatePose: (steerAngle, speedKmh, elapsed, headVisible) => {
      headGroup.visible = headVisible;
      // Driver looks smoothly into the turn and bobs subtly at speed
      const speedVib = Math.min(1, speedKmh / 220) * 0.012 * Math.sin(elapsed * 22);
      headGroup.rotation.y = steerAngle * 0.48;
      headGroup.rotation.z = -steerAngle * 0.16;
      headGroup.position.y = 0.72 + speedVib;

      // Arms follow steering wheel turn
      leftArmGroup.position.y = 0.49 - steerAngle * 0.09;
      rightArmGroup.position.y = 0.49 + steerAngle * 0.09;
      leftArmGroup.rotation.z = steerAngle * 0.25;
      rightArmGroup.rotation.z = steerAngle * 0.25;
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
