import { DEFAULT_LOOK, newProfile, originById, type Profile, type ServerMsg } from '@mangole/shared';
import { Game } from './core/Game.ts';
import { loadSettings, saveSettings, PRESETS } from './core/Settings.ts';
import { Session } from './core/Session.ts';
import { Particles } from './world/Particles.ts';
import { VehicleManager } from './vehicles/VehicleManager.ts';
import { Traffic } from './npc/Traffic.ts';
import { Pedestrians } from './npc/Pedestrians.ts';
import { Menu } from './ui/Menu.ts';
import { MissionSystem } from './missions/MissionSystem.ts';
import { GameAudio } from './audio/GameAudio.ts';
import { Api } from './net/Api.ts';
import { NetClient } from './net/NetClient.ts';
import { RemotePlayers } from './net/RemotePlayers.ts';
import { Voice } from './net/Voice.ts';
import { Chat } from './ui/Chat.ts';
import { Dock } from './ui/Dock.ts';
import { Life } from './life/Life.ts';
import { TouchControls } from './ui/TouchControls.ts';
import { initSheets } from './ui/sheets.ts';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ui = document.getElementById('ui') as HTMLElement;
initSheets(ui);
const loading = document.getElementById('loading')!;
const loadingText = document.getElementById('loading-text')!;
const settings = loadSettings();
const session = new Session();
const audio = new GameAudio();
audio.setVolumes(settings.masterVolume, settings.musicVolume);

const step = (text: string) => new Promise<void>(r => { loadingText.textContent = text; setTimeout(r, 30); });

/** Everything that only exists while connected to the server. */
interface Online { net: NetClient; remotes: RemotePlayers; chat: Chat; voice: Voice; token: string }

async function boot() {
  await step('A desenhar as ruas de Luanda…');
  const game = new Game(canvas, ui, settings, DEFAULT_LOOK);
  await step('A estacionar os candongueiros…');
  const fx = new Particles(game.scene);
  const vehicles = new VehicleManager(game, fx);
  await step('A chamar as zungueiras…');
  const traffic = new Traffic(game, vehicles);
  const peds = new Pedestrians(game, vehicles);
  const applyCounts = () => {
    traffic.target = PRESETS[settings.quality].traffic;
    peds.target = PRESETS[settings.quality].pedestrians;
  };
  applyCounts();
  game.addSystem(vehicles);
  game.addSystem(traffic);
  game.addSystem(peds);
  const missions = new MissionSystem(game, vehicles, session, ui);
  game.addSystem(missions);
  game.addSystem(fx);
  await step('A acender os candeeiros da Marginal…');
  game.warmup();
  game.start();

  // ---------------------------------------------------------------- audio
  const unlockAudio = () => audio.unlock();
  addEventListener('pointerdown', unlockAudio);
  addEventListener('keydown', unlockAudio);
  vehicles.onHorn = () => audio.horn(0);
  traffic.onHonk = v => audio.horn(v.pos.distanceTo(game.player.pos));
  missions.onFlash = good => audio.jingle(good);
  let stepDist = 0, lastFlash = 0;
  game.addSystem({
    update(dt) {
      const v = vehicles.driving;
      const p = game.player;
      const pos = v ? v.pos : p.pos;
      let water = 0;
      for (let a = 0; a < 8; a++) if (!game.world.isLand(pos.x + Math.cos(a) * 30, pos.z + Math.sin(a) * 30)) water += 1 / 8;
      audio.update({ day: 1 - game.env.night, nearWater: water, rain: game.env.rainAmount, inVehicle: !!v, menu: game.mode !== 'play' });
      const pitch = v ? (v.kind === 'kupapata' ? 1.9 : v.kind === 'autocarro' || v.kind === 'camiao' ? 0.6 : 1) : 1;
      audio.setEngine(!!v && !v.wrecked && game.mode === 'play', v ? Math.abs(v.forwardSpeed) : 0, game.input.axis(['KeyS'], ['KeyW']), pitch);
      if (v && v.lastImpact > 4) audio.crash(v.lastImpact);
      if (v && game.input.wasPressed('KeyR')) game.hud.toast(audio.nextStation(), 'info');
      if (!v && p.onGround && p.speed > 0.5) { stepDist += p.speed * dt; if (stepDist > (p.speed > 4 ? 1.5 : 0.9)) { stepDist = 0; audio.step(); } }
      if (game.env.flash > 0.9 && lastFlash <= 0.9) audio.thunder();
      lastFlash = game.env.flash;
    },
  });

  // ---------------------------------------------------------------- dock, shop, inventory
  const sendOnline = (m: Parameters<NetClient['send']>[0]) => {
    if (!online || online.net.status !== 'online' || !session.online) return false;
    online.net.send(m);
    return true;
  };
  const dock = new Dock(game, session, {
    buy: item => sendOnline({ t: 'buy', item }),
    use: item => sendOnline({ t: 'use', item }),
    radio: () => audio.nextStation(),
    jobName: () => life.jobs.job?.name ?? null,
    endJob: () => life.jobs.stop(),
  }, ui);
  game.addSystem(dock);
  missions.onBuy = item => dock.buy(item);
  const life = new Life(game, vehicles, session, fx, ui);
  game.addSystem(life);
  life.sendAct = (place, action, args) => sendOnline({ t: 'act', place, action, args });
  life.sendNeeds = (h, e, y) => { sendOnline({ t: 'needs', h, e, y }); };
  life.jobs.claim = job => sendOnline({ t: 'job', job });
  life.jobs.payLocal = n => { session.addMoney(n); session.save(); };
  life.street.send = (id, action, args) => sendOnline({ t: 'sact', id, action, args });
  life.interiors.openBag = () => dock.openBag();

  // ---------------------------------------------------------------- phones & tablets
  if (TouchControls.supported()) {
    const touch = new TouchControls(game, ui);
    game.addSystem({ update: () => touch.update() });
  }

  // ---------------------------------------------------------------- persistence
  session.events.on('money', (kz: number) => game.hud.setMoney(kz));
  let autosave = 0;
  game.addSystem({
    update(dt) {
      if (game.mode !== 'play' || !session.profile) return;
      const p = session.profile;
      p.stats.playSeconds += dt;
      autosave += dt;
      if (autosave > 20) { autosave = 0; p.position = { x: game.player.pos.x, z: game.player.pos.z }; session.save(); }
    },
  });

  // ---------------------------------------------------------------- online
  let online: Online | null = null;
  let pendingToken: string | null = null;
  game.addSystem({ update(dt) { if (online) { online.remotes.update(dt); online.chat.update(); online.voice.update(); } } });

  const goOnline = (token: string) => {
    const net = new NetClient(token);
    const remotes = new RemotePlayers(game, vehicles, net);
    online = { net, remotes, chat: new Chat(game, net, ui), voice: new Voice(game, net, remotes), token };
    net.events.on('welcome', (m: Extract<ServerMsg, { t: 'welcome' }>) => {
      if (game.mode !== 'play') enterPlay(m.profile, true, true);
      game.hud.toast(`Online · ${m.instance}`, 'good');
    });
    net.events.on('reward', (m: Extract<ServerMsg, { t: 'reward' }>) => {
      session.setMoney(m.money);
      if (!m.id.startsWith('disc:')) missions.applyReward(m.id, m.amount);
      else game.hud.toast(`+Kz ${m.amount} (descoberta)`, 'good');
    });
    net.events.on('inventory', (m: Extract<ServerMsg, { t: 'inventory' }>) => {
      if (session.profile) session.profile.inventory = m.inv;
      session.setMoney(m.money);
      if (m.msg) game.hud.toast(m.msg, m.msg.startsWith('Compraste') ? 'good' : 'bad');
    });
    net.events.on('actResult', (m: Extract<ServerMsg, { t: 'actResult' }>) => life.onServerResult(m));
    net.events.on('roster', (m: Extract<ServerMsg, { t: 'roster' }>) => { rosterInfo = `${m.players.length}/${m.capacity} na ${m.instance}`; });
    net.events.on('error', (m: Extract<ServerMsg, { t: 'error' }>) => {
      if (game.mode !== 'play') menu.showMessage('Servidor', m.msg, () => menu.showMain());
      else game.hud.toast(m.msg, 'bad');
    });
    net.connect();
  };
  let rosterInfo = '';
  const leaveOnline = () => {
    if (!online) return;
    if (online.voice.enabled) online.voice.stop();
    online.net.close();
    online.remotes.clear();
    document.querySelector('.chat')?.remove();
    void Api.logout(online.token);
    online = null;
  };
  // Online, the server pays rewards; offline the client applies them locally.
  missions.requestReward = (id, secs) => {
    if (!online || online.net.status !== 'online' || !session.online) return false;
    online.net.send({ t: 'mission', id, secs });
    return true;
  };

  // ---------------------------------------------------------------- play / menus
  const enterPlay = (p: Profile, spawnAtSave: boolean, isOnline = false) => {
    session.start(p, isOnline, online?.token ?? null);
    game.player.model.setLook(p.look);
    const o = originById(p.origin);
    const at = spawnAtSave && p.position ? p.position : o.spawn;
    game.player.teleport(at.x, at.z, game.world, spawnAtSave ? game.player.yaw : o.spawn.yaw);
    game.player.model.root.visible = true;
    game.rig.yaw = o.spawn.yaw;
    game.rig.snap();
    game.hud.setMoney(p.money);
    game.mode = 'play';
    game.paused = false;
    menu.hide();
    const next = missions.nextStory();
    if (next) setTimeout(() => game.hud.toast(`Missão disponível: ${next.title} — procura o marcador amarelo (J)`, 'info'), 2500);
    game.hud.toast(spawnAtSave ? `Bem-vindo de volta, ${p.name}!` : `Bem-vindo à banda, ${p.name}! (${o.district})`, 'good');
    // First time: show how to play on this device (keyboard, touch or gamepad).
    let seen = false;
    try { seen = localStorage.getItem('mangole.help.seen') === '1'; } catch { /* storage blocked */ }
    if (!seen) {
      game.paused = true;
      menu.showControls(() => { game.paused = false; menu.hide(); try { localStorage.setItem('mangole.help.seen', '1'); } catch { /* ignore */ } }, true);
    }
  };

  const pause = () => {
    if (game.mode !== 'play' || game.paused) return;
    game.paused = true;
    game.input.unlock();
    session.save();
    menu.showPause();
  };

  // Installable web app (PWA): the service worker only runs on production builds so it never
  // interferes with Vite's live reload during development.
  let installPrompt: (Event & { prompt: () => Promise<void> }) | null = null;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e as typeof installPrompt; if (game.mode === 'menu') menu.showMain(); });
  if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

  const menu: Menu = new Menu(ui, {
    canInstall: () => !!installPrompt,
    onInstall: async () => { if (!installPrompt) return; await installPrompt.prompt(); installPrompt = null; menu.showMain(); },
    hasSave: () => Session.loadOffline() !== null,
    saveSummary: () => {
      const p = Session.loadOffline();
      return p ? `${p.name} · Kz ${p.money.toLocaleString('pt-PT')}` : '';
    },
    onContinue: () => { const p = Session.loadOffline(); if (p) enterPlay(p, true); },
    onNewGame: () => { pendingToken = null; game.mode = 'creator'; menu.showCreator(); },
    onOnline: () => menu.showAuth(async (mode, user, pass) => {
      try {
        const r = mode === 'login' ? await Api.login(user, pass) : await Api.register(user, pass);
        if (r.profile) { goOnline(r.token); return null; }
        pendingToken = r.token; // new account: create the character first
        game.mode = 'creator';
        menu.showCreator();
        return null;
      } catch (e) { return (e as Error).message; }
    }, () => menu.showMain()),
    onCreated: (name, look, origin) => {
      if (pendingToken) {
        const token = pendingToken;
        Api.createCharacter(token, name, look, origin)
          .then(() => { pendingToken = null; goOnline(token); })
          .catch(e => menu.showMessage('Erro', (e as Error).message, () => menu.showCreator(look)));
        return;
      }
      Session.clearOffline();
      enterPlay(newProfile(name, look, origin, originById(origin).money), false);
      session.save();
    },
    onLookPreview: look => game.player.model.setLook(look),
    onSettings: s => { saveSettings(s); game.applySettings(s); applyCounts(); audio.setVolumes(s.masterVolume, s.musicVolume); },
    onResume: () => { game.paused = false; menu.hide(); },
    onQuitToMenu: () => {
      if (session.profile) session.profile.position = { x: game.player.pos.x, z: game.player.pos.z };
      session.save();
      vehicles.ejectNow();
      missions.cancel(false);
      life.jobs.stop(false);
      life.police.clear();
      leaveOnline();
      game.paused = false;
      game.mode = 'menu';
      menu.showMain();
    },
    onBackFromCreator: () => { pendingToken = null; game.mode = 'menu'; menu.showMain(); },
    serverStatus: async () => {
      try {
        const r = await fetch('/api/health', { signal: AbortSignal.timeout(2500) });
        if (!r.ok) return null;
        const j = await r.json();
        return { online: true, players: j.players ?? 0, capacity: j.capacity ?? 0 };
      } catch { return null; }
    },
  }, settings);

  // Esc / the player releasing the mouse pauses the game (not dialogs or chat releasing it).
  addEventListener('keydown', e => {
    if (e.code !== 'Escape' || game.mode !== 'play' || game.map.isOpen()) return;
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
    if (game.paused) { game.paused = false; menu.hide(); } else pause();
  });
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement || game.mode !== 'play' || game.map.isOpen() || game.paused) return;
    if (performance.now() - game.input.intentionalUnlockAt < 500) return;
    pause();
  });
  addEventListener('beforeunload', () => session.save());
  // Switching app or locking the phone: pause the game, save, and silence the audio.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { pause(); session.save(); void audio.ctx?.suspend(); }
    else void audio.ctx?.resume();
  });

  loading.classList.add('done');
  setTimeout(() => loading.remove(), 700);
  menu.showMain();
  Object.assign(window, { game, vehicles, traffic, peds, session, menu, missions, audio, life, getOnline: () => online, rosterInfo: () => rosterInfo });
}

boot().catch(err => {
  console.error(err);
  loadingText.textContent = `Erro ao iniciar: ${err?.message ?? err}. O teu browser suporta WebGL 2?`;
});
