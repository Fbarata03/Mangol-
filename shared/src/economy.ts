import { FOODS } from './culture.ts';
import { sanitizeLook, type CharacterLook } from './character.ts';
import { VEHICLES, type VehicleKind } from './vehicles.ts';
import type { Profile } from './profile.ts';

/**
 * Everyday-life economy shared by client (offline) and server (online, authoritative):
 * banks, fuel, hospital, car dealer, clothes & barber, food, houses, jobs and the police.
 * `performAction` is a pure function over the profile, so both sides apply identical rules.
 */

export type PlaceType = 'atm' | 'fuel' | 'hospital' | 'dealer' | 'clothes' | 'food' | 'house' | 'jobs' | 'police';

export interface House { rentPerWeek: number; price: number; label: string }
export interface Place { id: string; type: PlaceType; name: string; x: number; z: number; house?: House; foods?: string[] }

export const PLACES: Place[] = [
  { id: 'atm_mutamba', type: 'atm', name: 'Caixa ATM da Mutamba', x: -20, z: 8 },
  { id: 'atm_marginal', type: 'atm', name: 'Caixa ATM da Marginal', x: 100, z: -148.5 },
  { id: 'atm_kinaxixi', type: 'atm', name: 'Caixa ATM do Kinaxixi', x: 160, z: 292 },
  { id: 'atm_rangel', type: 'atm', name: 'Caixa ATM do Rangel', x: 565, z: 459 },
  { id: 'fuel_marginal', type: 'fuel', name: 'Bomba da Marginal', x: 335, z: -125 },
  { id: 'fuel_maianga', type: 'fuel', name: 'Bomba da Maianga', x: -410, z: 335 },
  { id: 'hospital', type: 'hospital', name: 'Hospital Central da Banda', x: -375, z: 159 },
  { id: 'dealer', type: 'dealer', name: 'Stand Auto Kianda', x: 525, z: 8 },
  { id: 'moda', type: 'clothes', name: 'Moda & Barbearia da Banda', x: -230, z: 8 },
  { id: 'roulotte_marginal', type: 'food', name: 'Roulotte da Marginal', x: -300, z: -175, foods: ['funge', 'banana', 'kissangua'] },
  { id: 'roulotte_porto', type: 'food', name: 'Roulotte do Porto', x: 250, z: -175, foods: ['muamba', 'ginguba', 'kissangua'] },
  { id: 'casa_rangel', type: 'house', name: 'Casa no Rangel', x: 520, z: 459, house: { label: 'Casa de bloco, 2 quartos', rentPerWeek: 1500, price: 60000 } },
  { id: 'casa_baixa', type: 'house', name: 'Apartamento na Baixa', x: -100, z: 159, house: { label: 'T2 num prédio colonial', rentPerWeek: 4000, price: 180000 } },
  { id: 'casa_marginal', type: 'house', name: 'Penthouse na Marginal', x: -250, z: -148.5, house: { label: 'Vista para a baía', rentPerWeek: 12000, price: 600000 } },
  { id: 'emprego', type: 'jobs', name: 'Centro de Emprego', x: 60, z: 8 },
  { id: 'esquadra', type: 'police', name: 'Esquadra da Ingombota', x: 300, z: 159 },
];
export const placeById = (id: string) => PLACES.find(p => p.id === id);

/** Areas kept free of procedural buildings for these places (used by luanda.ts `reserved`). */
export const PLACE_LOTS = [
  { x0: -450, z0: 150, x1: -300, z1: 300 }, // hospital
  { x0: 450, z0: 0, x1: 600, z1: 150 },     // car dealer
  { x0: 300, z0: -160, x1: 375, z1: -80 },  // fuel Marginal
  { x0: -450, z0: 300, x1: -375, z1: 375 }, // fuel Maianga
];

export const FUEL_PRICE = 300;        // Kz per litre
export const TANK_LITRES = 60;
export const HOSPITAL_FEE = 2500;
export const REVIVE_FEE = 1500;
export const FINE = 5000;
export const RESTYLE_PRICE = 3500;
export const WEEK_MS = 7 * 24 * 60 * 1000; // one game week = 7 game days of 24 real minutes

export const VEHICLE_PRICES: Partial<Record<VehicleKind, number>> = {
  kupapata: 25000, carro: 60000, taxi: 70000, candongueiro: 90000, jipe: 150000, camiao: 250000,
};

export interface Job { id: string; name: string; desc: string; vehicle: VehicleKind | null; pay: number; minInterval: number; minMove: number }
export const JOBS: Job[] = [
  { id: 'entregador', name: 'Entregador de kupapata', desc: 'Leva comida dos restaurantes aos clientes.', vehicle: 'kupapata', pay: 900, minInterval: 20, minMove: 100 },
  { id: 'candongueiro', name: 'Motorista de candongueiro', desc: 'Apanha e larga passageiros pela cidade.', vehicle: 'candongueiro', pay: 1100, minInterval: 25, minMove: 120 },
  { id: 'mecanico', name: 'Mecânico de rua', desc: 'Repara carros avariados na berma (segura E).', vehicle: null, pay: 1300, minInterval: 25, minMove: 60 },
  { id: 'zungueiro', name: 'Zungueiro(a)', desc: 'Vende fruta a pé aos clientes que te chamam.', vehicle: null, pay: 500, minInterval: 12, minMove: 20 },
  { id: 'seguranca', name: 'Segurança do banco', desc: 'Fica de guarda à porta da caixa ATM da Mutamba. Pago por minuto.', vehicle: null, pay: 700, minInterval: 55, minMove: 0 },
];
export const jobById = (id: string) => JOBS.find(j => j.id === id);

export type ActionEffect =
  | { kind: 'heal' } | { kind: 'sleep' } | { kind: 'refuel'; litres: number } | { kind: 'look'; look: CharacterLook }
  | { kind: 'spawnVehicle'; vehicle: VehicleKind } | { kind: 'startJob'; job: string } | { kind: 'clearWanted' } | { kind: 'eat'; food: string }
  | { kind: 'cook' } | { kind: 'shower' };

export interface ActionResult { ok: boolean; msg: string; effect?: ActionEffect }
export interface ActionArgs { amount?: number; look?: unknown }
export interface ActionInfo { id: string; label: string; price?: number }

/** What can be done at a place, given the current profile (for building menus). */
export function actionsFor(place: Place, p: Profile, now: number): ActionInfo[] {
  switch (place.type) {
    case 'atm': return [{ id: 'deposit', label: 'Depositar' }, { id: 'withdraw', label: 'Levantar' }];
    case 'fuel': return [{ id: 'refuel', label: `Abastecer o veículo (Kz ${FUEL_PRICE}/L)` }];
    case 'hospital': return [{ id: 'treat', label: 'Tratamento completo', price: HOSPITAL_FEE }];
    case 'dealer': return Object.entries(VEHICLE_PRICES).map(([k, v]) => ({ id: `buy:${k}`, label: `${VEHICLES[k as VehicleKind].name}${p.vehicles.includes(k as VehicleKind) ? ' (já tens)' : ''}`, price: v }));
    case 'clothes': return [{ id: 'restyle', label: 'Mudar de roupa / corte de cabelo', price: RESTYLE_PRICE }];
    case 'food': return (place.foods ?? []).map(id => { const f = FOODS.find(x => x.id === id)!; return { id: `food:${id}`, label: f.name, price: f.price }; });
    case 'house': {
      const h = place.house!;
      const owned = p.houses.includes(place.id), rented = (p.rentals[place.id] ?? 0) > now;
      const out: ActionInfo[] = [];
      if (owned || rented) {
        out.push({ id: 'sleep', label: 'Dormir (passa 8 horas e guarda o jogo)' });
        for (const v of new Set(p.vehicles)) out.push({ id: `garage:${v}`, label: `Garagem: tirar o ${VEHICLES[v].name}` });
      }
      if (!owned) out.push({ id: 'rent', label: rented ? 'Pagar mais uma semana' : 'Arrendar (1 semana)', price: h.rentPerWeek });
      if (!owned) out.push({ id: 'buy', label: 'Comprar', price: h.price });
      return out;
    }
    case 'jobs': return JOBS.map(j => ({ id: `job:${j.id}`, label: `${j.name} — Kz ${j.pay}/${j.id === 'seguranca' ? 'min' : 'tarefa'}` }));
    case 'police': return [{ id: 'fine', label: 'Pagar multa e limpar o cadastro', price: FINE }];
  }
}

/** Charge cash first, then the bank (cards are accepted everywhere in this Luanda). */
function pay(p: Profile, amount: number): boolean {
  if (p.money + p.bank < amount) return false;
  const fromCash = Math.min(p.money, amount);
  p.money -= fromCash;
  p.bank -= amount - fromCash;
  return true;
}

/** Apply an action to a profile. Mutates `p` only when it succeeds. */
export function performAction(p: Profile, placeId: string, action: string, args: ActionArgs, now: number): ActionResult {
  const place = placeById(placeId);
  if (!place) return { ok: false, msg: 'Lugar desconhecido.' };
  const amount = Math.floor(Number(args.amount) || 0);
  const noMoney = { ok: false, msg: 'Não tens kumbu suficiente.' };
  switch (place.type) {
    case 'atm':
      if (amount <= 0 || amount > 10_000_000) return { ok: false, msg: 'Valor inválido.' };
      if (action === 'deposit') { if (p.money < amount) return noMoney; p.money -= amount; p.bank += amount; return { ok: true, msg: `Depositaste Kz ${amount.toLocaleString('pt-PT')}.` }; }
      if (action === 'withdraw') { if (p.bank < amount) return { ok: false, msg: 'Saldo insuficiente no banco.' }; p.bank -= amount; p.money += amount; return { ok: true, msg: `Levantaste Kz ${amount.toLocaleString('pt-PT')}.` }; }
      break;
    case 'fuel': {
      if (action !== 'refuel') break;
      const litres = Math.max(0, Math.min(TANK_LITRES, Number(args.amount) || 0));
      if (litres < 0.5) return { ok: false, msg: 'O depósito já está cheio.' };
      const cost = Math.ceil(litres * FUEL_PRICE);
      if (!pay(p, cost)) return noMoney;
      return { ok: true, msg: `Abasteceste ${litres.toFixed(0)} L por Kz ${cost.toLocaleString('pt-PT')}.`, effect: { kind: 'refuel', litres } };
    }
    case 'hospital':
      if (action === 'treat') { if (!pay(p, HOSPITAL_FEE)) return noMoney; return { ok: true, msg: 'O médico tratou-te. Estás como novo!', effect: { kind: 'heal' } }; }
      if (action === 'revive') {
        const fee = Math.min(REVIVE_FEE, p.money + p.bank);
        pay(p, fee);
        p.money = Math.floor(p.money * 0.9);
        return { ok: true, msg: `Acordaste no hospital. Conta: Kz ${fee}. Perdeste algum dinheiro do bolso.`, effect: { kind: 'heal' } };
      }
      break;
    case 'dealer': {
      const kind = action.startsWith('buy:') ? action.slice(4) as VehicleKind : null;
      const price = kind ? VEHICLE_PRICES[kind] : undefined;
      if (!kind || price === undefined) break;
      if (p.vehicles.length >= 10) return { ok: false, msg: 'A tua garagem está cheia.' };
      if (!pay(p, price)) return noMoney;
      p.vehicles.push(kind);
      return { ok: true, msg: `Compraste um ${VEHICLES[kind].name}! Está à tua espera aqui e na garagem de casa.`, effect: { kind: 'spawnVehicle', vehicle: kind } };
    }
    case 'clothes': {
      if (action !== 'restyle') break;
      const look = sanitizeLook(args.look);
      look.body = p.look.body; look.skin = p.look.skin; // clothes and hair change, your body doesn't
      if (!pay(p, RESTYLE_PRICE)) return noMoney;
      p.look = look;
      return { ok: true, msg: 'Estás bué estiloso(a)!', effect: { kind: 'look', look } };
    }
    case 'food': {
      const id = action.startsWith('food:') ? action.slice(5) : '';
      const f = FOODS.find(x => x.id === id);
      if (!f || !(place.foods ?? []).includes(id)) break;
      if (!pay(p, f.price)) return noMoney;
      return { ok: true, msg: `Comeste ${f.name}. Bué bom!`, effect: { kind: 'eat', food: id } };
    }
    case 'house': {
      const h = place.house!;
      const owned = p.houses.includes(place.id), rented = (p.rentals[place.id] ?? 0) > now;
      if (action === 'rent') {
        if (owned) return { ok: false, msg: 'Esta casa já é tua.' };
        if (!pay(p, h.rentPerWeek)) return noMoney;
        p.rentals[place.id] = Math.max(now, p.rentals[place.id] ?? 0) + WEEK_MS;
        return { ok: true, msg: `Arrendaste: ${place.name}, por uma semana.` };
      }
      if (action === 'buy') {
        if (owned) return { ok: false, msg: 'Esta casa já é tua.' };
        if (!pay(p, h.price)) return noMoney;
        p.houses.push(place.id);
        delete p.rentals[place.id];
        return { ok: true, msg: `Parabéns! ${place.name} agora é tua.` };
      }
      if (!owned && !rented) return { ok: false, msg: 'Precisas de arrendar ou comprar esta casa.' };
      if (action === 'sleep') { p.needs.energy = 100; return { ok: true, msg: 'Dormiste bem. Bom dia, banda!', effect: { kind: 'sleep' } }; }
      if (action === 'shower') { p.needs.hygiene = 100; return { ok: true, msg: 'Banho tomado. Cheiroso(a)!', effect: { kind: 'shower' } }; }
      if (action === 'cook') {
        const inv = p.inventory;
        if (!inv.mantimentos) return { ok: false, msg: 'Não tens mantimentos. Compra numa cantina.' };
        if (!inv.gas && !inv.botija) return { ok: false, msg: 'Precisas de uma botija de gás.' };
        if (!inv.gas) { inv.botija -= 1; if (!inv.botija) delete inv.botija; inv.gas = 4; } // one bottle = 4 meals
        inv.gas -= 1; if (!inv.gas) delete inv.gas;
        inv.mantimentos -= 1; if (!inv.mantimentos) delete inv.mantimentos;
        const fish = inv.peixe_fresco ? 1 : 0;
        if (fish) { inv.peixe_fresco -= 1; if (!inv.peixe_fresco) delete inv.peixe_fresco; }
        inv.jantar = Math.min(99, (inv.jantar ?? 0) + 2 + fish);
        return { ok: true, msg: `Cozinhaste ${2 + fish} pratos de jantar${fish ? ' (com o teu peixe!)' : ''}.`, effect: { kind: 'cook' } };
      }
      if (action === 'wardrobe') {
        const l = sanitizeLook(args.look);
        p.look = { ...p.look, top: l.top, topColor: l.topColor, pattern: l.pattern, bottom: l.bottom, bottomColor: l.bottomColor, hat: l.hat };
        return { ok: true, msg: 'Mudaste de roupa.', effect: { kind: 'look', look: p.look } };
      }
      if (action.startsWith('garage:')) {
        const v = action.slice(7) as VehicleKind;
        if (!p.vehicles.includes(v)) return { ok: false, msg: 'Não tens esse veículo.' };
        return { ok: true, msg: `O teu ${VEHICLES[v].name} está à porta.`, effect: { kind: 'spawnVehicle', vehicle: v } };
      }
      break;
    }
    case 'jobs': {
      const j = action.startsWith('job:') ? jobById(action.slice(4)) : undefined;
      if (!j) break;
      p.stats.shifts++;
      return { ok: true, msg: `Começaste o turno: ${j.name}.`, effect: { kind: 'startJob', job: j.id } };
    }
    case 'police':
      if (action === 'fine') { if (!pay(p, FINE)) return noMoney; return { ok: true, msg: 'Multa paga. O cadastro está limpo.', effect: { kind: 'clearWanted' } }; }
      if (action === 'arrest') {
        const fine = Math.min(Math.max(1000, Math.floor(p.money * 0.1)), p.money + p.bank);
        pay(p, fine);
        p.stats.arrests++;
        return { ok: true, msg: `Foste preso! Pagaste Kz ${fine.toLocaleString('pt-PT')} de multa.`, effect: { kind: 'clearWanted' } };
      }
      break;
  }
  return { ok: false, msg: 'Ação inválida.' };
}

/** Max distance (m) from a place for an action to be accepted. Forced actions work anywhere. */
export const ACTION_RANGE = 14;
export const FORCED_ACTIONS = new Set(['hospital:revive', 'esquadra:arrest']);
