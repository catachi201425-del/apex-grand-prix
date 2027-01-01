import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

export interface ProceduralTexturePack {
  asphaltMap: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  curbMap: THREE.CanvasTexture;
  gravelMap: THREE.CanvasTexture;
  grassMap: THREE.CanvasTexture;
  carbonMap: THREE.CanvasTexture;
  checkeredMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  smokeSprite: THREE.CanvasTexture;
  sparkSprite: THREE.CanvasTexture;
  bannerMap: THREE.CanvasTexture;
  crowdTierMap: THREE.CanvasTexture;
  jumbotronMap: THREE.CanvasTexture;
  barkMap: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(
  renderer: THREE.WebGLRenderer,
  curbColorA: string,
  curbColorB: string,
  groundColor: string,
  secondaryGroundColor: string
): ProceduralTexturePack {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const allTextures: THREE.CanvasTexture[] = [];

  const register = (tex: THREE.CanvasTexture, srgb: boolean, repeatX = 1, repeatY = 1) => {
    if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = maxAniso;
    tex.needsUpdate = true;
    allTextures.push(tex);
    return tex;
  };

  // Asphalt albedo (512x512) with subtle aggregate noise, rubbered racing line & white edge lines
  const [asphCanvas, actx] = makeCanvas(512, 512);
  actx.fillStyle = '#2a2e35';
  actx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 18000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 30 + Math.floor(Math.random() * 34);
    actx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    actx.fillRect(x, y, 2, 2);
  }
  // Darker rubbered racing groove along center
  const groove = actx.createLinearGradient(0, 0, 512, 0);
  groove.addColorStop(0.0, 'rgba(0,0,0,0.0)');
  groove.addColorStop(0.28, 'rgba(10,12,15,0.28)');
  groove.addColorStop(0.5, 'rgba(8,10,12,0.34)');
  groove.addColorStop(0.72, 'rgba(10,12,15,0.28)');
  groove.addColorStop(1.0, 'rgba(0,0,0,0.0)');
  actx.fillStyle = groove;
  actx.fillRect(0, 0, 512, 512);
  // Crisp white track edge lines
  actx.fillStyle = '#e6eaf0';
  actx.fillRect(10, 0, 12, 512);
  actx.fillRect(490, 0, 12, 512);
  const asphaltMap = register(new THREE.CanvasTexture(asphCanvas), true, 1, 1);

  // Asphalt roughness map (darker = shinier in rubber groove)
  const [rCanvas, rctx] = makeCanvas(256, 256);
  rctx.fillStyle = '#c8c8c8';
  rctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 6000; i++) {
    const g = 165 + Math.floor(Math.random() * 65);
    rctx.fillStyle = `rgb(${g},${g},${g})`;
    rctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const asphaltRoughness = register(new THREE.CanvasTexture(rCanvas), false, 1, 1);

  // Asphalt bump map
  const [bCanvas, bctx] = makeCanvas(256, 256);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 8000; i++) {
    const g = 90 + Math.floor(Math.random() * 90);
    bctx.fillStyle = `rgb(${g},${g},${g})`;
    bctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const asphaltBump = register(new THREE.CanvasTexture(bCanvas), false, 1, 1);

  // Curb alternating stripes
  const [cCanvas, cctx] = makeCanvas(128, 256);
  cctx.fillStyle = curbColorA;
  cctx.fillRect(0, 0, 128, 128);
  cctx.fillStyle = curbColorB;
  cctx.fillRect(0, 128, 128, 128);
  // Subtle ribbed bevel shadow
  cctx.fillStyle = 'rgba(0,0,0,0.16)';
  cctx.fillRect(0, 0, 18, 256);
  const curbMap = register(new THREE.CanvasTexture(cCanvas), true, 1, 1);

  // Gravel trap texture
  const [gCanvas, gctx] = makeCanvas(256, 256);
  gctx.fillStyle = '#a89f87';
  gctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5500; i++) {
    const v = 135 + Math.floor(Math.random() * 55);
    gctx.fillStyle = `rgb(${v + 12},${v + 5},${v - 10})`;
    gctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 2);
  }
  const gravelMap = register(new THREE.CanvasTexture(gCanvas), true, 1, 1);

  // Ground grass / coastal soil with mowing stripes
  const [grCanvas, grctx] = makeCanvas(512, 512);
  grctx.fillStyle = groundColor;
  grctx.fillRect(0, 0, 512, 512);
  grctx.fillStyle = secondaryGroundColor;
  for (let y = 0; y < 512; y += 64) {
    grctx.fillRect(0, y, 512, 32);
  }
  for (let i = 0; i < 9000; i++) {
    grctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.045)';
    grctx.fillRect(Math.random() * 512, Math.random() * 512, 3, 3);
  }
  const grassMap = register(new THREE.CanvasTexture(grCanvas), true, 24, 24);

  // Carbon fiber weave for chassis, halo & wings
  const [cbCanvas, cbctx] = makeCanvas(64, 64);
  cbctx.fillStyle = '#14171d';
  cbctx.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 8) {
    for (let x = 0; x < 64; x += 8) {
      const even = ((x + y) / 8) % 2 === 0;
      cbctx.fillStyle = even ? '#21262f' : '#101318';
      cbctx.fillRect(x, y, 6, 4);
      cbctx.fillStyle = even ? '#181c23' : '#262b35';
      cbctx.fillRect(x + 2, y + 4, 6, 4);
    }
  }
  const carbonMap = register(new THREE.CanvasTexture(cbCanvas), true, 6, 6);

  // Checkered start/finish line
  const [chkCanvas, chkctx] = makeCanvas(256, 128);
  const sq = 16;
  for (let y = 0; y < 128; y += sq) {
    for (let x = 0; x < 256; x += sq) {
      chkctx.fillStyle = ((x / sq) + (y / sq)) % 2 === 0 ? '#f8fafc' : '#11141a';
      chkctx.fillRect(x, y, sq, sq);
    }
  }
  const checkeredMap = register(new THREE.CanvasTexture(chkCanvas), true, 1, 1);

  // Soft radial contact shadow under car
  const [csCanvas, csctx] = makeCanvas(256, 256);
  const grad = csctx.createRadialGradient(128, 128, 20, 128, 128, 120);
  grad.addColorStop(0.0, 'rgba(0,0,0,0.68)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.34)');
  grad.addColorStop(1.0, 'rgba(0,0,0,0.0)');
  csctx.fillStyle = grad;
  csctx.fillRect(0, 0, 256, 256);
  const contactShadowMap = new THREE.CanvasTexture(csCanvas);
  contactShadowMap.colorSpace = THREE.SRGBColorSpace;
  allTextures.push(contactShadowMap);

  // Soft smoke puff sprite
  const [smCanvas, smctx] = makeCanvas(128, 128);
  const smGrad = smctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  smGrad.addColorStop(0.0, 'rgba(240,244,250,0.75)');
  smGrad.addColorStop(0.5, 'rgba(220,226,236,0.35)');
  smGrad.addColorStop(1.0, 'rgba(200,208,220,0.0)');
  smctx.fillStyle = smGrad;
  smctx.fillRect(0, 0, 128, 128);
  const smokeSprite = new THREE.CanvasTexture(smCanvas);
  smokeSprite.colorSpace = THREE.SRGBColorSpace;
  allTextures.push(smokeSprite);

  // Hot spark sprite
  const [spCanvas, spctx] = makeCanvas(64, 64);
  const spGrad = spctx.createRadialGradient(32, 32, 2, 32, 32, 28);
  spGrad.addColorStop(0.0, 'rgba(255,255,220,1.0)');
  spGrad.addColorStop(0.4, 'rgba(255,180,50,0.9)');
  spGrad.addColorStop(1.0, 'rgba(255,80,0,0.0)');
  spctx.fillStyle = spGrad;
  spctx.fillRect(0, 0, 64, 64);
  const sparkSprite = new THREE.CanvasTexture(spCanvas);
  sparkSprite.colorSpace = THREE.SRGBColorSpace;
  allTextures.push(sparkSprite);

  // Sponsor / trackside barrier banner (fictional motorsport branding)
  const [bnCanvas, bnctx] = makeCanvas(512, 96);
  bnctx.fillStyle = '#121722';
  bnctx.fillRect(0, 0, 512, 96);
  bnctx.fillStyle = '#e63946';
  bnctx.fillRect(0, 0, 512, 10);
  bnctx.fillRect(0, 86, 512, 10);
  bnctx.fillStyle = '#f8fafc';
  bnctx.font = 'bold 42px Oxanium, sans-serif';
  bnctx.textAlign = 'center';
  bnctx.textBaseline = 'middle';
  bnctx.fillText('APEX GP  ·  PIRELLA  ·  VELOX', 256, 50);
  const bannerMap = register(new THREE.CanvasTexture(bnCanvas), true, 1, 1);

  // Realistic stadium crowd seating texture (thousands of colorful spectators in tiered rows + aisles)
  const [stCanvas, stctx] = makeCanvas(512, 256);
  stctx.fillStyle = '#1e2633';
  stctx.fillRect(0, 0, 512, 256);
  const spectatorColors = ['#ef4444', '#f8fafc', '#3b82f6', '#f59e0b', '#10b981', '#e2e8f0', '#a855f7', '#0ea5e9', '#1e293b'];
  for (let row = 0; row < 16; row++) {
    const y = row * 16;
    // Concrete step riser shadow
    stctx.fillStyle = '#141a24';
    stctx.fillRect(0, y + 12, 512, 4);
    for (let seat = 0; seat < 64; seat++) {
      const x = seat * 8;
      // Vertical concrete stair aisles every 16 seats
      if (seat % 16 === 0) {
        stctx.fillStyle = '#475569';
        stctx.fillRect(x, y, 8, 16);
        continue;
      }
      // Subtle empty seat variation
      const hash = Math.sin((row * 97 + seat * 31) * 1.37) * 10000;
      const rand = hash - Math.floor(hash);
      if (rand < 0.14) {
        stctx.fillStyle = '#253042';
        stctx.fillRect(x + 1, y + 3, 6, 8);
      } else {
        stctx.fillStyle = spectatorColors[Math.floor(rand * spectatorColors.length)];
        stctx.fillRect(x + 1, y + 4, 6, 8);
        // Tiny head dot
        stctx.fillStyle = rand > 0.65 ? '#f1c27d' : rand > 0.35 ? '#c68642' : '#ffdbac';
        stctx.fillRect(x + 2, y + 1, 4, 3);
      }
    }
  }
  const crowdTierMap = register(new THREE.CanvasTexture(stCanvas), true, 4, 2);

  // Giant LED Jumbotron broadcast screen texture
  const [jbCanvas, jbctx] = makeCanvas(512, 256);
  const jbGrad = jbctx.createLinearGradient(0, 0, 512, 256);
  jbGrad.addColorStop(0, '#0a101d');
  jbGrad.addColorStop(0.55, '#132038');
  jbGrad.addColorStop(1, '#1e1020');
  jbctx.fillStyle = jbGrad;
  jbctx.fillRect(0, 0, 512, 256);
  jbctx.fillStyle = '#e63946';
  jbctx.fillRect(0, 0, 512, 18);
  jbctx.fillRect(0, 238, 512, 18);
  jbctx.fillStyle = '#f8fafc';
  jbctx.font = 'bold 46px Oxanium, sans-serif';
  jbctx.textAlign = 'center';
  jbctx.fillText('APEX GRAND PRIX', 256, 86);
  jbctx.fillStyle = '#f59e0b';
  jbctx.font = 'bold 28px monospace';
  jbctx.fillText('LIVE TIMING  ·  WORLD SERIES', 256, 134);
  // Decorative live speed bar & sector tiles
  jbctx.fillStyle = '#10b981';
  jbctx.fillRect(58, 166, 118, 36);
  jbctx.fillStyle = '#3b82f6';
  jbctx.fillRect(197, 166, 118, 36);
  jbctx.fillStyle = '#e63946';
  jbctx.fillRect(336, 166, 118, 36);
  jbctx.fillStyle = '#f8fafc';
  jbctx.font = 'bold 20px monospace';
  jbctx.fillText('S1 FAST', 117, 191);
  jbctx.fillText('S2 LIVE', 256, 191);
  jbctx.fillText('DRS ON', 395, 191);
  const jumbotronMap = register(new THREE.CanvasTexture(jbCanvas), true, 1, 1);

  // Tree bark texture
  const [bkCanvas, bkctx] = makeCanvas(64, 128);
  bkctx.fillStyle = '#4e3524';
  bkctx.fillRect(0, 0, 64, 128);
  for (let i = 0; i < 90; i++) {
    bkctx.fillStyle = i % 2 === 0 ? '#3a2518' : '#614330';
    bkctx.fillRect(Math.random() * 64, Math.random() * 128, 3 + Math.random() * 4, 18 + Math.random() * 24);
  }
  const barkMap = register(new THREE.CanvasTexture(bkCanvas), true, 1, 2);

  return {
    asphaltMap,
    asphaltRoughness,
    asphaltBump,
    curbMap,
    gravelMap,
    grassMap,
    carbonMap,
    checkeredMap,
    contactShadowMap,
    smokeSprite,
    sparkSprite,
    bannerMap,
    crowdTierMap,
    jumbotronMap,
    barkMap,
    dispose: () => {
      for (const tex of allTextures) tex.dispose();
    },
  };
}

export function createNumberDecalTexture(number: number, bgHex: string, fgHex = '#ffffff'): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 128);
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = fgHex;
  ctx.font = '900 72px Oxanium, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(number), 64, 68);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createBrakingBoardTexture(distance: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 128);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 116, 116);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 54px Oxanium, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(distance), 64, 68);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
