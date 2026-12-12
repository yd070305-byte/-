import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ArcadeAudioSynth } from './audio';
import {
  CarModelParts,
  CarPhysicsState,
  createInitialCarState,
  createSportsCarModel,
  resetCarToTrack,
  stepCarPhysics,
} from './car';
import { CoinSystem, createFloatingCoins } from './coins';
import { createRetroSky, RetroSky } from './sky';
import { createGameTextures, GameTextures } from './textures';
import { createCoastalTrack, TrackSystem } from './track';
import { CameraMode, DriverSkinConfig, HudTelemetry, InputState } from './types';

// Pre-allocated math helpers (zero allocations in tick)
const _chasePos = new THREE.Vector3();
const _chaseLook = new THREE.Vector3();
const _chaseQuat = new THREE.Quaternion();
const _chaseMat = new THREE.Matrix4();
const _cockpitPos = new THREE.Vector3();
const _cockpitLook = new THREE.Vector3();
const _cockpitQuat = new THREE.Quaternion();
const _cockpitMat = new THREE.Matrix4();
const _sparkTarget = new THREE.Vector3();
const _upVec = new THREE.Vector3(0, 1, 0);
const _dummy = new THREE.Object3D();
const _colorCyan = new THREE.Color(0x00e5ff);
const _colorPink = new THREE.Color(0xff1f8f);
const _colorGold = new THREE.Color(0xffe159);
const _colorWhite = new THREE.Color(0xffffff);

interface SparkParticle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  color: THREE.Color;
  stretch: number;
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class NeonSlideEngine {
  private container: HTMLElement;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private isSoftwareGl = false;

  private textures!: GameTextures;
  private sky!: RetroSky;
  private track!: TrackSystem;
  private coins!: CoinSystem;
  private carModel!: CarModelParts;
  private carState!: CarPhysicsState;
  private keyLight!: THREE.DirectionalLight;

  private particleMesh!: THREE.InstancedMesh;
  private particleGeo!: THREE.BufferGeometry;
  private particleMat!: THREE.Material;
  private particles: SparkParticle[] = [];
  private particleCursor = 0;

  private audio = new ArcadeAudioSynth();
  private clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;
  private lastHudPush = 0;
  private coinsCollected = 0;
  private coinCombo = 0;
  private coinComboTimer = 0;
  private wasAirborne = false;

  private cameraMode: CameraMode = 'chase';
  private previewMode = false;
  private cameraBlend = 0; // 0 = chase, 1 = cockpit
  private chaseYaw = 0;
  private currentChasePos = new THREE.Vector3();
  private currentChaseLook = new THREE.Vector3();
  private currentFov = 64;

  private keyboardInput: InputState = {
    accelerate: false,
    brake: false,
    steerLeft: false,
    steerRight: false,
    handbrake: false,
    nitro: false,
  };

  private virtualInput: InputState = {
    accelerate: false,
    brake: false,
    steerLeft: false,
    steerRight: false,
    handbrake: false,
    nitro: false,
  };

  private mergedInput: InputState = {
    accelerate: false,
    brake: false,
    steerLeft: false,
    steerRight: false,
    handbrake: false,
    nitro: false,
  };

  private onTelemetry: (telemetry: HudTelemetry) => void;

  constructor(container: HTMLElement, onTelemetry: (telemetry: HudTelemetry) => void) {
    this.container = container;
    this.onTelemetry = onTelemetry;
    this.init();
  }

  private init(): void {
    this.isSoftwareGl = detectSoftwareWebGL();

    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: !this.isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      this.onTelemetry({
        speedKmh: 0,
        gear: 'N',
        nitro: 100,
        isBoosting: false,
        isDrifting: false,
        driftIntensity: 0,
        cameraMode: 'chase',
        lap: 1,
        lapTimeMs: 0,
        bestLapMs: null,
        coins: 0,
        wrongWay: false,
        audioEnabled: false,
        webglError: 'WebGL is unavailable in this browser environment.',
      });
      return;
    }

    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);

    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    this.container.appendChild(canvas);

    canvas.addEventListener('webglcontextlost', this.handleContextLost);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x280d4d);
    this.scene.fog = new THREE.FogExp2(0x3a1259, 0.00145);

    this.camera = new THREE.PerspectiveCamera(64, width / height, 0.15, 2200);

    // Studio Reflection Environment (RoomEnvironment)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // 3-Point Retro Sunset Lighting Rig
    const hemi = new THREE.HemisphereLight(0x8899ff, 0x240b44, 1.15);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffb38a, 2.1);
    keyLight.castShadow = !this.isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 140;
    const d = 26;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);
    this.scene.add(keyLight.target);
    this.keyLight = keyLight;

    const rimLight = new THREE.DirectionalLight(0x00d4ff, 0.95);
    rimLight.position.set(120, 45, 90);
    this.scene.add(rimLight);

    // Procedural Textures, Sky, Coastal Track & Car
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createGameTextures(maxAniso);

    this.sky = createRetroSky();
    this.scene.add(this.sky.group);

    this.track = createCoastalTrack(this.textures);
    this.scene.add(this.track.group);

    this.coins = createFloatingCoins(this.track);
    this.scene.add(this.coins.group);

    this.carModel = createSportsCarModel(this.textures, this.isSoftwareGl);
    this.scene.add(this.carModel.root);

    this.carState = createInitialCarState(this.track);
    this.chaseYaw = this.carState.yaw;

    // Position camera cleanly behind car on frame 0
    this.currentChasePos.set(
      this.carState.position.x - Math.sin(this.chaseYaw) * 6.5,
      this.carState.position.y + 2.45,
      this.carState.position.z - Math.cos(this.chaseYaw) * 6.5
    );
    this.currentChaseLook.set(
      this.carState.position.x + Math.sin(this.chaseYaw) * 5.0,
      this.carState.position.y + 1.25,
      this.carState.position.z + Math.cos(this.chaseYaw) * 5.0
    );
    this.camera.position.copy(this.currentChasePos);
    this.camera.lookAt(this.currentChaseLook);

    // Dynamic Drift Sparks & Nitro Streak Pool (InstancedMesh)
    const particleCount = 240;
    this.particleGeo = new THREE.BoxGeometry(0.08, 0.08, 0.9);
    this.particleMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(this.particleGeo, this.particleMat, particleCount);
    this.particleMesh.frustumCulled = false;

    for (let i = 0; i < particleCount; i++) {
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.4,
        color: _colorGold,
        stretch: 1,
      });
      _dummy.scale.set(0, 0, 0);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      this.particleMesh.setColorAt(i, _colorGold);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.particleMesh);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);

    this.clock.start();
    this.pushTelemetry();
    this.tick();
  }

  public toggleCamera(): void {
    this.cameraMode = this.cameraMode === 'chase' ? 'cockpit' : 'chase';
    this.pushTelemetry();
  }

  public toggleNitro(): void {
    if (this.carState.nitroLatched) {
      this.carState.nitroLatched = false;
    } else if (this.carState.nitro > 2) {
      this.carState.nitroLatched = true;
      this.audio.unlockOnGesture();
    }
    this.pushTelemetry();
  }

  public resetCar(): void {
    resetCarToTrack(this.carState, this.track);
    this.chaseYaw = this.carState.yaw;
    this.pushTelemetry();
  }

  public toggleAudio(): void {
    this.audio.toggle();
    this.pushTelemetry();
  }

  public setDriverSkin(skin: DriverSkinConfig): void {
    this.carModel?.applySkin(skin);
  }

  public setPreviewMode(active: boolean): void {
    this.previewMode = active;
  }

  public setVirtualInput(key: keyof InputState, active: boolean): void {
    this.virtualInput[key] = active;
    if (active) {
      this.audio.unlockOnGesture();
    }
  }

  private spawnParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    color: THREE.Color,
    maxLife = 0.35,
    stretch = 1.0
  ): void {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % this.particles.length;
    p.active = true;
    p.pos.set(x, y, z);
    p.vel.set(vx, vy, vz);
    p.life = 0;
    p.maxLife = maxLife;
    p.color = color;
    p.stretch = stretch;
  }

  private spawnCoinBurst(pos: THREE.Vector3): void {
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2;
      const spd = 6 + Math.random() * 8;
      this.spawnParticle(
        pos.x,
        pos.y,
        pos.z,
        Math.cos(ang) * spd,
        4 + Math.random() * 6,
        Math.sin(ang) * spd,
        i % 2 === 0 ? _colorGold : _colorCyan,
        0.42,
        1.1
      );
    }
  }

  private updateParticles(dt: number): void {
    const st = this.carState;
    const sinY = Math.sin(st.yaw);
    const cosY = Math.cos(st.yaw);
    const rightX = -cosY;
    const rightZ = sinY;
    const rearX = st.position.x - sinY * 1.45;
    const rearZ = st.position.z - cosY * 1.45;

    // 1. Dynamic High-Velocity Drift Sparks from both rear tires!
    if (st.isDrifting) {
      const latVel = st.velocity.x * rightX + st.velocity.z * rightZ;
      const slideOutSign = latVel >= 0 ? -1 : 1;
      const burstCount = st.driftIntensity > 0.45 ? 6 : 3;

      for (let i = 0; i < burstCount; i++) {
        const tireSide = i % 2 === 0 ? 0.92 : -0.92;
        const speedSpray = 7 + st.speed * 0.25 + Math.random() * 9;
        const sparkColor =
          i % 4 === 0 ? _colorWhite : i % 3 === 0 ? _colorPink : _colorGold;

        this.spawnParticle(
          rearX + rightX * tireSide,
          st.position.y + 0.14,
          rearZ + rightZ * tireSide,
          -sinY * speedSpray + rightX * slideOutSign * (4 + Math.random() * 8) + (Math.random() - 0.5) * 4,
          2.8 + Math.random() * 5.8,
          -cosY * speedSpray + rightZ * slideOutSign * (4 + Math.random() * 8) + (Math.random() - 0.5) * 4,
          sparkColor,
          0.26 + Math.random() * 0.22,
          1.35 + Math.random() * 0.65
        );
      }
    }

    // 2. Landing Spark Burst after Ramp Jumps
    if (this.wasAirborne && !st.isAirborne) {
      for (let i = 0; i < 14; i++) {
        const ang = (i / 14) * Math.PI * 2;
        this.spawnParticle(
          st.position.x,
          st.position.y + 0.2,
          st.position.z,
          Math.cos(ang) * 9 + st.velocity.x * 0.4,
          3.5 + Math.random() * 4.5,
          Math.sin(ang) * 9 + st.velocity.z * 0.4,
          i % 2 === 0 ? _colorGold : _colorCyan,
          0.38,
          1.2
        );
      }
    }
    this.wasAirborne = st.isAirborne;

    // 3. Nitro Exhaust & Off-Road Lagoon Spray
    const offRoadSpray =
      !st.isAirborne &&
      st.speedKmh > 45 &&
      !this.track.isOnRoad(st.position.x, st.position.z, st.trackHintIndex);

    if (st.isBoosting || st.wallHit > 0.25 || offRoadSpray) {
      const count = st.isBoosting ? 3 : 1;
      for (let i = 0; i < count; i++) {
        const side = Math.random() > 0.5 ? 0.85 : -0.85;
        this.spawnParticle(
          rearX + rightX * side,
          st.position.y + 0.22,
          rearZ + rightZ * side,
          (Math.random() - 0.5) * 4 - sinY * 6,
          1.5 + Math.random() * 3.0,
          (Math.random() - 0.5) * 4 - cosY * 6,
          st.isBoosting ? (i % 2 === 0 ? _colorPink : _colorCyan) : _colorCyan,
          0.25 + Math.random() * 0.16,
          st.isBoosting ? 1.5 : 0.8
        );
      }
    }

    let anyUpdated = false;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyUpdated = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }

      p.pos.addScaledVector(p.vel, dt);
      p.vel.y -= 16.5 * dt;

      // Ground spark bounce
      const gY = this.track.getGroundHeightAt(p.pos.x, p.pos.z);
      if (p.pos.y < gY + 0.06) {
        p.pos.y = gY + 0.06;
        p.vel.y = Math.abs(p.vel.y) * 0.45;
      }

      const fade = 1 - p.life / p.maxLife;
      _dummy.position.copy(p.pos);
      _sparkTarget.copy(p.pos).add(p.vel);
      _dummy.lookAt(_sparkTarget);
      _dummy.scale.set(fade * 1.15, fade * 1.15, fade * p.stretch);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      this.particleMesh.setColorAt(i, p.color);
    }

    if (anyUpdated) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  private updateCamera(dt: number): void {
    const st = this.carState;

    // 1. Third-Person Chase Camera (or 3/4 Driver Showcase when Skin Studio is open)
    if (this.previewMode) {
      const previewYaw = st.yaw + 0.68;
      _chasePos.set(
        st.position.x + Math.sin(previewYaw) * 3.85,
        st.position.y + 1.92,
        st.position.z + Math.cos(previewYaw) * 3.85
      );
      _chaseLook.set(
        st.position.x,
        st.position.y + 1.02,
        st.position.z
      );
    } else {
      let angleDiff = st.yaw - this.chaseYaw;
      while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
      while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
      this.chaseYaw += angleDiff * (1 - Math.exp(-7.5 * dt));

      const speedFactor = Math.min(1, st.speed / 70);
      const chaseDist = 6.2 + speedFactor * 1.1 + (st.isBoosting ? 0.65 : 0);
      const chaseHeight = 2.35 + speedFactor * 0.25;

      _chasePos.set(
        st.position.x - Math.sin(this.chaseYaw) * chaseDist,
        st.position.y + chaseHeight,
        st.position.z - Math.cos(this.chaseYaw) * chaseDist
      );
      _chaseLook.set(
        st.position.x + Math.sin(st.yaw) * 5.2,
        st.position.y + 1.25,
        st.position.z + Math.cos(st.yaw) * 5.2
      );
    }

    const speedFactor = Math.min(1, st.speed / 70);

    this.currentChasePos.x = THREE.MathUtils.damp(this.currentChasePos.x, _chasePos.x, 10, dt);
    this.currentChasePos.y = THREE.MathUtils.damp(this.currentChasePos.y, _chasePos.y, 10, dt);
    this.currentChasePos.z = THREE.MathUtils.damp(this.currentChasePos.z, _chasePos.z, 10, dt);

    this.currentChaseLook.x = THREE.MathUtils.damp(this.currentChaseLook.x, _chaseLook.x, 12, dt);
    this.currentChaseLook.y = THREE.MathUtils.damp(this.currentChaseLook.y, _chaseLook.y, 12, dt);
    this.currentChaseLook.z = THREE.MathUtils.damp(this.currentChaseLook.z, _chaseLook.z, 12, dt);

    _chaseMat.lookAt(this.currentChasePos, this.currentChaseLook, _upVec);
    _chaseQuat.setFromRotationMatrix(_chaseMat);

    // 2. First-Person Cockpit Camera Target
    this.carModel.root.updateMatrixWorld(true);
    this.carModel.cockpitAnchor.getWorldPosition(_cockpitPos);
    this.carModel.cockpitLookAnchor.getWorldPosition(_cockpitLook);
    _cockpitMat.lookAt(_cockpitPos, _cockpitLook, _upVec);
    _cockpitQuat.setFromRotationMatrix(_cockpitMat);

    // 3. Smooth Camera Mode Blend (Preview always exits cockpit so player sees driver)
    const targetBlend = !this.previewMode && this.cameraMode === 'cockpit' ? 1 : 0;
    this.cameraBlend = THREE.MathUtils.damp(this.cameraBlend, targetBlend, 7.2, dt);

    if (this.cameraBlend > 0.996) {
      this.camera.position.copy(_cockpitPos);
      this.camera.quaternion.copy(_cockpitQuat);
    } else if (this.cameraBlend < 0.004) {
      this.camera.position.copy(this.currentChasePos);
      this.camera.quaternion.copy(_chaseQuat);
    } else {
      this.camera.position.lerpVectors(this.currentChasePos, _cockpitPos, this.cameraBlend);
      this.camera.quaternion.slerpQuaternions(_chaseQuat, _cockpitQuat, this.cameraBlend);
    }

    // Dynamic FOV (widens with speed and Nitro boost)
    const baseFov = THREE.MathUtils.lerp(64, 72, this.cameraBlend);
    const targetFov = baseFov + speedFactor * 6.5 + (st.isBoosting ? 9.5 : 0);
    this.currentFov = THREE.MathUtils.damp(this.currentFov, targetFov, 7, dt);
    if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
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
    } else {
      this.frameId = window.setTimeout(cb, 80);
    }
  }

  private tick = (): void => {
    if (this.disposed) return;

    const dt = Math.min(this.clock.getDelta(), 0.06);
    const elapsed = this.clock.elapsedTime;

    this.mergedInput.accelerate = this.keyboardInput.accelerate || this.virtualInput.accelerate;
    this.mergedInput.brake = this.keyboardInput.brake || this.virtualInput.brake;
    this.mergedInput.steerLeft = this.keyboardInput.steerLeft || this.virtualInput.steerLeft;
    this.mergedInput.steerRight = this.keyboardInput.steerRight || this.virtualInput.steerRight;
    this.mergedInput.handbrake = this.keyboardInput.handbrake || this.virtualInput.handbrake;
    this.mergedInput.nitro = this.keyboardInput.nitro || this.virtualInput.nitro;

    stepCarPhysics(this.carState, this.mergedInput, this.track, this.carModel, dt, elapsed);

    if (this.coinComboTimer > 0) {
      this.coinComboTimer -= dt;
      if (this.coinComboTimer <= 0) this.coinCombo = 0;
    }

    this.coins.update(this.carState.position, dt, elapsed, (coinPos) => {
      this.coinsCollected += 1;
      this.coinCombo += 1;
      this.coinComboTimer = 2.5;
      this.carState.nitro = Math.min(100, this.carState.nitro + 8);
      this.audio.playCoinPickup(this.coinCombo - 1);
      this.spawnCoinBurst(coinPos);
      this.pushTelemetry();
    });

    this.updateCamera(dt);
    this.carModel.driver.updatePose(
      this.carState.steerAngle,
      this.carState.speedKmh,
      elapsed,
      this.cameraBlend < 0.72
    );
    this.updateParticles(dt);
    this.track.update(elapsed);
    this.sky.update(this.camera.position, elapsed);

    // Keep shadow frustum anchored on car
    this.keyLight.position.set(
      this.carState.position.x - 45,
      this.carState.position.y + 52,
      this.carState.position.z - 38
    );
    this.keyLight.target.position.copy(this.carState.position);
    this.keyLight.target.updateMatrixWorld();

    this.audio.update(
      this.carState.speedKmh,
      this.carState.isDrifting,
      this.carState.driftIntensity,
      this.carState.isBoosting
    );

    this.renderer.render(this.scene, this.camera);

    // Push HUD telemetry at ~20Hz so React state updates stay featherweight
    if (elapsed - this.lastHudPush >= 0.05) {
      this.lastHudPush = elapsed;
      this.pushTelemetry();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private pushTelemetry(): void {
    const st = this.carState;
    this.onTelemetry({
      speedKmh: st.speedKmh,
      gear: st.gear,
      nitro: Math.round(st.nitro),
      isBoosting: st.isBoosting,
      isDrifting: st.isDrifting,
      driftIntensity: st.driftIntensity,
      cameraMode: this.cameraMode,
      lap: st.lap,
      lapTimeMs: st.lapTimeMs,
      bestLapMs: st.bestLapMs,
      coins: this.coinsCollected,
      wrongWay: st.wrongWay,
      audioEnabled: this.audio.isEnabled(),
      webglError: null,
    });
  }

  private handleResize = (): void => {
    if (this.disposed || !this.renderer) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'Space') e.preventDefault();

    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.keyboardInput.accelerate = true;
        this.audio.unlockOnGesture();
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.keyboardInput.brake = true;
        this.audio.unlockOnGesture();
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.keyboardInput.steerLeft = true;
        this.audio.unlockOnGesture();
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.keyboardInput.steerRight = true;
        this.audio.unlockOnGesture();
        break;
      case 'Space':
        this.keyboardInput.handbrake = true;
        this.audio.unlockOnGesture();
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        if (!e.repeat) this.toggleNitro();
        break;
      case 'KeyC':
        if (!e.repeat) this.toggleCamera();
        break;
      case 'KeyR':
        if (!e.repeat) this.resetCar();
        break;
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.keyboardInput.accelerate = false;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.keyboardInput.brake = false;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.keyboardInput.steerLeft = false;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.keyboardInput.steerRight = false;
        break;
      case 'Space':
        this.keyboardInput.handbrake = false;
        break;
    }
  };

  private handleWindowBlur = (): void => {
    this.keyboardInput.accelerate = false;
    this.keyboardInput.brake = false;
    this.keyboardInput.steerLeft = false;
    this.keyboardInput.steerRight = false;
    this.keyboardInput.handbrake = false;
    this.keyboardInput.nitro = false;
    this.virtualInput.accelerate = false;
    this.virtualInput.brake = false;
    this.virtualInput.steerLeft = false;
    this.virtualInput.steerRight = false;
    this.virtualInput.handbrake = false;
    this.virtualInput.nitro = false;
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
  };

  private handleContextRestored = (): void => {
    if (!this.disposed) {
      this.clock.start();
      this.tick();
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);

    this.audio.dispose();
    this.textures?.dispose();
    this.sky?.dispose();
    this.track?.dispose();
    this.coins?.dispose();
    this.carModel?.dispose();
    this.particleGeo?.dispose();
    this.particleMat?.dispose();

    if (this.renderer) {
      const canvas = this.renderer.domElement;
      canvas.removeEventListener('webglcontextlost', this.handleContextLost);
      canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
      this.renderer.dispose();
      if (canvas.parentElement === this.container) {
        this.container.removeChild(canvas);
      }
    }
  }
}
