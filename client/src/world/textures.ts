import * as THREE from 'three';

/** All textures are generated procedurally at startup: zero download, tiny memory. */

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')!] as const;
}

function tex(c: HTMLCanvasElement, repeat = true, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/**
 * Facade tile: 4×4 windows. Pixel (0,0) is plain wall so roofs can sample it.
 * Returns diffuse (white wall, dark glass — tinted by vertex colour) and an emissive map
 * with a random subset of windows lit for night time.
 */
export function facadeTextures() {
  const S = 256, N = 4, cell = S / N;
  const [c, g] = canvas(S, S);
  const [e, ge] = canvas(S, S);
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, S, S);
  ge.fillStyle = '#000000'; ge.fillRect(0, 0, S, S);
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const x = i * cell + cell * 0.22, y = j * cell + cell * 0.18, w = cell * 0.56, h = cell * 0.6;
    g.fillStyle = '#2c3a44'; g.fillRect(x, y, w, h);
    g.fillStyle = '#56707e'; g.fillRect(x + 2, y + 2, w - 4, h * 0.45);
    g.fillStyle = '#d8d8d8'; g.fillRect(x - 3, y + h, w + 6, 4); // sill
    if (Math.random() < 0.38) {
      ge.fillStyle = Math.random() < 0.7 ? '#ffd27a' : '#bfe3ff';
      ge.fillRect(x + 2, y + 2, w - 4, h - 4);
    }
  }
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 6, 6);
  ge.fillStyle = '#000000'; ge.fillRect(0, 0, 6, 6);
  return { map: tex(c), emissive: tex(e) };
}

export function asphaltTexture() {
  const S = 128;
  const [c, g] = canvas(S, S);
  g.fillStyle = '#3a3a3c'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 1400; i++) {
    const v = 40 + Math.random() * 40;
    g.fillStyle = `rgb(${v},${v},${v + 2})`;
    g.fillRect(Math.random() * S, Math.random() * S, 1.5, 1.5);
  }
  return tex(c);
}

export function sandTexture() {
  const S = 128;
  const [c, g] = canvas(S, S);
  g.fillStyle = '#d9c39a'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 2000; i++) {
    const v = Math.random() * 30 - 15;
    g.fillStyle = `rgb(${217 + v},${195 + v},${154 + v})`;
    g.fillRect(Math.random() * S, Math.random() * S, 1, 1);
  }
  return tex(c);
}

export function waterNormalTexture() {
  const S = 128;
  const [c, g] = canvas(S, S);
  const img = g.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const a = Math.sin((x / S) * Math.PI * 4 + Math.sin((y / S) * Math.PI * 2) * 1.5);
    const b = Math.cos((y / S) * Math.PI * 6 + Math.cos((x / S) * Math.PI * 2) * 1.2);
    const i = (y * S + x) * 4;
    img.data[i] = 128 + a * 40; img.data[i + 1] = 128 + b * 40; img.data[i + 2] = 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return tex(c, true, false);
}

/** Angolan flag: red over black, yellow half-cog, machete and star (simplified emblem). */
export function angolaFlagTexture() {
  const [c, g] = canvas(240, 160);
  g.fillStyle = '#cc092f'; g.fillRect(0, 0, 240, 80);
  g.fillStyle = '#000000'; g.fillRect(0, 80, 240, 80);
  g.strokeStyle = '#ffcb00'; g.fillStyle = '#ffcb00'; g.lineWidth = 9;
  g.beginPath(); g.arc(120, 82, 34, Math.PI * 0.85, Math.PI * 2.15); g.stroke();
  for (let i = 0; i < 9; i++) {
    const a = Math.PI * 0.9 + (i / 8) * Math.PI * 1.2;
    g.fillRect(120 + Math.cos(a) * 40 - 4, 82 + Math.sin(a) * 40 - 4, 8, 8);
  }
  g.lineWidth = 7; g.beginPath(); g.moveTo(92, 112); g.lineTo(146, 58); g.stroke();
  const star = (cx: number, cy: number, r: number) => {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const rr = i % 2 ? r * 0.45 : r, a = -Math.PI / 2 + (i * Math.PI) / 5;
      g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    g.fill();
  };
  star(112, 70, 11);
  return tex(c, false);
}

/** Colourful wax-print ("pano") pattern used on clothes and market umbrellas. */
export function waxPrintTexture(seed: number) {
  const S = 128;
  const [c, g] = canvas(S, S);
  const palettes = [['#e4572e', '#17bebb', '#ffc914', '#2e282a'], ['#6a0136', '#ffbf00', '#00a6a6', '#f4f4f4'], ['#1b998b', '#ed217c', '#fffd82', '#2d3047'], ['#ff6b35', '#004e89', '#efefd0', '#1a659e']];
  const p = palettes[seed % palettes.length];
  g.fillStyle = p[0]; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const x = i * 32 + 16, y = j * 32 + 16;
    g.fillStyle = p[1]; g.beginPath(); g.arc(x, y, 12, 0, Math.PI * 2); g.fill();
    g.fillStyle = p[2]; g.beginPath(); g.arc(x, y, 7, 0, Math.PI * 2); g.fill();
    g.fillStyle = p[3]; g.fillRect(x - 2, y - 2, 4, 4);
    g.strokeStyle = p[3]; g.lineWidth = 2; g.strokeRect(i * 32 + 1, j * 32 + 1, 30, 30);
  }
  return tex(c);
}

export const SIGN_COLS = 4;
export const SIGN_ROWS = 8;
const SHOP_NAMES = [
  'CANTINA DO ZÉ', 'FARMÁCIA SAÚDE', 'MERCEARIA KIANDA', 'BARBEARIA KOTA', 'BAR KIZOMBA', 'PADARIA PÃO QUENTE', 'OFICINA AUTO', 'SALÃO DA MANA',
  'RECARGAS', 'RESTAURANTE MUAMBA', 'BOUTIQUE NZINGA', 'CYBER CAFÉ', 'KITANDA', 'TALHO DO BAIRRO', 'LOJA DE PANOS', 'ARMAZÉM CENTRAL',
  'FOTOCÓPIAS', 'ELECTRO BANDA', 'SAPATARIA', 'CLÍNICA BOA VIDA', 'ÓPTICA', 'PEIXARIA', 'CHURRASQUEIRA', 'PASTELARIA',
  'COLÉGIO', 'IGREJA', 'HOTEL BAÍA', 'DISCOTECA KUDURO', 'FERRAGENS', 'CASA DE CÂMBIO', 'CAFÉ MUTAMBA', 'LAVANDARIA',
];
/** Atlas of illuminated shop signs (also used as emissive map at night). */
export function shopSignAtlas() {
  const cw = 256, ch = 64;
  const [c, g] = canvas(cw * SIGN_COLS, ch * SIGN_ROWS);
  const bgs = ['#cc092f', '#1f5fa8', '#1e8449', '#111111', '#ffcb00', '#7d3c98', '#e67e22', '#00796b'];
  SHOP_NAMES.forEach((name, i) => {
    const x = (i % SIGN_COLS) * cw, y = Math.floor(i / SIGN_COLS) * ch;
    const bg = bgs[i % bgs.length];
    g.fillStyle = bg; g.fillRect(x + 2, y + 2, cw - 4, ch - 4);
    g.strokeStyle = '#ffffffaa'; g.lineWidth = 3; g.strokeRect(x + 6, y + 6, cw - 12, ch - 12);
    g.fillStyle = bg === '#ffcb00' ? '#111' : '#fff';
    let size = 30;
    g.font = `900 ${size}px Impact, 'Arial Black', sans-serif`;
    while (g.measureText(name).width > cw - 24 && size > 12) { size -= 2; g.font = `900 ${size}px Impact, 'Arial Black', sans-serif`; }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(name, x + cw / 2, y + ch / 2 + 2);
  });
  const t = tex(c, false);
  t.anisotropy = 8;
  return t;
}

/** Soft cloud sprite. */
export function cloudTexture() {
  const [c, g] = canvas(128, 128);
  for (let i = 0; i < 9; i++) {
    const x = 30 + Math.random() * 68, y = 45 + Math.random() * 38, r = 20 + Math.random() * 22;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, 'rgba(255,255,255,0.9)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  return tex(c, false);
}
