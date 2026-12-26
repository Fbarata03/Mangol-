import { clamp, wrapAngle } from '@mangole/shared';
import type { Game } from '../core/Game.ts';
import type { VehicleManager } from '../vehicles/VehicleManager.ts';
import type { Vehicle } from '../vehicles/Vehicle.ts';
import type { Particles } from '../world/Particles.ts';

interface Unit { v: Vehicle; stuck: number; reverse: number }

/**
 * Wanted level (0–5 stars) and police pursuit. Crimes the police notice raise the level;
 * patrol cars with sirens chase you using the same vehicle physics as everyone else. If they
 * catch you stopped next to them, you are arrested (fine). Hide for a while to lose them.
 */
export class Police {
  wanted = 0;
  private units: Unit[] = [];
  private unseen = 0;
  private arrestTimer = 0;
  onArrest: () => void = () => {};

  constructor(private game: Game, private vm: VehicleManager, private fx: Particles) {
    game.events.on('pedHit', () => this.crime(1, 'Atropelaste um peão!'));
    game.events.on('carjack', () => this.crime(1, 'Roubaste um carro!'));
  }

  crime(stars: number, why: string) {
    if (this.game.mode !== 'play') return;
    const before = this.wanted;
    this.wanted = clamp(this.wanted + stars, 0, 5);
    this.unseen = 0;
    if (this.wanted > before) this.game.hud.toast(`🚨 ${why} A polícia anda atrás de ti.`, 'bad');
  }

  clear() {
    this.wanted = 0;
    for (const u of this.units) this.vm.remove(u.v);
    this.units = [];
    this.arrestTimer = 0;
  }

  private target() {
    const v = this.vm.driving;
    return { pos: v ? v.pos : this.game.player.pos, speed: v ? v.speed : this.game.player.speed, vehicle: v };
  }

  private spawnUnit() {
    const { pos } = this.target();
    const nodes = this.game.world.graph.nodes.filter(n => {
      const d = Math.hypot(n.x - pos.x, n.z - pos.z);
      return d > 110 && d < 230;
    });
    if (!nodes.length) return;
    const n = nodes[Math.floor(Math.random() * nodes.length)];
    const v = this.vm.spawn('policia', n.x + 3, n.z + 3, Math.atan2(pos.x - n.x, pos.z - n.z), 0);
    v.driver = 'police';
    v.sirenOn = true;
    v.fuel = 999;
    this.units.push({ v, stuck: 0, reverse: 0 });
  }

  update(dt: number) {
    const g = this.game;
    g.hud.setWanted(Math.ceil(this.wanted));
    if (g.mode !== 'play') return;
    const t = this.target();

    // Hitting a police car is a crime too.
    if (t.vehicle && t.vehicle.lastImpact > 4 && this.units.some(u => u.v.pos.distanceTo(t.pos) < 7)) this.crime(1, 'Bateste num carro da polícia!');

    const want = this.wanted > 0 ? Math.min(4, Math.ceil(this.wanted)) : 0;
    if (this.units.length < want && Math.random() < dt * 0.8) this.spawnUnit();

    let seen = false;
    let near = false;
    for (const u of [...this.units]) {
      const v = u.v;
      const dx = t.pos.x - v.pos.x, dz = t.pos.z - v.pos.z, dist = Math.hypot(dx, dz);
      if (dist > 320 || v.wrecked || (this.wanted === 0 && dist > 80)) { this.vm.remove(v); this.units.splice(this.units.indexOf(u), 1); continue; }
      if (dist < 70) seen = true;
      if (dist < 8) near = true;
      // Pursuit AI: steer towards the target, slow down close in, back up when stuck.
      const desired = Math.atan2(dx, dz);
      const diff = wrapAngle(desired - v.heading);
      let throttle = this.wanted === 0 ? 0 : dist > 18 ? 1 : dist > 8 ? 0.35 : -0.2;
      let steer = clamp(diff * 2.2, -1, 1);
      if (u.reverse > 0) { u.reverse -= dt; throttle = -0.8; steer = -steer; }
      else if (throttle > 0.3 && v.speed < 1.2) { u.stuck += dt; if (u.stuck > 1.6) { u.reverse = 1.4; u.stuck = 0; } }
      else u.stuck = 0;
      v.update(dt, { throttle, steer, handbrake: Math.abs(diff) > 1.6 && v.speed > 8 }, g.world, this.fx, g.env.night);
    }

    // Losing the police: stay out of their sight for a while.
    if (this.wanted > 0) {
      if (seen) this.unseen = 0; else this.unseen += dt;
      if (this.unseen > 18) { this.wanted = Math.max(0, Math.ceil(this.wanted) - 1); this.unseen = 0; if (this.wanted === 0) g.hud.toast('Despistaste a polícia.', 'good'); }
      // Arrest: stopped next to a patrol car.
      if (near && t.speed < 1.5) {
        this.arrestTimer += dt;
        g.hud.setPrompt(`🚔 A polícia está a prender-te… foge! (${Math.max(0, 2.5 - this.arrestTimer).toFixed(1)} s)`);
        if (this.arrestTimer > 2.5) { this.arrestTimer = 0; this.onArrest(); }
      } else this.arrestTimer = Math.max(0, this.arrestTimer - dt);
    }
  }
}
