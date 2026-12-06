import * as THREE from 'three';

export interface MaterialTextureSet {
  snowAlbedo: THREE.CanvasTexture;
  snowNormal: THREE.DataTexture;
  snowRoughness: THREE.CanvasTexture;
  barkAlbedo: THREE.CanvasTexture;
  barkNormal: THREE.DataTexture;
  woodAlbedo: THREE.CanvasTexture;
  woodNormal: THREE.DataTexture;
  floorWoodAlbedo: THREE.CanvasTexture;
  floorWoodNormal: THREE.DataTexture;
  rustAlbedo: THREE.CanvasTexture;
  rustNormal: THREE.DataTexture;
  rockAlbedo: THREE.CanvasTexture;
  rockNormal: THREE.DataTexture;
  paperMapTex: THREE.CanvasTexture;
  footprintAlpha: THREE.CanvasTexture;
  snowParticle: THREE.CanvasTexture;
  disposeAll: () => void;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function heightToNormalDataTexture(
  size: number,
  heightFn: (u: number, v: number) => number,
  strength: number
): THREE.DataTexture {
  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      heights[y * size + x] = heightFn(x / size, y / size);
    }
  }

  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const xL = (x - 1 + size) % size;
      const xR = (x + 1) % size;
      const yD = (y - 1 + size) % size;
      const yU = (y + 1) % size;

      const dX = (heights[y * size + xR] - heights[y * size + xL]) * strength;
      const dY = (heights[yU * size + x] - heights[yD * size + x]) * strength;

      let nx = -dX;
      let ny = -dY;
      let nz = 1.0;
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx /= len;
      ny /= len;
      nz /= len;

      const idx = (y * size + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

export function createProceduralTextureSet(maxAnisotropy: number): MaterialTextureSet {
  const rand = seededRand(40291);

  // 1. Snow Albedo + Roughness + Normal
  const [snowCanvas, sCtx] = makeCanvas(512);
  sCtx.fillStyle = '#c4d2e3';
  sCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 6500; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 1 + rand() * 5;
    const shade = 188 + Math.floor(rand() * 62);
    sCtx.fillStyle = `rgba(${shade - 10}, ${shade}, ${Math.min(255, shade + 12)}, 0.18)`;
    sCtx.beginPath();
    sCtx.arc(x, y, r, 0, Math.PI * 2);
    sCtx.fill();
  }
  const snowAlbedo = new THREE.CanvasTexture(snowCanvas);
  snowAlbedo.wrapS = snowAlbedo.wrapT = THREE.RepeatWrapping;
  snowAlbedo.repeat.set(34, 34);
  snowAlbedo.colorSpace = THREE.SRGBColorSpace;
  snowAlbedo.anisotropy = maxAnisotropy;

  const [snowRoughCanvas, srCtx] = makeCanvas(256);
  srCtx.fillStyle = '#b4b4b4';
  srCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4500; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const v = rand() > 0.87 ? 38 : 145 + Math.floor(rand() * 88);
    srCtx.fillStyle = `rgb(${v},${v},${v})`;
    srCtx.fillRect(x, y, 2, 2);
  }
  const snowRoughness = new THREE.CanvasTexture(snowRoughCanvas);
  snowRoughness.wrapS = snowRoughness.wrapT = THREE.RepeatWrapping;
  snowRoughness.repeat.set(34, 34);
  snowRoughness.colorSpace = THREE.NoColorSpace;

  const snowNormal = heightToNormalDataTexture(
    256,
    (u, v) => {
      const a = Math.sin(u * Math.PI * 6) * Math.cos(v * Math.PI * 4) * 0.4;
      const b = Math.sin((u + v) * Math.PI * 16) * 0.15;
      const c = Math.cos(u * Math.PI * 32) * Math.sin(v * Math.PI * 28) * 0.08;
      return a + b + c;
    },
    1.9
  );
  snowNormal.repeat.set(34, 34);

  // 2. Pine Bark Albedo & Normal
  const [barkCanvas, bCtx] = makeCanvas(256);
  bCtx.fillStyle = '#281d15';
  bCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 160; i++) {
    const x = rand() * 256;
    const w = 3 + rand() * 10;
    const v = 22 + Math.floor(rand() * 34);
    bCtx.fillStyle = `rgb(${v + 12}, ${v + 4}, ${v})`;
    bCtx.fillRect(x, 0, w, 256);
  }
  for (let i = 0; i < 900; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    bCtx.fillStyle = rand() > 0.5 ? 'rgba(18,12,10,0.42)' : 'rgba(95,78,66,0.22)';
    bCtx.fillRect(x, y, 2 + rand() * 4, 8 + rand() * 20);
  }
  const barkAlbedo = new THREE.CanvasTexture(barkCanvas);
  barkAlbedo.wrapS = barkAlbedo.wrapT = THREE.RepeatWrapping;
  barkAlbedo.repeat.set(2, 4);
  barkAlbedo.colorSpace = THREE.SRGBColorSpace;
  barkAlbedo.anisotropy = maxAnisotropy;

  const barkNormal = heightToNormalDataTexture(
    128,
    (u, v) => Math.sin(u * Math.PI * 22) * 0.55 + Math.sin(v * Math.PI * 8 + u * 6) * 0.25,
    3.2
  );
  barkNormal.repeat.set(2, 4);

  // 3. Weathered Exterior Cabin Timber
  const [woodCanvas, wCtx] = makeCanvas(512);
  wCtx.fillStyle = '#423124';
  wCtx.fillRect(0, 0, 512, 512);
  const plankCount = 8;
  const plankH = 512 / plankCount;
  for (let p = 0; p < plankCount; p++) {
    const py = p * plankH;
    const tone = 50 + Math.floor(rand() * 28);
    wCtx.fillStyle = `rgb(${tone + 18}, ${tone + 5}, ${tone - 8})`;
    wCtx.fillRect(0, py + 2, 512, plankH - 4);
    wCtx.fillStyle = '#160f0a';
    wCtx.fillRect(0, py, 512, 3);
    for (let g = 0; g < 38; g++) {
      const gy = py + 4 + rand() * (plankH - 8);
      wCtx.fillStyle = rand() > 0.5 ? 'rgba(20,12,8,0.34)' : 'rgba(115,94,74,0.16)';
      wCtx.fillRect(0, gy, 512, 1 + rand() * 2);
    }
  }
  const woodAlbedo = new THREE.CanvasTexture(woodCanvas);
  woodAlbedo.wrapS = woodAlbedo.wrapT = THREE.RepeatWrapping;
  woodAlbedo.colorSpace = THREE.SRGBColorSpace;
  woodAlbedo.anisotropy = maxAnisotropy;

  const woodNormal = heightToNormalDataTexture(
    256,
    (u, v) => {
      const seam = Math.abs(((v * 8) % 1) - 0.5) > 0.46 ? -0.9 : 0.0;
      const grain = Math.sin(v * Math.PI * 48 + Math.sin(u * Math.PI * 4) * 2.0) * 0.2;
      return seam + grain;
    },
    3.5
  );

  // 4. Interior Wooden Floorboards (vertical planks with knots & dust)
  const [floorCanvas, fCtx] = makeCanvas(512);
  fCtx.fillStyle = '#36271c';
  fCtx.fillRect(0, 0, 512, 512);
  const fPlanks = 10;
  const fW = 512 / fPlanks;
  for (let p = 0; p < fPlanks; p++) {
    const px = p * fW;
    const tone = 46 + Math.floor(rand() * 22);
    fCtx.fillStyle = `rgb(${tone + 16}, ${tone + 5}, ${tone - 6})`;
    fCtx.fillRect(px + 2, 0, fW - 4, 512);
    fCtx.fillStyle = '#120c08';
    fCtx.fillRect(px, 0, 2, 512);
    for (let g = 0; g < 24; g++) {
      const gx = px + 4 + rand() * (fW - 8);
      fCtx.fillStyle = 'rgba(18,12,8,0.28)';
      fCtx.fillRect(gx, 0, 1 + rand() * 1.5, 512);
    }
  }
  const floorWoodAlbedo = new THREE.CanvasTexture(floorCanvas);
  floorWoodAlbedo.wrapS = floorWoodAlbedo.wrapT = THREE.RepeatWrapping;
  floorWoodAlbedo.repeat.set(2, 2);
  floorWoodAlbedo.colorSpace = THREE.SRGBColorSpace;
  floorWoodAlbedo.anisotropy = maxAnisotropy;

  const floorWoodNormal = heightToNormalDataTexture(
    256,
    (u, v) => {
      const seam = Math.abs(((u * 10) % 1) - 0.5) > 0.47 ? -0.85 : 0.0;
      const grain = Math.sin(u * Math.PI * 52 + Math.sin(v * Math.PI * 3) * 2.0) * 0.18;
      return seam + grain;
    },
    3.2
  );
  floorWoodNormal.repeat.set(2, 2);

  // 5. Rusted Oxidized Metal (for vehicles, stoves, cans)
  const [rustCanvas, ruCtx] = makeCanvas(256);
  ruCtx.fillStyle = '#47362e';
  ruCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2200; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const s = 2 + rand() * 7;
    const isRust = rand() > 0.42;
    ruCtx.fillStyle = isRust
      ? `rgba(${95 + Math.floor(rand() * 55)}, ${46 + Math.floor(rand() * 28)}, ${26 + Math.floor(rand() * 14)}, 0.42)`
      : `rgba(${52 + Math.floor(rand() * 26)}, ${58 + Math.floor(rand() * 26)}, ${64 + Math.floor(rand() * 26)}, 0.35)`;
    ruCtx.fillRect(x, y, s, s * 0.8);
  }
  const rustAlbedo = new THREE.CanvasTexture(rustCanvas);
  rustAlbedo.wrapS = rustAlbedo.wrapT = THREE.RepeatWrapping;
  rustAlbedo.colorSpace = THREE.SRGBColorSpace;
  rustAlbedo.anisotropy = maxAnisotropy;

  const rustNormal = heightToNormalDataTexture(
    128,
    (u, v) => Math.sin(u * Math.PI * 18) * Math.cos(v * Math.PI * 22) * 0.42,
    2.8
  );

  // 6. Granite Mountain Rock
  const [rockCanvas, rCtx] = makeCanvas(256);
  rCtx.fillStyle = '#363c46';
  rCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2400; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const s = 2 + rand() * 8;
    const v = 38 + Math.floor(rand() * 48);
    rCtx.fillStyle = `rgba(${v}, ${v + 4}, ${v + 10}, 0.35)`;
    rCtx.fillRect(x, y, s, s * 0.7);
  }
  const rockAlbedo = new THREE.CanvasTexture(rockCanvas);
  rockAlbedo.wrapS = rockAlbedo.wrapT = THREE.RepeatWrapping;
  rockAlbedo.colorSpace = THREE.SRGBColorSpace;
  rockAlbedo.anisotropy = maxAnisotropy;

  const rockNormal = heightToNormalDataTexture(
    128,
    (u, v) =>
      Math.sin(u * Math.PI * 10) * Math.cos(v * Math.PI * 10) * 0.5 +
      Math.sin((u * 2.1 - v * 1.7) * Math.PI * 14) * 0.3,
    3.6
  );

  // 7. Wall Paper Map Texture
  const [mapCanvas, mCtx] = makeCanvas(256);
  mCtx.fillStyle = '#c8bca2';
  mCtx.fillRect(0, 0, 256, 256);
  mCtx.strokeStyle = 'rgba(72, 60, 44, 0.45)';
  mCtx.lineWidth = 1.5;
  for (let r = 24; r < 120; r += 22) {
    mCtx.beginPath();
    mCtx.ellipse(128, 128, r, r * 0.68, 0.3, 0, Math.PI * 2);
    mCtx.stroke();
  }
  mCtx.strokeStyle = '#992b22';
  mCtx.lineWidth = 3;
  mCtx.beginPath();
  mCtx.moveTo(42, 215);
  mCtx.bezierCurveTo(95, 165, 155, 118, 178, 38);
  mCtx.stroke();
  // Crossed out X
  mCtx.beginPath();
  mCtx.moveTo(92, 132);
  mCtx.lineTo(122, 162);
  mCtx.moveTo(122, 132);
  mCtx.lineTo(92, 162);
  mCtx.stroke();
  const paperMapTex = new THREE.CanvasTexture(mapCanvas);
  paperMapTex.colorSpace = THREE.SRGBColorSpace;
  paperMapTex.anisotropy = maxAnisotropy;

  // 8. Snow Footprint Decal Alpha
  const [fpCanvas, fpCtx] = makeCanvas(128);
  fpCtx.clearRect(0, 0, 128, 128);
  const grad = fpCtx.createRadialGradient(64, 64, 10, 64, 64, 52);
  grad.addColorStop(0, 'rgba(10, 16, 28, 0.78)');
  grad.addColorStop(0.58, 'rgba(20, 30, 48, 0.48)');
  grad.addColorStop(1, 'rgba(20, 30, 48, 0.0)');
  fpCtx.fillStyle = grad;
  fpCtx.beginPath();
  fpCtx.ellipse(64, 54, 24, 34, 0, 0, Math.PI * 2);
  fpCtx.ellipse(64, 96, 18, 16, 0, 0, Math.PI * 2);
  fpCtx.fill();
  const footprintAlpha = new THREE.CanvasTexture(fpCanvas);
  footprintAlpha.colorSpace = THREE.SRGBColorSpace;

  // 9. Soft Snow Particle Sprite
  const [spCanvas, spCtx] = makeCanvas(64);
  const spGrad = spCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
  spGrad.addColorStop(0, 'rgba(235, 244, 255, 0.92)');
  spGrad.addColorStop(0.4, 'rgba(195, 218, 242, 0.48)');
  spGrad.addColorStop(1, 'rgba(160, 190, 225, 0.0)');
  spCtx.fillStyle = spGrad;
  spCtx.fillRect(0, 0, 64, 64);
  const snowParticle = new THREE.CanvasTexture(spCanvas);
  snowParticle.colorSpace = THREE.SRGBColorSpace;

  return {
    snowAlbedo,
    snowNormal,
    snowRoughness,
    barkAlbedo,
    barkNormal,
    woodAlbedo,
    woodNormal,
    floorWoodAlbedo,
    floorWoodNormal,
    rustAlbedo,
    rustNormal,
    rockAlbedo,
    rockNormal,
    paperMapTex,
    footprintAlpha,
    snowParticle,
    disposeAll: () => {
      snowAlbedo.dispose();
      snowNormal.dispose();
      snowRoughness.dispose();
      barkAlbedo.dispose();
      barkNormal.dispose();
      woodAlbedo.dispose();
      woodNormal.dispose();
      floorWoodAlbedo.dispose();
      floorWoodNormal.dispose();
      rustAlbedo.dispose();
      rustNormal.dispose();
      rockAlbedo.dispose();
      rockNormal.dispose();
      paperMapTex.dispose();
      footprintAlpha.dispose();
      snowParticle.dispose();
    },
  };
}
