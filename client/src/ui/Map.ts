import { LUANDA } from '@mangole/shared';
import { el } from './dom.ts';

export class MapOverlay {
  readonly root: HTMLElement;
  private canvas: HTMLCanvasElement;
  private open = false;

  constructor(parent: HTMLElement) {
    this.root = el('div', { class: 'map-overlay hidden' });
    this.canvas = el('canvas', { class: 'map-canvas' });
    const close = el('button', { class: 'map-close', type: 'button' }, 'Fechar');
    close.addEventListener('click', () => this.hide());
    this.root.append(
      el('div', { class: 'map-panel' },
        el('div', { class: 'map-heading' },
          el('div', {}, el('strong', {}, 'Mapa de Luanda'), el('small', {}, 'Zona central')),
          close,
        ),
        this.canvas,
        el('div', { class: 'map-footer' }, matchMedia('(pointer: coarse)').matches ? 'Toca em Fechar para voltar ao jogo' : 'M ou Esc fechar'),
      ),
    );
    parent.appendChild(this.root);
  }

  show() {
    this.open = true;
    this.root.classList.remove('hidden');
  }

  hide() {
    this.open = false;
    this.root.classList.add('hidden');
  }

  toggle() { this.open ? this.hide() : this.show(); }
  isOpen() { return this.open; }

  draw(playerX: number, playerZ: number) {
    if (!this.open) return;
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio, 2);
    const width = rect.width;
    const height = rect.height;
    if (width <= 0 || height <= 0) return;
    if (this.canvas.width !== Math.round(width * dpr) || this.canvas.height !== Math.round(height * dpr)) {
      this.canvas.width = Math.round(width * dpr);
      this.canvas.height = Math.round(height * dpr);
    }
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const bounds = LUANDA.bounds;
    const scale = Math.min(width / (bounds.x1 - bounds.x0), height / (bounds.z1 - bounds.z0));
    const mapWidth = (bounds.x1 - bounds.x0) * scale;
    const mapHeight = (bounds.z1 - bounds.z0) * scale;
    const ox = (width - mapWidth) / 2 - bounds.x0 * scale;
    const oy = (height - mapHeight) / 2 - bounds.z0 * scale;
    const px = (x: number) => ox + x * scale;
    const py = (z: number) => oy + z * scale;

    ctx.fillStyle = '#b8d5d6';
    ctx.fillRect(0, 0, width, height);

    for (const district of LUANDA.districts) {
      ctx.fillStyle = district.style === 'ilha' ? '#d8c58d' : '#d8d1bd';
      ctx.fillRect(
        px(district.rect.x0),
        py(district.rect.z0),
        (district.rect.x1 - district.rect.x0) * scale,
        (district.rect.z1 - district.rect.z0) * scale,
      );
    }

    ctx.strokeStyle = '#a99f86';
    ctx.lineWidth = 1;
    for (const district of LUANDA.districts) {
      ctx.strokeRect(
        px(district.rect.x0),
        py(district.rect.z0),
        (district.rect.x1 - district.rect.x0) * scale,
        (district.rect.z1 - district.rect.z0) * scale,
      );
    }

    ctx.lineCap = 'butt';
    for (const road of LUANDA.roads) {
      ctx.strokeStyle = '#f4f1e8';
      ctx.lineWidth = Math.max(2, road.width * scale);
      ctx.beginPath();
      ctx.moveTo(px(road.ax), py(road.az));
      ctx.lineTo(px(road.bx), py(road.bz));
      ctx.stroke();
      ctx.strokeStyle = '#c8a76a';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(px(road.ax), py(road.az));
      ctx.lineTo(px(road.bx), py(road.bz));
      ctx.stroke();
    }

    ctx.fillStyle = '#333';
    ctx.font = '11px system-ui';
    ctx.textAlign = 'center';
    for (const district of LUANDA.districts) {
      const half = ctx.measureText(district.name).width / 2 + 4;
      const cw = ctx.canvas.width / (ctx.getTransform().a || 1); // drawing units (the canvas may be scaled for HiDPI)
      const lx = Math.min(cw - half, Math.max(half, px((district.rect.x0 + district.rect.x1) / 2)));
      ctx.fillText(district.name, lx, py((district.rect.z0 + district.rect.z1) / 2));
    }

    ctx.fillStyle = '#cc092f';
    for (const landmark of LUANDA.landmarks) {
      ctx.beginPath();
      ctx.arc(px(landmark.x), py(landmark.z), 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(px(playerX), py(playerZ));
    ctx.fillStyle = '#ffcb00';
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(6, 7);
    ctx.lineTo(0, 4);
    ctx.lineTo(-6, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
