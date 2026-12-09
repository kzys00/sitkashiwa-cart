import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

export function createRoadTexture(anisotropy = 4): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  // Deep black asphalt base (基本道は黒色の道路)
  ctx.fillStyle = '#181A20';
  ctx.fillRect(0, 0, 512, 512);

  // Realistic asphalt aggregate grain & subtle tire wear tracks
  for (let i = 0; i < 5200; i++) {
    const x = (i * 73) % 512;
    const y = ((i * 197) + Math.floor(i / 7) * 13) % 512;
    const v = 20 + (i % 20);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(x, y, 2, 2);
  }
  ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
  ctx.fillRect(108, 0, 74, 512);
  ctx.fillRect(330, 0, 74, 512);

  // Red & white racing curb stripes at outer edges
  for (let y = 0; y < 512; y += 64) {
    const even = (y / 64) % 2 === 0;
    ctx.fillStyle = even ? '#DC2626' : '#F8FAFC';
    ctx.fillRect(0, y, 16, 64);
    ctx.fillRect(496, y, 16, 64);
  }

  // Crisp white shoulder lines
  ctx.fillStyle = '#E2E8F0';
  ctx.fillRect(22, 0, 10, 512);
  ctx.fillRect(480, 0, 10, 512);

  // Dashed amber center line
  ctx.fillStyle = '#F59E0B';
  for (let y = 16; y < 512; y += 96) {
    ctx.fillRect(251, y, 10, 52);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = anisotropy;
  return tex;
}

export function createPitHazardTexture(anisotropy = 4): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 64);
  ctx.fillStyle = '#111827';
  ctx.fillRect(0, 0, 256, 64);

  ctx.fillStyle = '#FACC15';
  for (let x = -64; x < 320; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 64);
    ctx.lineTo(x + 24, 64);
    ctx.lineTo(x + 56, 0);
    ctx.lineTo(x + 32, 0);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = anisotropy;
  return tex;
}

export function createCheckeredTexture(anisotropy = 4): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 128);
  const size = 32;
  for (let y = 0; y < 128; y += size) {
    for (let x = 0; x < 256; x += size) {
      const even = ((x / size) + (y / size)) % 2 === 0;
      ctx.fillStyle = even ? '#F8FAFC' : '#0F172A';
      ctx.fillRect(x, y, size, size);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = anisotropy;
  return tex;
}

export function createBuildingFacadeTexture(
  baseColor: string,
  anisotropy = 4
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle tile mortar & architectural concrete horizontal floor spandrels
  ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
  for (let y = 0; y < 256; y += 64) {
    ctx.fillRect(0, y, 256, 9);
  }
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  for (let y = 9; y < 256; y += 64) {
    ctx.fillRect(0, y, 256, 3);
  }

  // Classroom window grid with vertical mullions
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const wx = 12 + col * 60;
      const wy = 16 + row * 64;
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(wx - 2, wy - 2, 44, 36);
      ctx.fillStyle = '#38BDF8';
      ctx.fillRect(wx, wy, 40, 32);
      ctx.fillStyle = '#0284C7';
      ctx.fillRect(wx, wy + 18, 40, 14);
      // Mullion divider & reflection streak
      ctx.fillStyle = '#334155';
      ctx.fillRect(wx + 19, wy, 2, 32);
      ctx.fillStyle = 'rgba(255,255,255,0.32)';
      ctx.fillRect(wx + 3, wy + 3, 10, 24);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = anisotropy;
  return tex;
}

export function createGrassFieldTexture(anisotropy = 4): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#5B9A18';
  ctx.fillRect(0, 0, 512, 512);

  // Mowed athletic turf stripes
  ctx.fillStyle = '#6AA820';
  for (let y = 0; y < 512; y += 48) {
    ctx.fillRect(0, y, 512, 24);
  }

  // Soccer midfield markings + Baseball diamond in NE corner (matching satellite + diagram!)
  ctx.strokeStyle = 'rgba(255,255,255,0.72)';
  ctx.lineWidth = 3;
  ctx.strokeRect(48, 70, 260, 372);
  ctx.beginPath();
  ctx.arc(178, 256, 42, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#C29B61';
  ctx.beginPath();
  ctx.moveTo(375, 405);
  ctx.lineTo(465, 315);
  ctx.lineTo(375, 225);
  ctx.lineTo(285, 315);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(375, 405, 195, Math.PI * 1.15, Math.PI * 1.85);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

export function createRedTrackTexture(anisotropy = 4): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 512);
  ctx.fillStyle = '#B93822';
  ctx.fillRect(0, 0, 128, 512);

  // 4 crisp white athletic track lane lines
  ctx.fillStyle = '#F8FAFC';
  for (const x of [8, 36, 64, 92, 118]) {
    ctx.fillRect(x, 0, 3, 512);
  }
  // Finish / start tick marks
  for (let y = 40; y < 512; y += 128) {
    ctx.fillRect(8, y, 112, 4);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

export function createSandGroundTexture(anisotropy = 4): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 256);
  ctx.fillStyle = '#C9AC82';
  ctx.fillRect(0, 0, 512, 256);

  for (let i = 0; i < 2400; i++) {
    const x = (i * 59) % 512;
    const y = (i * 113) % 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(90,65,30,0.06)';
    ctx.fillRect(x, y, 2, 2);
  }

  // White court markings matching 第3グラウンド (tennis/handball + basketball court)
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 3; i++) {
    ctx.strokeRect(32 + i * 104, 42, 80, 172);
    ctx.beginPath();
    ctx.moveTo(32 + i * 104, 128);
    ctx.lineTo(112 + i * 104, 128);
    ctx.stroke();
  }
  // Basketball court on east side of 第3グラウンド
  ctx.strokeRect(356, 36, 124, 184);
  ctx.beginPath();
  ctx.arc(418, 128, 22, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

export function createTennisCourtTexture(anisotropy = 4): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#9A6345';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = '#F8FAFC';
  ctx.lineWidth = 3;
  for (let i = 0; i < 3; i++) {
    const cx = 18 + i * 78;
    ctx.strokeRect(cx, 24, 62, 208);
    ctx.beginPath();
    ctx.moveTo(cx, 128);
    ctx.lineTo(cx + 62, 128);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

export function createPoolWaterTexture(anisotropy = 4): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#0EA5E9';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle pool floor tile grid
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 256; i += 16) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
  }

  // Dark blue lane lines + floating red/white lane buoys
  for (let lane = 1; lane <= 5; lane++) {
    const lx = lane * (256 / 6);
    ctx.fillStyle = '#0369A1';
    ctx.fillRect(lx - 2, 14, 4, 228);
    ctx.fillStyle = '#F8FAFC';
    for (let y = 16; y < 240; y += 14) {
      ctx.fillRect(lx - 2, y, 4, 6);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

export function createGymFloorTexture(anisotropy = 4): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#D9A76A';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = 'rgba(120, 60, 15, 0.14)';
  for (let y = 0; y < 256; y += 16) {
    ctx.fillRect(0, y, 256, 2);
  }
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 4;
  ctx.strokeRect(24, 16, 208, 224);
  ctx.beginPath();
  ctx.arc(128, 128, 36, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(24, 128);
  ctx.lineTo(232, 128);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

export function createGarageFloorTexture(anisotropy = 4): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#1E2430';
  ctx.fillRect(0, 0, 512, 512);

  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  ctx.fillStyle = '#F59E0B';
  for (let x = 0; x < 512; x += 32) {
    ctx.fillRect(x, 0, 16, 8);
    ctx.fillRect(x, 504, 16, 8);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.anisotropy = anisotropy;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.65)');
  grad.addColorStop(0.6, 'rgba(0, 0, 0, 0.25)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSignTexture(
  text: string,
  bgColor = '#0F172A',
  fgColor = '#F8FAFC',
  accentColor = '#F59E0B'
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 128);
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, 512, 128);

  ctx.fillStyle = accentColor;
  ctx.fillRect(0, 0, 512, 12);
  ctx.fillRect(0, 116, 512, 12);

  ctx.fillStyle = fgColor;
  ctx.font = 'bold 42px "Noto Sans JP", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 66);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createItemBoxQuestionTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 128);
  const grad = ctx.createLinearGradient(0, 0, 128, 128);
  grad.addColorStop(0, '#F59E0B');
  grad.addColorStop(0.5, '#EC4899');
  grad.addColorStop(1, '#3B82F6');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 112, 112);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 76px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', 64, 68);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
