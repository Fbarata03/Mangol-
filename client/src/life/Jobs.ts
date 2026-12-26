import * as THREE from 'three';
import { PLACES, STORY_NPCS, jobById, randomLook, type Job } from '@mangole/shared';
import type { Game } from '../core/Game.ts';
import type { VehicleManager } from '../vehicles/VehicleManager.ts';
import type { Vehicle } from '../vehicles/Vehicle.ts';
import { CharacterModel } from '../player/CharacterModel.ts';
import { Marker } from '../missions/Markers.ts';

type Stage = 'pickup' | 'dropoff' | 'repair' | 'customer' | 'guard';

/**
 * Shift jobs: endless procedurally generated tasks, paid per task. Online, every payment is
 * claimed from the server (rate-limited and movement-checked there).
 */
export class Jobs {
  job: Job | null = null;
  private stage: Stage = 'pickup';
  private target = new THREE.Vector3();
  private marker: Marker | null = null;
  private npc: CharacterModel | null = null;
  private broken: Vehicle | null = null;
  private company: Vehicle | null = null;
  private progress = 0;
  private guardTime = 0;
  earned = 0;
  /** Returns true if the server will pay (online); otherwise the caller pays locally. */
  claim: (jobId: string) => boolean = () => false;
  payLocal: (amount: number) => void = () => {};

  constructor(private game: Game, private vm: VehicleManager) {}

  start(id: string) {
    this.stop(false);
    const j = jobById(id);
    if (!j) return;
    this.job = j;
    this.earned = 0;
    if (j.vehicle) {
      const emprego = PLACES.find(p => p.id === 'emprego')!;
      this.company = this.vm.spawn(j.vehicle, emprego.x + 12, emprego.z - 3, Math.PI / 2, 3);
      this.company.fuel = 999;
      this.game.hud.toast(`O veículo da empresa está à porta. ${j.desc}`, 'info');
    }
    this.nextTask();
  }

  stop(announce = true) {
    if (announce && this.job) this.game.hud.toast(`Turno terminado. Ganhaste Kz ${this.earned.toLocaleString('pt-PT')}.`, 'good');
    this.clearTask();
    if (this.company && this.vm.current !== this.company) this.vm.remove(this.company);
    this.company = null;
    this.job = null;
    this.game.hud.setObjective(null);
  }

  private clearTask() {
    this.marker?.dispose(this.game.scene);
    this.marker = null;
    if (this.npc) { this.game.scene.remove(this.npc.root); this.npc = null; }
    if (this.broken) { this.broken = null; }
  }

  private randomPoint(minD: number, maxD: number) {
    const p = this.game.player.pos;
    const nodes = this.game.world.graph.nodes.filter(n => { const d = Math.hypot(n.x - p.x, n.z - p.z); return d > minD && d < maxD; });
    const n = nodes[Math.floor(Math.random() * nodes.length)] ?? this.game.world.graph.nodes[0];
    return new THREE.Vector3(n.x + 14, 0, n.z + 3.2);
  }

  private setMarker(color: number, r = 4) {
    this.marker?.dispose(this.game.scene);
    this.marker = new Marker(color, r).at(this.target.x, this.game.world.groundY(this.target.x, this.target.z), this.target.z);
    this.game.scene.add(this.marker.group);
  }

  private nextTask() {
    const j = this.job!;
    this.clearTask();
    switch (j.id) {
      case 'entregador': {
        const kitchens = [...PLACES.filter(p => p.type === 'food'), ...STORY_NPCS.filter(n => n.id === 'esperanca' || n.id === 'lurdes')];
        const k = kitchens[Math.floor(Math.random() * kitchens.length)];
        this.target.set(k.x, 0, k.z); this.stage = 'pickup'; this.setMarker(0x66bb6a);
        break;
      }
      case 'candongueiro':
        this.target.copy(this.randomPoint(60, 400)); this.stage = 'pickup'; this.setMarker(0x66bb6a);
        this.spawnNpc();
        break;
      case 'mecanico': {
        this.target.copy(this.randomPoint(50, 300)); this.stage = 'repair';
        const v = this.vm.spawn('carro', this.target.x, this.target.z, Math.PI / 2, Math.floor(Math.random() * 7));
        v.addDamage(65);
        this.broken = v;
        this.setMarker(0xffb74d, 3.5);
        break;
      }
      case 'zungueiro':
        this.target.copy(this.randomPoint(25, 120)); this.stage = 'customer'; this.setMarker(0xffcb00, 2.5);
        this.spawnNpc();
        break;
      case 'seguranca': {
        const post = PLACES.find(p => p.id === 'atm_mutamba')!;
        this.target.set(post.x, 0, post.z); this.stage = 'guard'; this.setMarker(0x4fc3f7, 6);
        break;
      }
    }
  }

  private spawnNpc() {
    this.npc = new CharacterModel(randomLook(), false);
    this.npc.root.position.set(this.target.x + 2, this.game.world.groundY(this.target.x, this.target.z), this.target.z + 2);
    this.npc.state = 'wave';
    this.game.scene.add(this.npc.root);
  }

  private pay() {
    const j = this.job!;
    this.earned += j.pay;
    if (!this.claim(j.id)) this.payLocal(j.pay);
    this.game.hud.toast(`+Kz ${j.pay} · ${j.name}`, 'good');
  }

  update(dt: number) {
    const g = this.game;
    if (!this.job || g.mode !== 'play') return;
    const j = this.job;
    if (g.input.wasPressed('KeyK')) { this.stop(); return; }
    this.marker?.update(dt);
    this.npc?.animate(dt, 0);
    const v = this.vm.driving;
    const pos = v ? v.pos : g.player.pos;
    const d = Math.hypot(pos.x - this.target.x, pos.z - this.target.z);
    const needVehicle = j.vehicle && (!v || v.kind !== j.vehicle);
    let line = '';
    switch (this.stage) {
      case 'pickup':
        line = j.id === 'entregador' ? 'Vai buscar a comida ao restaurante (marcador verde).' : 'Apanha o passageiro (marcador verde) e pára ao lado.';
        if (!needVehicle && d < 7 && (!v || v.speed < 2)) {
          this.stage = 'dropoff';
          if (this.npc) { g.scene.remove(this.npc.root); this.npc = null; }
          this.target.copy(this.randomPoint(150, 500));
          this.setMarker(0xffcb00, 5);
          g.hud.toast(j.id === 'entregador' ? 'Comida recolhida! Ainda está quente.' : 'Passageiro a bordo.', 'info');
        }
        break;
      case 'dropoff':
        line = j.id === 'entregador' ? 'Entrega a comida ao cliente (marcador amarelo).' : 'Leva o passageiro ao destino (marcador amarelo).';
        if (!needVehicle && d < 7 && (!v || v.speed < 2)) { this.pay(); this.nextTask(); }
        break;
      case 'repair':
        line = 'Vai ao carro avariado e segura E para o reparar.';
        if (!v && d < 4 && g.input.isDown('KeyE')) {
          this.progress += dt;
          line = `A reparar… ${Math.min(100, Math.round(this.progress / 4 * 100))}%`;
          g.player.forcedAnim = 'sit';
          if (this.progress >= 4) { this.progress = 0; g.player.forcedAnim = null; this.broken?.repair(); this.pay(); this.nextTask(); }
        } else if (this.progress > 0) { this.progress = 0; g.player.forcedAnim = null; }
        break;
      case 'customer':
        line = 'Um cliente está a chamar-te (marcador amarelo). Vai a pé e carrega E para vender.';
        if (!v && d < 3 && g.input.wasPressed('KeyE')) { g.hud.say('Cliente', 'Dá-me um quilo de banana, kamba!', 2.5); this.pay(); this.nextTask(); }
        break;
      case 'guard':
        if (!v && d < 12) {
          this.guardTime += dt;
          line = `De guarda à porta do banco… próximo pagamento em ${Math.ceil(60 - this.guardTime)} s.`;
          if (this.guardTime >= 60) { this.guardTime = 0; this.pay(); }
        } else line = 'Volta para o teu posto à porta da caixa ATM da Mutamba.';
        break;
    }
    if (needVehicle) line = `Precisas de um ${j.vehicle === 'kupapata' ? 'kupapata' : 'candongueiro'} — o da empresa está no Centro de Emprego.`;
    g.hud.setObjective(`<b>Turno: ${j.name} · Kz ${this.earned.toLocaleString('pt-PT')}</b>${line}<br><small>${Math.round(d)} m · K para terminar o turno</small>`);
  }
}
