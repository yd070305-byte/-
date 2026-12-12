import * as THREE from 'three';

export interface GameTextures {
  road: THREE.CanvasTexture;
  curb: THREE.CanvasTexture;
  ocean: THREE.CanvasTexture;
  finishBanner: THREE.CanvasTexture;
  palmBark: THREE.CanvasTexture;
  dashboard: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

export function createGameTextures(maxAnisotropy: number): GameTextures {
  // 1. Low-res PS2 Asphalt Road Texture (128x256 for crisp retro grit)
  const [roadCanvas, roadCtx] = makeCanvas(128, 256);
  roadCtx.fillStyle = '#1b162b';
  roadCtx.fillRect(0, 0, 128, 256);

  // Retro dithered asphalt grain
  for (let y = 0; y < 256; y += 2) {
    for (let x = 0; x < 128; x += 2) {
      const n = ((x * 73 + y * 139 + (x ^ y) * 31) & 15) / 15;
      const shade = Math.floor(22 + n * 16);
      roadCtx.fillStyle = `rgb(${shade}, ${shade - 4}, ${shade + 14})`;
      roadCtx.fillRect(x, y, 2, 2);
    }
  }

  // Subtle tire groove bands
  roadCtx.fillStyle = 'rgba(12, 8, 24, 0.35)';
  roadCtx.fillRect(26, 0, 14, 256);
  roadCtx.fillRect(88, 0, 14, 256);

  // Outer electric blue neon edge lines
  roadCtx.fillStyle = '#00e5ff';
  roadCtx.fillRect(4, 0, 4, 256);
  roadCtx.fillRect(120, 0, 4, 256);

  // Inner hot pink accent pinstripe
  roadCtx.fillStyle = 'rgba(255, 31, 143, 0.72)';
  roadCtx.fillRect(10, 0, 2, 256);
  roadCtx.fillRect(116, 0, 2, 256);

  // Center dashed silver-white racing line
  roadCtx.fillStyle = '#e8eef7';
  for (let y = 8; y < 256; y += 64) {
    roadCtx.fillRect(62, y, 4, 34);
  }

  const road = new THREE.CanvasTexture(roadCanvas);
  road.colorSpace = THREE.SRGBColorSpace;
  road.wrapS = THREE.RepeatWrapping;
  road.wrapT = THREE.RepeatWrapping;
  road.magFilter = THREE.NearestFilter;
  road.minFilter = THREE.LinearMipmapLinearFilter;
  road.anisotropy = maxAnisotropy;

  // 2. Retro Rumble Curb Texture (Hot Pink & Silver)
  const [curbCanvas, curbCtx] = makeCanvas(64, 128);
  curbCtx.fillStyle = '#ff1f8f';
  curbCtx.fillRect(0, 0, 64, 64);
  curbCtx.fillStyle = '#e2e8f0';
  curbCtx.fillRect(0, 64, 64, 64);
  // Subtle PS2 dark seam
  curbCtx.fillStyle = 'rgba(16, 8, 32, 0.35)';
  curbCtx.fillRect(0, 0, 6, 128);
  curbCtx.fillRect(58, 0, 6, 128);

  const curb = new THREE.CanvasTexture(curbCanvas);
  curb.colorSpace = THREE.SRGBColorSpace;
  curb.wrapS = THREE.RepeatWrapping;
  curb.wrapT = THREE.RepeatWrapping;
  curb.magFilter = THREE.NearestFilter;
  curb.minFilter = THREE.LinearMipmapLinearFilter;
  curb.anisotropy = maxAnisotropy;

  // 3. Retro Coastal Ocean Texture (Deep Purple-Blue + Electric Cyan Grid Shimmer)
  const [oceanCanvas, oceanCtx] = makeCanvas(128, 128);
  const grad = oceanCtx.createLinearGradient(0, 0, 128, 128);
  grad.addColorStop(0, '#130b36');
  grad.addColorStop(0.5, '#1b1452');
  grad.addColorStop(1, '#10082c');
  oceanCtx.fillStyle = grad;
  oceanCtx.fillRect(0, 0, 128, 128);

  // Subtle retro wave pixel facets
  for (let i = 0; i < 60; i++) {
    const wx = (i * 47) % 120;
    const wy = (i * 83) % 124;
    oceanCtx.fillStyle = i % 3 === 0 ? 'rgba(0, 212, 255, 0.22)' : 'rgba(255, 31, 143, 0.14)';
    oceanCtx.fillRect(wx, wy, 10, 2);
  }

  // Crisp Y2K synth water grid lines
  oceanCtx.strokeStyle = 'rgba(0, 229, 255, 0.24)';
  oceanCtx.lineWidth = 1;
  oceanCtx.strokeRect(0.5, 0.5, 127, 127);
  oceanCtx.beginPath();
  oceanCtx.moveTo(64, 0);
  oceanCtx.lineTo(64, 128);
  oceanCtx.moveTo(0, 64);
  oceanCtx.lineTo(128, 64);
  oceanCtx.stroke();

  const ocean = new THREE.CanvasTexture(oceanCanvas);
  ocean.colorSpace = THREE.SRGBColorSpace;
  ocean.wrapS = THREE.RepeatWrapping;
  ocean.wrapT = THREE.RepeatWrapping;
  ocean.magFilter = THREE.NearestFilter;
  ocean.minFilter = THREE.LinearMipmapLinearFilter;
  ocean.anisotropy = maxAnisotropy;

  // 4. Start / Finish Gantry Banner Texture
  const [bannerCanvas, bannerCtx] = makeCanvas(512, 128);
  bannerCtx.fillStyle = '#14092a';
  bannerCtx.fillRect(0, 0, 512, 128);

  // Checkered top & bottom trim
  for (let x = 0; x < 512; x += 16) {
    const even = (x / 16) % 2 === 0;
    bannerCtx.fillStyle = even ? '#e2e8f0' : '#180c33';
    bannerCtx.fillRect(x, 0, 16, 14);
    bannerCtx.fillRect(x, 114, 16, 14);
  }

  // Neon gradient stripe
  const barGrad = bannerCtx.createLinearGradient(0, 0, 512, 0);
  barGrad.addColorStop(0, '#00e5ff');
  barGrad.addColorStop(0.5, '#ff1f8f');
  barGrad.addColorStop(1, '#00e5ff');
  bannerCtx.fillStyle = barGrad;
  bannerCtx.fillRect(0, 16, 512, 4);
  bannerCtx.fillRect(0, 108, 512, 4);

  bannerCtx.fillStyle = '#ffffff';
  bannerCtx.font = '900 44px "Orbitron", sans-serif';
  bannerCtx.textAlign = 'center';
  bannerCtx.textBaseline = 'middle';
  bannerCtx.fillText('NEON SLIDE', 256, 58);

  bannerCtx.fillStyle = '#00e5ff';
  bannerCtx.font = '700 15px "Orbitron", sans-serif';
  bannerCtx.fillText('COASTAL GRAND PRIX', 256, 92);

  const finishBanner = new THREE.CanvasTexture(bannerCanvas);
  finishBanner.colorSpace = THREE.SRGBColorSpace;
  finishBanner.magFilter = THREE.LinearFilter;
  finishBanner.anisotropy = maxAnisotropy;

  // 5. Palm Bark Low-Res PS2 Texture
  const [barkCanvas, barkCtx] = makeCanvas(32, 64);
  barkCtx.fillStyle = '#3b2442';
  barkCtx.fillRect(0, 0, 32, 64);
  for (let y = 0; y < 64; y += 8) {
    barkCtx.fillStyle = y % 16 === 0 ? '#57335e' : '#2a1830';
    barkCtx.fillRect(0, y, 32, 4);
  }
  const palmBark = new THREE.CanvasTexture(barkCanvas);
  palmBark.colorSpace = THREE.SRGBColorSpace;
  palmBark.wrapS = THREE.RepeatWrapping;
  palmBark.wrapT = THREE.RepeatWrapping;
  palmBark.magFilter = THREE.NearestFilter;

  // 6. Cockpit Dashboard Cluster Texture
  const [dashCanvas, dashCtx] = makeCanvas(256, 64);
  dashCtx.fillStyle = '#0e091f';
  dashCtx.fillRect(0, 0, 256, 64);
  dashCtx.strokeStyle = '#94a3b8';
  dashCtx.lineWidth = 2;
  dashCtx.strokeRect(4, 4, 248, 56);

  // Retro segmented tachometer bars
  for (let i = 0; i < 14; i++) {
    dashCtx.fillStyle = i < 9 ? '#00e5ff' : i < 12 ? '#a855f7' : '#ff1f8f';
    dashCtx.fillRect(18 + i * 11, 22, 8, 20);
  }
  // Mini horizon telemetry icon on right
  dashCtx.strokeStyle = '#ff1f8f';
  dashCtx.beginPath();
  dashCtx.arc(212, 32, 16, 0, Math.PI * 2);
  dashCtx.stroke();
  dashCtx.fillStyle = '#00e5ff';
  dashCtx.fillRect(200, 31, 24, 2);

  const dashboard = new THREE.CanvasTexture(dashCanvas);
  dashboard.colorSpace = THREE.SRGBColorSpace;
  dashboard.magFilter = THREE.NearestFilter;

  // 7. Radial Contact Shadow Texture
  const [shadowCanvas, shadowCtx] = makeCanvas(128, 128);
  const shadowGrad = shadowCtx.createRadialGradient(64, 64, 8, 64, 64, 62);
  shadowGrad.addColorStop(0, 'rgba(6, 2, 16, 0.85)');
  shadowGrad.addColorStop(0.55, 'rgba(6, 2, 16, 0.45)');
  shadowGrad.addColorStop(1, 'rgba(6, 2, 16, 0)');
  shadowCtx.fillStyle = shadowGrad;
  shadowCtx.fillRect(0, 0, 128, 128);

  const contactShadow = new THREE.CanvasTexture(shadowCanvas);

  return {
    road,
    curb,
    ocean,
    finishBanner,
    palmBark,
    dashboard,
    contactShadow,
    dispose: () => {
      road.dispose();
      curb.dispose();
      ocean.dispose();
      finishBanner.dispose();
      palmBark.dispose();
      dashboard.dispose();
      contactShadow.dispose();
    },
  };
}
