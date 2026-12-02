import * as THREE from 'three';

export interface ProceduralTextureSet {
  concreteMap: THREE.CanvasTexture;
  concreteBump: THREE.CanvasTexture;
  brickMap: THREE.CanvasTexture;
  brickBump: THREE.CanvasTexture;
  metalMap: THREE.CanvasTexture;
  asphaltMap: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  sidewalkMap: THREE.CanvasTexture;
  terrainMap: THREE.CanvasTexture;
  woodBoardMap: THREE.CanvasTexture;
  windowGlassMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createConcreteTextures(maxAniso: number): {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const rng = makeSeededRng(104729);

  // Base weathered brutalist concrete
  cCtx.fillStyle = '#7c7e78';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Subtle aggregate speckle
  for (let i = 0; i < 1800; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 1 + rng() * 2.4;
    const v = Math.floor(96 + rng() * 48);
    cCtx.fillStyle = `rgba(${v}, ${v + 1}, ${v - 2}, 0.22)`;
    cCtx.fillRect(x, y, r, r);
    const bv = Math.floor(90 + rng() * 80);
    bCtx.fillStyle = `rgba(${bv}, ${bv}, ${bv}, 0.28)`;
    bCtx.fillRect(x, y, r, r);
  }

  // Vertical rain-streak weathering & dampness
  for (let i = 0; i < 42; i++) {
    const x = rng() * size;
    const w = 4 + rng() * 18;
    const h = 90 + rng() * 300;
    const y = rng() * (size - h * 0.4);
    const grad = cCtx.createLinearGradient(0, y, 0, y + h);
    grad.addColorStop(0, 'rgba(42, 46, 40, 0.22)');
    grad.addColorStop(0.5, 'rgba(48, 52, 45, 0.12)');
    grad.addColorStop(1, 'rgba(48, 52, 45, 0)');
    cCtx.fillStyle = grad;
    cCtx.fillRect(x, y, w, h);
  }

  // Precast panel seams (4x4 grid)
  const step = size / 4;
  cCtx.strokeStyle = 'rgba(38, 40, 38, 0.48)';
  cCtx.lineWidth = 2;
  bCtx.strokeStyle = 'rgba(28, 28, 28, 0.85)';
  bCtx.lineWidth = 3;
  for (let g = 0; g <= size; g += step) {
    cCtx.beginPath();
    cCtx.moveTo(0, g);
    cCtx.lineTo(size, g);
    cCtx.stroke();
    cCtx.beginPath();
    cCtx.moveTo(g, 0);
    cCtx.lineTo(g, size);
    cCtx.stroke();

    bCtx.beginPath();
    bCtx.moveTo(0, g);
    bCtx.lineTo(size, g);
    bCtx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(g, 0);
    bCtx.lineTo(g, size);
    bCtx.stroke();
  }

  return {
    map: configureTexture(colorCanvas, true, maxAniso),
    bump: configureTexture(bumpCanvas, false, maxAniso),
  };
}

function createBrickTextures(maxAniso: number): {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const rng = makeSeededRng(22993);

  // Mortar base
  cCtx.fillStyle = '#53504c';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#383838';
  bCtx.fillRect(0, 0, size, size);

  const rows = 24;
  const cols = 12;
  const rowH = size / rows;
  const colW = size / cols;
  const mortar = 2;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset;
      const y = r * rowH;
      const tone = rng();
      const baseR = Math.floor(96 + tone * 26);
      const baseG = Math.floor(74 + tone * 18);
      const baseB = Math.floor(66 + tone * 14);
      cCtx.fillStyle = `rgb(${baseR}, ${baseG}, ${baseB})`;
      cCtx.fillRect(x + mortar * 0.5, y + mortar * 0.5, colW - mortar, rowH - mortar);

      const bv = Math.floor(155 + tone * 50);
      bCtx.fillStyle = `rgb(${bv}, ${bv}, ${bv})`;
      bCtx.fillRect(x + mortar * 0.5, y + mortar * 0.5, colW - mortar, rowH - mortar);
    }
  }

  // Soot & dampness streaks
  for (let i = 0; i < 35; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rad = 18 + rng() * 44;
    const grad = cCtx.createRadialGradient(x, y, 2, x, y, rad);
    grad.addColorStop(0, 'rgba(30, 30, 28, 0.34)');
    grad.addColorStop(1, 'rgba(30, 30, 28, 0)');
    cCtx.fillStyle = grad;
    cCtx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }

  return {
    map: configureTexture(colorCanvas, true, maxAniso),
    bump: configureTexture(bumpCanvas, false, maxAniso),
  };
}

function createMetalTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rng = makeSeededRng(7711);

  ctx.fillStyle = '#585c5e';
  ctx.fillRect(0, 0, size, size);

  // Corrugated ribs
  for (let x = 0; x < size; x += 8) {
    ctx.fillStyle = x % 16 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.16)';
    ctx.fillRect(x, 0, 4, size);
  }

  // Rust streaks
  for (let i = 0; i < 32; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const w = 6 + rng() * 20;
    const h = 24 + rng() * 70;
    ctx.fillStyle = 'rgba(104, 68, 46, 0.22)';
    ctx.fillRect(x, y, w, h);
  }

  return configureTexture(canvas, true, maxAniso);
}

function createAsphaltTextures(maxAniso: number): {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const rng = makeSeededRng(51903);

  cCtx.fillStyle = '#333638';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 2400; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const v = Math.floor(38 + rng() * 34);
    cCtx.fillStyle = `rgb(${v}, ${v + 1}, ${v + 2})`;
    cCtx.fillRect(x, y, 2, 2);

    const bv = Math.floor(70 + rng() * 110);
    bCtx.fillStyle = `rgb(${bv}, ${bv}, ${bv})`;
    bCtx.fillRect(x, y, 2, 2);
  }

  // Subtle hairline road cracks
  cCtx.strokeStyle = 'rgba(18, 20, 20, 0.65)';
  bCtx.strokeStyle = 'rgba(20, 20, 20, 0.85)';
  cCtx.lineWidth = 1.4;
  bCtx.lineWidth = 2;
  for (let c = 0; c < 14; c++) {
    let cx = rng() * size;
    let cy = rng() * size;
    cCtx.beginPath();
    bCtx.beginPath();
    cCtx.moveTo(cx, cy);
    bCtx.moveTo(cx, cy);
    for (let s = 0; s < 8; s++) {
      cx += (rng() - 0.5) * 34;
      cy += (rng() - 0.5) * 34;
      cCtx.lineTo(cx, cy);
      bCtx.lineTo(cx, cy);
    }
    cCtx.stroke();
    bCtx.stroke();
  }

  return {
    map: configureTexture(colorCanvas, true, maxAniso),
    bump: configureTexture(bumpCanvas, false, maxAniso),
  };
}

function createSidewalkTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rng = makeSeededRng(8821);

  ctx.fillStyle = '#686b65';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 2500; i++) {
    const v = Math.floor(90 + rng() * 32);
    ctx.fillStyle = `rgba(${v}, ${v + 2}, ${v - 2}, 0.25)`;
    ctx.fillRect(rng() * size, rng() * size, 2, 2);
  }

  // Mossy slab joints
  ctx.strokeStyle = 'rgba(48, 56, 42, 0.55)';
  ctx.lineWidth = 2;
  for (let g = 0; g <= size; g += 64) {
    ctx.beginPath();
    ctx.moveTo(0, g);
    ctx.lineTo(size, g);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(g, 0);
    ctx.lineTo(g, size);
    ctx.stroke();
  }

  return configureTexture(canvas, true, maxAniso);
}

function createTerrainTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rng = makeSeededRng(99317);

  ctx.fillStyle = '#474c3f';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 2800; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 1 + rng() * 3;
    const t = rng();
    if (t < 0.35) {
      ctx.fillStyle = 'rgba(84, 82, 66, 0.26)';
    } else if (t < 0.7) {
      ctx.fillStyle = 'rgba(58, 66, 50, 0.26)';
    } else {
      ctx.fillStyle = 'rgba(98, 96, 82, 0.2)';
    }
    ctx.fillRect(x, y, r, r);
  }

  return configureTexture(canvas, true, maxAniso, 28, 28);
}

function createWoodBoardTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rng = makeSeededRng(4119);

  ctx.fillStyle = '#5c4e41';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 22) {
    const shade = Math.floor(72 + rng() * 26);
    ctx.fillStyle = `rgb(${shade + 12}, ${shade + 2}, ${shade - 8})`;
    ctx.fillRect(0, y, size, 20);
    ctx.fillStyle = 'rgba(20, 16, 12, 0.6)';
    ctx.fillRect(0, y + 20, size, 2);
  }

  return configureTexture(canvas, true, maxAniso);
}

function createWindowGlassTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Subtle vertical sky-to-interior gradient
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#c6d1d6');
  grad.addColorStop(0.5, '#8c99a0');
  grad.addColorStop(1, '#646e75');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Dusty lower corners
  ctx.fillStyle = 'rgba(34, 38, 36, 0.32)';
  ctx.fillRect(0, size * 0.74, size, size * 0.26);

  // Crisp symmetrical window mullions (2x2 casement)
  ctx.fillStyle = '#181a1b';
  ctx.fillRect(size * 0.455, 0, size * 0.09, size);
  ctx.fillRect(0, size * 0.35, size, size * 0.08);

  return configureTexture(canvas, true, maxAniso);
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.5,
    size * 0.08,
    size * 0.5,
    size * 0.5,
    size * 0.5,
  );
  grad.addColorStop(0, 'rgba(10, 12, 12, 0.75)');
  grad.addColorStop(0.55, 'rgba(10, 12, 12, 0.32)');
  grad.addColorStop(1, 'rgba(10, 12, 12, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextureSet(maxAnisotropy: number): ProceduralTextureSet {
  const concrete = createConcreteTextures(maxAnisotropy);
  const brick = createBrickTextures(maxAnisotropy);
  const metalMap = createMetalTexture(maxAnisotropy);
  const asphalt = createAsphaltTextures(maxAnisotropy);
  const sidewalkMap = createSidewalkTexture(maxAnisotropy);
  const terrainMap = createTerrainTexture(maxAnisotropy);
  const woodBoardMap = createWoodBoardTexture(maxAnisotropy);
  const windowGlassMap = createWindowGlassTexture(maxAnisotropy);
  const contactShadowMap = createContactShadowTexture();

  const all = [
    concrete.map,
    concrete.bump,
    brick.map,
    brick.bump,
    metalMap,
    asphalt.map,
    asphalt.bump,
    sidewalkMap,
    terrainMap,
    woodBoardMap,
    windowGlassMap,
    contactShadowMap,
  ];

  return {
    concreteMap: concrete.map,
    concreteBump: concrete.bump,
    brickMap: brick.map,
    brickBump: brick.bump,
    metalMap,
    asphaltMap: asphalt.map,
    asphaltBump: asphalt.bump,
    sidewalkMap,
    terrainMap,
    woodBoardMap,
    windowGlassMap,
    contactShadowMap,
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}
