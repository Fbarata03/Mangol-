import { rng } from './math.ts';
import { FOODS } from './culture.ts';
import { sanitizeLook } from './character.ts';
import type { CityMap } from './world/types.ts';
import { buildColliders, buildRoadGraph, generateBuildings, isVertical } from './world/cityGen.ts';
import { districtAt, isLand } from './world/luanda.ts';
import { PLACES, type ActionResult } from './economy.ts';
import { STORY_NPCS } from './missions.ts';
import type { Profile } from './profile.ts';

/**
 * Luanda street life as interactive objects: street grills, coconut sellers, water sachets,
 * fruit kitandas, phone-credit sellers, shoe shiners, car washers, street mechanics, barbers,
 * dominó tables, public water taps, gas-bottle sellers, grocery cantinas, kínguilas (money
 * changers), roboteiros (porters), generators, benches, the Marginal outdoor gym, fishing
 * canoes on the Ilha, beach football, speed bumps and potholes.
 *
 * Positions are generated deterministically, so the server knows where everything is and
 * validates every purchase by distance.
 */
export type StreetType =
  | 'grelha' | 'coco' | 'agua' | 'kitanda' | 'recargas' | 'engraxador' | 'lavador' | 'oficina' | 'barbeiro'
  | 'domino' | 'chafariz' | 'botijas' | 'mercearia' | 'kinguila' | 'roboteiro' | 'gerador' | 'banco'
  | 'ginasio' | 'canoa' | 'baliza' | 'lomba' | 'buraco';

export interface StreetObject { id: string; type: StreetType; x: number; z: number; rot: number }

export const STREET_INFO: Record<StreetType, { name: string; vendor?: boolean }> = {
  grelha: { name: 'Grelhador de rua', vendor: true }, coco: { name: 'Vendedor de coco', vendor: true },
  agua: { name: 'Água fresca', vendor: true }, kitanda: { name: 'Kitanda de fruta', vendor: true },
  recargas: { name: 'Recargas de saldo', vendor: true }, engraxador: { name: 'Engraxador', vendor: true },
  lavador: { name: 'Lavador de carros', vendor: true }, oficina: { name: 'Oficina de rua', vendor: true },
  barbeiro: { name: 'Barbeiro de rua', vendor: true }, domino: { name: 'Mesa de dominó', vendor: true },
  chafariz: { name: 'Chafariz público' }, botijas: { name: 'Venda de botijas de gás', vendor: true },
  mercearia: { name: 'Cantina (mercearia)', vendor: true }, kinguila: { name: 'Kínguila (cambista)', vendor: true },
  roboteiro: { name: 'Roboteiro', vendor: true }, gerador: { name: 'Gerador' }, banco: { name: 'Banco de jardim' },
  ginasio: { name: 'Ginásio ao ar livre' }, canoa: { name: 'Canoa de pesca' }, baliza: { name: 'Baliza' },
  lomba: { name: 'Lomba' }, buraco: { name: 'Buraco na estrada' },
};

const CITY_MIX: StreetType[] = ['grelha', 'coco', 'agua', 'recargas', 'engraxador', 'lavador', 'kinguila', 'banco', 'grelha', 'recargas', 'oficina', 'barbeiro', 'mercearia', 'roboteiro'];
const BAIRRO_MIX: StreetType[] = ['kitanda', 'chafariz', 'botijas', 'domino', 'gerador', 'barbeiro', 'mercearia', 'grelha', 'oficina', 'kitanda', 'agua', 'domino'];

const cache = new WeakMap<CityMap, StreetObject[]>();

export function generateStreetObjects(map: CityMap): StreetObject[] {
  const hit = cache.get(map);
  if (hit) return hit;
  const rand = rng(map.seed + 2026);
  const graph = buildRoadGraph(map);
  const grid = buildColliders(map, generateBuildings(map));
  const out: StreetObject[] = [];
  const taken: { x: number; z: number }[] = [
    ...PLACES.map(p => ({ x: p.x, z: p.z })), ...STORY_NPCS.map(n => ({ x: n.x, z: n.z })),
    ...graph.nodes.map(n => ({ x: n.x, z: n.z })),
  ];
  const free = (x: number, z: number, clear: number) =>
    isLand(map, x, z) && !grid.resolveCircle(x, z, 1.3).hit && !taken.some(t => Math.hypot(t.x - x, t.z - z) < clear);
  const add = (type: StreetType, x: number, z: number, rot: number) => { out.push({ id: `so${out.length}`, type, x, z, rot }); taken.push({ x, z }); };

  for (const e of graph.edges) {
    if (e.len < 50) continue;
    const r = e.road, a = graph.nodes[e.a], b = graph.nodes[e.b];
    const v = isVertical(r);
    // Sidewalk life along every road.
    for (let t = 24; t < e.len - 20; t += 38 + rand() * 30) {
      if (rand() < 0.3) continue;
      const side = rand() < 0.5 ? -1 : 1;
      const off = r.width / 2 + 3.2;
      const px = a.x + (b.x - a.x) * (t / e.len), pz = a.z + (b.z - a.z) * (t / e.len);
      const x = v ? px + side * off : px, z = v ? pz : pz + side * off;
      const mix = districtAt(map, x, z)?.style === 'bairro' ? BAIRRO_MIX : CITY_MIX;
      const type = mix[Math.floor(rand() * mix.length)];
      const rot = v ? (side > 0 ? -Math.PI / 2 : Math.PI / 2) : (side > 0 ? Math.PI : 0); // face the road
      if (free(x, z, 9)) add(type, x, z, rot);
    }
    // Road hazards on smaller streets: a speed bump in the middle, potholes anywhere.
    if (r.kind === 'street' && rand() < 0.25) out.push({ id: `so${out.length}`, type: 'lomba', x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, rot: v ? 0 : Math.PI / 2 });
    const style = districtAt(map, (a.x + b.x) / 2, (a.z + b.z) / 2)?.style;
    const holes = style === 'bairro' ? 3 : style === 'mixed' ? 1 : rand() < 0.3 ? 1 : 0;
    for (let i = 0; i < holes; i++) {
      const t = 0.15 + rand() * 0.7, lane = (rand() < 0.5 ? -1 : 1) * r.width * 0.25;
      out.push({ id: `so${out.length}`, type: 'buraco', x: a.x + (b.x - a.x) * t + (v ? lane : 0), z: a.z + (b.z - a.z) * t + (v ? 0 : lane), rot: rand() * 6 });
    }
  }
  // The Marginal outdoor gym.
  for (const x of [150, 162, 174, 186]) add('ginasio', x, -176, 0);
  // Fishing canoes pulled up on the Ilha beach (ocean side).
  for (let x = -460; x <= 620; x += 135) add('canoa', x + rand() * 20, -589, rand() * 0.6 - 0.3);
  // Beach football pitch on the Ilha.
  add('baliza', -80, -574, Math.PI / 2);
  add('baliza', -14, -574, -Math.PI / 2);
  cache.set(map, out);
  return out;
}

export const FOOTBALL = { ballStart: { x: -47, z: -574 }, goals: [{ x: -80, z: -574, dir: 1 }, { x: -14, z: -574, dir: -1 }], halfWidth: 3.2 };

export interface StreetAction { id: string; label: string; price?: number; earn?: number }

export function streetActions(o: StreetObject): StreetAction[] {
  const food = (id: string) => { const f = FOODS.find(x => x.id === id)!; return { id: `buy:${id}`, label: f.name, price: f.price }; };
  switch (o.type) {
    case 'grelha': return [food('peixe_grelhado'), food('frango'), { id: 'sell_fish', label: 'Vender peixe fresco', earn: 800 }];
    case 'coco': return [food('coco')];
    case 'agua': return [food('agua')];
    case 'kitanda': return [{ id: 'carry:manga', label: 'Manga (levar)', price: 300 }, { id: 'carry:banana', label: 'Banana-pão (levar)', price: 250 }, { id: 'carry:ginguba', label: 'Ginguba (levar)', price: 200 }];
    case 'recargas': return [{ id: 'item:saldo', label: 'Recarga de Kz 500', price: 500 }];
    case 'engraxador': return [{ id: 'shine', label: 'Engraxar os sapatos', price: 200 }];
    case 'lavador': return [{ id: 'wash', label: 'Lavar o carro', price: 800 }];
    case 'oficina': return [{ id: 'repair', label: 'Reparar o carro', price: 3000 }];
    case 'barbeiro': return [{ id: 'haircut', label: 'Corte de cabelo', price: 1000 }];
    case 'domino': return [{ id: 'play', label: 'Jogar dominó (aposta)', price: 200 }];
    case 'chafariz': return [{ id: 'drink', label: 'Beber água' }, { id: 'washself', label: 'Lavar a cara e os braços' }];
    case 'botijas': return [{ id: 'item:botija', label: 'Botija de gás', price: 3000 }];
    case 'mercearia': return [{ id: 'item:mantimentos', label: 'Mantimentos para cozinhar', price: 1500 }, food('kissangua'), { id: 'sell_fish', label: 'Vender peixe fresco', earn: 700 }];
    case 'ginasio': return [{ id: 'train', label: 'Treinar (forma física)' }];
    case 'canoa': return [{ id: 'fish', label: 'Ir pescar' }];
    case 'banco': return [{ id: 'sit', label: 'Sentar' }];
    case 'kinguila': case 'roboteiro': return [{ id: 'talk', label: 'Conversar' }];
    default: return [];
  }
}

/** Cooldowns (s) for repeatable free/gambling actions, enforced by the server. */
export const STREET_COOLDOWN: Record<string, number> = { play: 4, train: 15, fish: 7, drink: 3, washself: 3 };
export const STREET_RANGE = 6;

export type StreetEffect =
  | { kind: 'eat'; food: string } | { kind: 'shine' } | { kind: 'wash' } | { kind: 'repair' } | { kind: 'look' }
  | { kind: 'drink' } | { kind: 'washself' } | { kind: 'train' } | { kind: 'fish'; caught: boolean } | { kind: 'none' };

function pay(p: Profile, amount: number) {
  if (p.money + p.bank < amount) return false;
  const c = Math.min(p.money, amount);
  p.money -= c; p.bank -= amount - c;
  return true;
}

/** Apply a street action to a profile. `random` is injected so the server owns the dice. */
export function performStreetAction(p: Profile, o: StreetObject, action: string, args: { look?: unknown }, random: () => number): ActionResult & { streetEffect?: StreetEffect } {
  const a = streetActions(o).find(x => x.id === action);
  if (!a) return { ok: false, msg: 'Ação inválida.' };
  const add = (id: string, n = 1) => { p.inventory[id] = Math.min(99, (p.inventory[id] ?? 0) + n); if (p.inventory[id] <= 0) delete p.inventory[id]; };
  if (action === 'sell_fish') {
    if (!p.inventory.peixe_fresco) return { ok: false, msg: 'Não tens peixe para vender.' };
    add('peixe_fresco', -1);
    p.money += a.earn ?? 0;
    return { ok: true, msg: `Vendeste um peixe por Kz ${a.earn}.` };
  }
  if ((a.price ?? 0) > 0 && !pay(p, a.price!)) return { ok: false, msg: 'Não tens kumbu suficiente.' };
  if (action.startsWith('buy:')) return { ok: true, msg: `${a.label}. Bué bom!`, streetEffect: { kind: 'eat', food: action.slice(4) } };
  if (action.startsWith('carry:') || action.startsWith('item:')) { add(action.split(':')[1]); return { ok: true, msg: `Compraste: ${a.label}.` }; }
  switch (action) {
    case 'shine': return { ok: true, msg: 'Sapatos a brilhar! "Fica bem, kota."', streetEffect: { kind: 'shine' } };
    case 'wash': return { ok: true, msg: 'Carro lavado e a brilhar.', streetEffect: { kind: 'wash' } };
    case 'repair': return { ok: true, msg: 'O mecânico pôs o carro como novo.', streetEffect: { kind: 'repair' } };
    case 'haircut': {
      const l = sanitizeLook(args.look);
      p.look = { ...p.look, hair: l.hair, hairColor: l.hairColor };
      return { ok: true, msg: 'Corte feito. Estás bué fresco!', streetEffect: { kind: 'look' } };
    }
    case 'play': {
      const win = random() < 0.45;
      if (win) p.money += 400;
      return { ok: true, msg: win ? 'Ganhaste a partida de dominó! +Kz 400' : 'Perdeste… o kota é bom no dominó.' };
    }
    case 'drink': p.needs.energy = Math.min(100, p.needs.energy + 4); return { ok: true, msg: 'Água fresquinha do chafariz.', streetEffect: { kind: 'drink' } };
    case 'washself': p.needs.hygiene = Math.min(100, p.needs.hygiene + 25); return { ok: true, msg: 'Lavaste-te no chafariz. Mais fresco.', streetEffect: { kind: 'washself' } };
    case 'train':
      p.stats.fitness = Math.min(100, p.stats.fitness + 2);
      p.needs.energy = Math.max(0, p.needs.energy - 6);
      p.needs.hygiene = Math.max(0, p.needs.hygiene - 5);
      return { ok: true, msg: `Treino feito! Forma física: ${p.stats.fitness}/100`, streetEffect: { kind: 'train' } };
    case 'fish': {
      const caught = random() < 0.65;
      if (caught) add('peixe_fresco');
      return { ok: true, msg: caught ? 'Apanhaste um peixe! 🐟' : 'Nada desta vez… o mar está agitado.', streetEffect: { kind: 'fish', caught } };
    }
    case 'sit': case 'talk': return { ok: true, msg: '', streetEffect: { kind: 'none' } };
  }
  return { ok: false, msg: 'Ação inválida.' };
}
