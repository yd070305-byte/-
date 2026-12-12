import * as THREE from 'three';

export interface RetroSky {
  group: THREE.Group;
  update: (cameraPosition: THREE.Vector3, elapsed: number) => void;
  dispose: () => void;
}

export function createRetroSky(): RetroSky {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];

  // 1. Sunset Sky Dome Shader (Deep Indigo Zenith -> Purple -> Hot Pink -> Coral Horizon)
  const skyGeo = new THREE.SphereGeometry(1600, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTopColor: { value: new THREE.Color(0x0b0524) },
      uUpperMidColor: { value: new THREE.Color(0x2a0f5e) },
      uLowerMidColor: { value: new THREE.Color(0xb81d7e) },
      uHorizonColor: { value: new THREE.Color(0xff7755) },
      uElectricGlow: { value: new THREE.Color(0x00d4ff) },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vWorldDir;
      uniform vec3 uTopColor;
      uniform vec3 uUpperMidColor;
      uniform vec3 uLowerMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uElectricGlow;

      void main() {
        float h = clamp(vWorldDir.y, -0.2, 1.0);
        vec3 col = uHorizonColor;
        if (h > 0.0) {
          float t1 = smoothstep(0.0, 0.14, h);
          float t2 = smoothstep(0.14, 0.36, h);
          float t3 = smoothstep(0.36, 0.85, h);
          col = mix(uHorizonColor, uLowerMidColor, t1);
          col = mix(col, uUpperMidColor, t2);
          col = mix(col, uTopColor, t3);
        } else {
          col = mix(uHorizonColor, uUpperMidColor, smoothstep(0.0, -0.18, h));
        }
        // Subtle electric blue glow opposite the sunset
        float east = clamp(vWorldDir.z * 0.5 + 0.5, 0.0, 1.0) * (1.0 - smoothstep(0.0, 0.35, abs(h)));
        col = mix(col, uElectricGlow * 0.55, east * 0.28);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  group.add(skyDome);
  disposables.push(skyGeo, skyMat);

  // 2. Iconic Segmented Y2K Sunset Sun Disc over the Ocean Horizon
  const sunGeo = new THREE.CircleGeometry(180, 32);
  const sunMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: new THREE.Color(0xffe159) },
      uMid: { value: new THREE.Color(0xff4fa3) },
      uBot: { value: new THREE.Color(0xb018ff) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform vec3 uTop;
      uniform vec3 uMid;
      uniform vec3 uBot;
      void main() {
        float y = vUv.y;
        vec3 col = mix(uBot, uMid, smoothstep(0.15, 0.55, y));
        col = mix(col, uTop, smoothstep(0.55, 0.92, y));

        // Retro horizontal scan-slit cutouts in lower half of sun
        float alpha = 1.0;
        if (y < 0.52) {
          float band = fract(y * 16.0);
          float cut = smoothstep(0.55, 0.08, y) * 0.62;
          if (band < cut) discard;
        }
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const sunMesh = new THREE.Mesh(sunGeo, sunMat);
  // Placed far out toward -X / -Z ocean horizon
  const sunOffset = new THREE.Vector3(-920, 145, -720);
  sunMesh.position.copy(sunOffset);
  sunMesh.lookAt(0, 100, 0);
  group.add(sunMesh);
  disposables.push(sunGeo, sunMat);

  // 3. Soft Outer Sun Halo
  const haloGeo = new THREE.CircleGeometry(290, 32);
  const haloMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      void main() {
        float d = distance(vUv, vec2(0.5)) * 2.0;
        float glow = pow(max(0.0, 1.0 - d), 2.4) * 0.48;
        gl_FragColor = vec4(1.0, 0.25, 0.62, glow);
      }
    `,
  });
  const haloMesh = new THREE.Mesh(haloGeo, haloMat);
  haloMesh.position.copy(sunOffset).multiplyScalar(1.02);
  haloMesh.lookAt(0, 100, 0);
  group.add(haloMesh);
  disposables.push(haloGeo, haloMat);

  // 4. Low-Poly Starfield in Upper Hemisphere
  const starCount = 320;
  const starPositions = new Float32Array(starCount * 3);
  const starColors = new Float32Array(starCount * 3);
  const c1 = new THREE.Color(0xffffff);
  const c2 = new THREE.Color(0x7ce8ff);
  const c3 = new THREE.Color(0xff99d6);

  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.random() * Math.PI * 0.36; // Upper sky dome
    const r = 1350;
    starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPositions[i * 3 + 1] = r * Math.cos(phi);
    starPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

    const pick = i % 5 === 0 ? c2 : i % 7 === 0 ? c3 : c1;
    starColors[i * 3] = pick.r;
    starColors[i * 3 + 1] = pick.g;
    starColors[i * 3 + 2] = pick.b;
  }

  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
  const starMat = new THREE.PointsMaterial({
    size: 5,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    opacity: 0.85,
    fog: false,
  });
  const stars = new THREE.Points(starGeo, starMat);
  group.add(stars);
  disposables.push(starGeo, starMat);

  return {
    group,
    update: (cameraPosition: THREE.Vector3, elapsed: number) => {
      // Keep sky dome centered on camera so horizon never approaches
      group.position.set(cameraPosition.x, 0, cameraPosition.z);
      stars.rotation.y = elapsed * 0.004;
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
