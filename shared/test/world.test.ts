import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LUANDA, MISSIONS, STORY_NPCS, ColliderGrid, buildColliders, buildRoadGraph, generateBuildings, isLand,
  lightState, sanitizeLook, sanitizeProfile, geoToLocal, localToGeo, CITIES,
} from '../src/index.ts';

test('city generation is deterministic (client and server agree)', () => {
  const a = generateBuildings(LUANDA), b = generateBuildings(LUANDA);
  assert.ok(a.length > 500);
  assert.deepEqual(a.slice(0, 20), b.slice(0, 20));
});

test('no building sits on a road', () => {
  const buildings = generateBuildings(LUANDA);
  for (const r of LUANDA.roads) {
    const hw = r.width / 2;
    const x0 = Math.min(r.ax, r.bx) - hw, x1 = Math.max(r.ax, r.bx) + hw, z0 = Math.min(r.az, r.bz) - hw, z1 = Math.max(r.az, r.bz) + hw;
    for (const bd of buildings) {
      const overlap = bd.x + bd.w / 2 > x0 && bd.x - bd.w / 2 < x1 && bd.z + bd.d / 2 > z0 && bd.z - bd.d / 2 < z1;
      assert.ok(!overlap, `building at ${bd.x},${bd.z} overlaps ${r.name}`);
    }
  }
});

test('road graph is connected', () => {
  const g = buildRoadGraph(LUANDA);
  const seen = new Set([0]), stack = [0];
  while (stack.length) {
    const n = g.nodes[stack.pop()!];
    for (const id of n.edges) { const e = g.edges[id]; const o = e.a === n.id ? e.b : e.a; if (!seen.has(o)) { seen.add(o); stack.push(o); } }
  }
  assert.equal(seen.size, g.nodes.length);
});

test('collider pushes a circle out of a box', () => {
  const g = new ColliderGrid();
  g.add({ x0: 0, z0: 0, x1: 10, z1: 10, h: 5 });
  const r = g.resolveCircle(-0.2, 5, 0.5);
  assert.ok(r.hit);
  assert.ok(r.x <= -0.5 + 1e-6);
  assert.ok(!g.resolveCircle(5, 5, 0.5, 6).hit, 'standing above the box ignores it');
});

test('story NPCs and spawn points are reachable (on land, not inside buildings)', () => {
  const grid = buildColliders(LUANDA, generateBuildings(LUANDA));
  for (const n of STORY_NPCS) {
    assert.ok(isLand(LUANDA, n.x, n.z), `${n.name} on land`);
    assert.ok(!grid.resolveCircle(n.x, n.z, 0.4).hit, `${n.name} not inside a building`);
  }
  assert.ok(!grid.resolveCircle(LUANDA.spawn.x, LUANDA.spawn.z, 0.4).hit);
});

test('missions reference existing givers and prerequisites', () => {
  const ids = new Set(MISSIONS.map(m => m.id));
  for (const m of MISSIONS) {
    assert.ok(STORY_NPCS.some(n => n.id === m.giver), `${m.id} giver`);
    for (const r of m.requires) assert.ok(ids.has(r), `${m.id} requires ${r}`);
    assert.ok(m.steps.length > 0);
  }
});

test('traffic lights never show green on both axes', () => {
  for (let t = 0; t < 60; t += 0.5) assert.ok(!(lightState(3, t, true) === 'green' && lightState(3, t, false) === 'green'));
});

test('untrusted input is sanitised', () => {
  assert.equal(sanitizeLook({ skin: 999, body: 1 }).body, 1);
  assert.equal(sanitizeLook({ skin: 999 }).skin, 2);
  assert.equal(sanitizeProfile({ name: '<script>' }), null);
  assert.equal(sanitizeProfile({ name: 'Nzinga', money: -50 })!.money, 0);
});

test('geo projection round-trips and cities are placed in Angola', () => {
  const o = CITIES[0].geo;
  const p = geoToLocal({ lat: -8.9, lon: 13.3 }, o);
  const back = localToGeo(p.x, p.z, o);
  assert.ok(Math.abs(back.lat + 8.9) < 1e-6 && Math.abs(back.lon - 13.3) < 1e-6);
  for (const c of CITIES) assert.ok(c.geo.lat < -4 && c.geo.lat > -18.5 && c.geo.lon > 11.5 && c.geo.lon < 24.5, c.name);
});

import { PLACES, performAction, newProfile, DEFAULT_LOOK, WEEK_MS } from '../src/index.ts';

test('every life place is reachable (on land, not inside a building)', () => {
  const grid = buildColliders(LUANDA, generateBuildings(LUANDA));
  for (const p of PLACES) {
    assert.ok(isLand(LUANDA, p.x, p.z), `${p.name} on land`);
    assert.ok(!grid.resolveCircle(p.x, p.z, 0.5).hit, `${p.name} not inside a building`);
  }
});

test('economy rules: bank, rent, sleep, buy car, fines', () => {
  const p = newProfile('Teste', DEFAULT_LOOK, 'baixa', 10000);
  const now = Date.now();
  assert.ok(performAction(p, 'atm_mutamba', 'deposit', { amount: 4000 }, now).ok);
  assert.equal(p.money, 6000); assert.equal(p.bank, 4000);
  assert.ok(!performAction(p, 'atm_mutamba', 'withdraw', { amount: 9999 }, now).ok);
  assert.ok(!performAction(p, 'casa_rangel', 'sleep', {}, now).ok, 'cannot sleep in a house you do not rent');
  assert.ok(performAction(p, 'casa_rangel', 'rent', {}, now).ok);
  assert.equal(p.rentals.casa_rangel, now + WEEK_MS);
  assert.equal(performAction(p, 'casa_rangel', 'sleep', {}, now).effect?.kind, 'sleep');
  assert.ok(!performAction(p, 'dealer', 'buy:jipe', {}, now).ok, 'cannot afford a jeep');
  p.bank += 30000;
  const r = performAction(p, 'dealer', 'buy:kupapata', {}, now);
  assert.ok(r.ok && p.vehicles.includes('kupapata'));
  assert.equal(p.money + p.bank, 6000 + 4000 - 1500 + 30000 - 25000, 'cash is spent before the bank');
  const look = performAction(p, 'moda', 'restyle', { look: { ...DEFAULT_LOOK, skin: 5, hair: 3 } }, now);
  assert.ok(look.ok && p.look.hair === 3 && p.look.skin === DEFAULT_LOOK.skin, 'restyle cannot change skin');
});

import { generateStreetObjects, performStreetAction, streetActions } from '../src/index.ts';

test('street objects: plenty of Luanda street life, reachable and server-checkable', () => {
  const objs = generateStreetObjects(LUANDA);
  const types = new Set(objs.map(o => o.type));
  for (const t of ['grelha', 'kitanda', 'chafariz', 'lavador', 'domino', 'canoa', 'ginasio', 'lomba', 'buraco', 'baliza']) assert.ok(types.has(t as never), `has ${t}`);
  assert.ok(objs.length > 150, `${objs.length} objects`);
  assert.deepEqual(generateStreetObjects(LUANDA).map(o => o.id), objs.map(o => o.id), 'deterministic');
  const grid = buildColliders(LUANDA, generateBuildings(LUANDA));
  for (const o of objs) if (streetActions(o).length) assert.ok(isLand(LUANDA, o.x, o.z) && !grid.resolveCircle(o.x, o.z, 0.5).hit, `${o.type} at ${o.x},${o.z} reachable`);
});

test('street actions and home life: buy, fish, cook, shower', () => {
  const p = newProfile('Teste', DEFAULT_LOOK, 'baixa', 10000);
  const objs = generateStreetObjects(LUANDA);
  const merc = objs.find(o => o.type === 'mercearia')!, bot = objs.find(o => o.type === 'botijas')!, canoa = objs.find(o => o.type === 'canoa')!;
  assert.ok(performStreetAction(p, merc, 'item:mantimentos', {}, Math.random).ok);
  assert.ok(performStreetAction(p, bot, 'item:botija', {}, Math.random).ok);
  assert.equal(performStreetAction(p, canoa, 'fish', {}, () => 0.1).streetEffect?.kind, 'fish');
  assert.equal(p.inventory.peixe_fresco, 1);
  const now = Date.now();
  assert.ok(performAction(p, 'casa_rangel', 'rent', {}, now).ok);
  const cook = performAction(p, 'casa_rangel', 'cook', {}, now);
  assert.ok(cook.ok, cook.msg);
  assert.equal(p.inventory.jantar, 3, 'two meals + one with your own fish');
  assert.equal(p.inventory.gas, 3, 'a gas bottle lasts four meals');
  p.needs.hygiene = 10;
  assert.ok(performAction(p, 'casa_rangel', 'shower', {}, now).ok);
  assert.equal(p.needs.hygiene, 100);
});
