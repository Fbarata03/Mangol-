import {
  BOTTOM_STYLES, CLOTH_COLORS, DEFAULT_LOOK, HAIR_COLORS, HAIR_STYLES, HATS, ORIGINS, SKIN_TONES, TOP_STYLES,
  randomLook, sanitizeName, type CharacterLook,
} from '@mangole/shared';
import { el } from './dom.ts';
import { PRESETS, type Quality, type Settings } from '../core/Settings.ts';

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

export interface MenuHandlers {
  canInstall: () => boolean;
  onInstall: () => void;
  hasSave: () => boolean;
  saveSummary: () => string;
  onContinue: () => void;
  onNewGame: () => void;
  onOnline: () => void;
  onCreated: (name: string, look: CharacterLook, origin: string) => void;
  onLookPreview: (look: CharacterLook) => void;
  onSettings: (s: Settings) => void;
  onResume: () => void;
  onQuitToMenu: () => void;
  onBackFromCreator: () => void;
  serverStatus: () => Promise<{ online: boolean; players: number; capacity: number } | null>;
}

/** All full-screen menus. Plain DOM + CSS, styled with Angolan colours and wax-print accents. */
export class Menu {
  private root: HTMLElement;
  private current: HTMLElement | null = null;

  constructor(parent: HTMLElement, private h: MenuHandlers, private settings: Settings) {
    this.root = el('div', { class: 'menu-root' });
    parent.appendChild(this.root);
  }

  private mount(screen: HTMLElement) {
    this.current?.remove();
    this.current = screen;
    this.root.appendChild(screen);
    this.root.classList.remove('hidden');
  }
  hide() { this.current?.remove(); this.current = null; this.root.classList.add('hidden'); }
  get visible() { return this.current !== null; }

  private btn(label: string, onClick: () => void, cls = '', hint = '') {
    const b = el('button', { class: `mbtn ${cls}`, type: 'button' }, el('span', {}, label));
    if (hint) b.append(el('small', {}, hint));
    b.addEventListener('click', onClick);
    return b;
  }

  // ------------------------------------------------------------------ main menu
  showMain() {
    const status = el('div', { class: 'srv-status' }, el('i', { class: 'dot' }), 'A verificar o servidor…');
    const list = el('div', { class: 'mbtns' });
    if (this.h.hasSave()) list.append(this.btn('Continuar', () => this.h.onContinue(), 'primary', this.h.saveSummary()));
    list.append(
      this.btn('Novo jogo', () => this.h.onNewGame(), this.h.hasSave() ? '' : 'primary', 'Modo história · offline'),
      this.btn('Jogar online', () => this.h.onOnline(), '', 'Conta, servidor partilhado'),
      this.btn('Definições', () => this.showSettings(() => this.showMain())),
      this.btn('Controlos', () => this.showControls(() => this.showMain())),
    );
    if (this.h.canInstall()) list.append(this.btn('Instalar a app', () => this.h.onInstall(), '', 'Joga no ecrã inicial, sem browser'));
    const screen = el('div', { class: 'screen main-menu' },
      el('div', { class: 'wax-strip' }),
      el('div', { class: 'mm-left' },
        el('div', { class: 'logo' }, el('span', { class: 'logo-a' }, 'MANGOL'), el('span', { class: 'logo-b' }, 'É')),
        el('div', { class: 'logo-flag' }, el('i'), el('i'), el('i'), el('i'), el('i')),
        el('div', { class: 'tagline' }, 'A banda é tua, kamba. ', el('em', {}, 'Luanda'), ' · mundo aberto · multijogador'),
        list,
        status,
      ),
      el('div', { class: 'mm-right' },
        el('div', { class: 'card' },
          el('h3', {}, 'Já na banda'),
          el('ul', {},
            el('li', {}, 'Luanda central: Marginal, Baixa, Ilha, Kinaxixi, Fortaleza'),
            el('li', {}, 'Casas com interior, banco, empregos, stand, bombas'),
            el('li', {}, 'Rua viva: zungueiras, kínguilas, grelhadores, dominó, chafariz'),
            el('li', {}, 'Missões, polícia, multijogador, chat, rádio de Kuduro'),
          ),
          el('h3', {}, 'A seguir'),
          el('ul', { class: 'soon' },
            el('li', {}, 'Negócios próprios e decoração da casa'),
            el('li', {}, 'Mais bairros: Talatona, Kilamba, Cazenga'),
            el('li', {}, 'Benguela, Huambo, Lubango e outras províncias'),
          ),
        ),
      ),
      el('div', { class: 'mm-foot' }, 'v0.1 · grátis · sem compras com dinheiro real'),
    );
    this.mount(screen);
    this.h.serverStatus().then(s => {
      status.classList.toggle('on', !!s?.online);
      status.lastChild!.textContent = s?.online ? `Servidor online · ${s.players}/${s.capacity} jogadores` : 'Servidor offline — joga no modo história';
    });
  }

  // ------------------------------------------------------------------ character creator
  showCreator(initial: CharacterLook = DEFAULT_LOOK) {
    let look: CharacterLook = { ...initial };
    let origin = 'baixa';
    let tab: 'corpo' | 'cabelo' | 'roupa' | 'origem' = 'corpo';
    const name = el('input', { class: 'minput', maxlength: '20', placeholder: 'O teu nome na banda', value: '' });
    const err = el('div', { class: 'merr' });
    const body = el('div', { class: 'cc-body' });
    const tabs = el('div', { class: 'cc-tabs' });
    const set = (k: keyof CharacterLook, v: number) => { (look as unknown as Record<string, number>)[k] = v; this.h.onLookPreview(look); render(); };

    const swatches = (label: string, k: keyof CharacterLook, colors: number[]) => el('div', { class: 'cc-field' },
      el('label', {}, label),
      el('div', { class: 'swatches' }, ...colors.map((c, i) => {
        const b = el('button', { class: `sw ${look[k] === i ? 'on' : ''}`, type: 'button', style: `background:${hex(c)}`, 'aria-label': `${label} ${i + 1}` });
        b.onclick = () => set(k, i);
        return b;
      })));
    const chips = (label: string, k: keyof CharacterLook, names: string[]) => el('div', { class: 'cc-field' },
      el('label', {}, label),
      el('div', { class: 'chips' }, ...names.map((n, i) => {
        const b = el('button', { class: `chip ${look[k] === i ? 'on' : ''}`, type: 'button' }, n);
        b.onclick = () => set(k, i);
        return b;
      })));

    const render = () => {
      tabs.replaceChildren(...([['corpo', '01', 'Corpo'], ['cabelo', '02', 'Cabelo'], ['roupa', '03', 'Roupa'], ['origem', '04', 'Origem']] as const).map(([id, n, label]) => {
        const b = el('button', { class: `cc-tab ${tab === id ? 'on' : ''}`, type: 'button', 'aria-pressed': String(tab === id) }, label); void n;
        b.onclick = () => { tab = id; render(); };
        return b;
      }));
      switch (tab) {
        case 'corpo':
          body.replaceChildren(chips('Corpo', 'body', ['Homem', 'Mulher']), swatches('Pele', 'skin', SKIN_TONES));
          break;
        case 'cabelo':
          body.replaceChildren(chips('Estilo', 'hair', HAIR_STYLES), swatches('Cor do cabelo', 'hairColor', HAIR_COLORS), chips('Chapéu', 'hat', HATS));
          break;
        case 'roupa':
          body.replaceChildren(
            chips('Parte de cima', 'top', TOP_STYLES), swatches('Cor', 'topColor', CLOTH_COLORS),
            chips('Padrão do pano', 'pattern', ['Sol de Benguela', 'Kianda', 'Mussulo', 'Welwitschia']),
            chips('Parte de baixo', 'bottom', BOTTOM_STYLES), swatches('Cor de baixo', 'bottomColor', CLOTH_COLORS));
          break;
        case 'origem':
          body.replaceChildren(el('div', { class: 'origins' }, ...ORIGINS.map(o => {
            const c = el('button', { class: `origin ${o.id === origin ? 'sel' : ''}`, type: 'button' },
              el('b', {}, o.name), el('small', {}, `${o.district} · Kz ${o.money.toLocaleString('pt-PT')}`), el('p', {}, o.description));
            c.onclick = () => { origin = o.id; render(); };
            return c;
          })));
          break;
      }
    };
    render();

    const start = this.btn('Entrar na banda', () => {
      const n = sanitizeName(name.value);
      if (!n) { err.textContent = 'Escolhe um nome com 2 a 20 letras.'; name.focus(); return; }
      this.h.onCreated(n, look, origin);
    }, 'primary');
    const random = el('button', { class: 'surprise', type: 'button' }, 'Surpreende-me ↗');
    random.onclick = () => { look = randomLook(); this.h.onLookPreview(look); render(); };
    const back = this.btn('Voltar', () => this.h.onBackFromCreator());

    this.mount(el('div', { class: 'screen creator' },
      el('div', { class: 'zigzag' }),
      el('div', { class: 'cc-hero' },
        el('h1', {}, 'Ninguém escolhe', el('br'), 'onde ', el('em', {}, 'nasce'), '.'),
        el('p', {}, 'Mas a história que fazes na banda é tua.')),
      el('div', { class: 'cc-panel' },
        el('div', { class: 'cc-head' }, el('h2', {}, 'O teu visual'), random),
        name, err, tabs, body,
        el('div', { class: 'cc-actions' }, back, start),
      ),
      el('div', { class: 'cc-hint' }, 'A personagem roda sozinha · no comando: D-pad e ✕'),
    ));
    this.h.onLookPreview(look);
    if (!matchMedia('(pointer: coarse)').matches) setTimeout(() => name.focus(), 50);
  }

  // ------------------------------------------------------------------ settings
  showSettings(back: () => void) {
    const s = { ...this.settings };
    const q = el('div', { class: 'seg' });
    const renderQ = () => q.replaceChildren(...(Object.keys(PRESETS) as Quality[]).map(k => {
      const b = el('button', { class: k === s.quality ? 'on' : '', type: 'button' }, { baixo: 'Baixo', medio: 'Médio', alto: 'Alto' }[k]);
      b.onclick = () => { s.quality = k; renderQ(); };
      return b;
    }));
    renderQ();
    const check = (key: 'adaptive' | 'invertY' | 'showFps' | 'voiceEnabled', label: string) => {
      const i = el('input', { type: 'checkbox' });
      i.checked = s[key];
      i.onchange = () => { s[key] = i.checked; };
      return el('label', { class: 'chk' }, i, label);
    };
    const range = (key: 'mouseSensitivity' | 'masterVolume' | 'musicVolume', label: string, min: number, max: number, step: number) => {
      const i = el('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(s[key]) });
      i.oninput = () => { s[key] = Number(i.value); };
      return el('label', { class: 'rng' }, el('span', {}, label), i);
    };
    this.mount(el('div', { class: 'screen dialog' },
      el('div', { class: 'dlg' },
        el('h2', {}, 'Definições'),
        el('h4', {}, 'Qualidade gráfica'), q,
        el('p', { class: 'muted' }, 'Baixo: sem sombras, menos peões — ideal para portáteis e internet lenta.'),
        check('adaptive', 'Resolução adaptativa (baixa a resolução quando os FPS caem)'),
        check('showFps', 'Mostrar FPS e estatísticas'),
        range('mouseSensitivity', 'Sensibilidade do rato', 0.3, 2.5, 0.1),
        check('invertY', 'Inverter eixo vertical'),
        range('masterVolume', 'Volume geral', 0, 1, 0.05),
        range('musicVolume', 'Volume da rádio', 0, 1, 0.05),
        check('voiceEnabled', 'Ativar chat de voz (pede microfone no modo online)'),
        el('div', { class: 'cc-actions' },
          this.btn('Cancelar', back),
          this.btn('Guardar', () => { Object.assign(this.settings, s); this.h.onSettings(this.settings); back(); }, 'primary')),
      )));
  }

  showControls(back: () => void, intro = false) {
    const rows: [string, string][] = [
      ['W A S D / setas', 'Andar · conduzir'], ['Shift', 'Correr (gasta energia)'], ['Espaço', 'Saltar · travão de mão'],
      ['Rato / arrastar', 'Rodar a câmara'], ['Q / C', 'Rodar a câmara sem rato'], ['Roda do rato', 'Zoom'], ['F', 'Entrar / sair de veículo'],
      ['E', 'Falar · interagir'], ['H', 'Buzina'], ['G', 'Sirene (polícia, ambulância)'], ['R', 'Mudar de rádio'],
      ['M', 'Mapa'], ['J', 'Missões'], ['I', 'Mochila'], ['P', 'Telemóvel'], ['B', 'Gestos'], ['K', 'Terminar turno'], ['T', 'Chat (online)'], ['V', 'Falar por voz (online)'], ['Esc', 'Pausa'],
    ];
    const touchRows: [string, string][] = [
      ['Polegar esquerdo', 'Joystick: andar'], ['Arrastar à direita', 'Rodar a câmara'], ['Saltar', 'Saltar'], ['No carro', '◀ ▶ virar · Acelerar · Travar (marcha-atrás) · Mão: travão de mão'], ['Botão amarelo', 'O que está perto: falar, entrar, comprar'],
      ['Carro', 'Entrar / sair'], ['Ação', 'Falar · usar · comprar'], ['Correr', 'Ligar / desligar corrida'], ['Barra de baixo', 'Telemóvel, mapa, missões, mochila, gestos, chat, voz'], ['II', 'Pausa'],
    ];
    const padRows: [string, string][] = [
      ['Analógico esq.', 'Andar · virar'], ['Analógico dir.', 'Câmara'], ['R2 / L2', 'Acelerar / travar'], ['✕', 'Saltar · travão de mão'],
      ['△', 'Entrar / sair'], ['▢', 'Falar · usar'], ['○', 'Buzina'], ['L3', 'Correr'], ['L1 / R1', 'Sirene / rádio'], ['Options', 'Pausa'], ['D-pad', 'Missões, mochila, chat, voz · navegar nos menus'],
    ];
    let tab: 'kb' | 'touch' | 'pad' = matchMedia('(pointer: coarse)').matches ? 'touch' : 'kb';
    const grid = el('div', { class: 'keys' });
    const tabs = el('div', { class: 'seg' });
    const render = () => {
      tabs.replaceChildren(...([['kb', 'Teclado e rato'], ['touch', 'Ecrã tátil'], ['pad', 'Comando']] as const).map(([id, label]) => {
        const b = el('button', { class: tab === id ? 'on' : '', type: 'button' }, label);
        b.onclick = () => { tab = id; render(); };
        return b;
      }));
      grid.replaceChildren(...(tab === 'kb' ? rows : tab === 'touch' ? touchRows : padRows).map(([k, v]) => el('div', { class: 'key-row' }, el('kbd', {}, k), el('span', {}, v))));
    };
    render();
    this.mount(el('div', { class: 'screen dialog' },
      el('div', { class: 'dlg' },
        el('h2', {}, intro ? 'Como jogar' : 'Controlos'),
        intro ? el('p', { class: 'muted' }, 'Joga com teclado e rato, ecrã tátil ou comando — podes trocar a qualquer momento. Vê isto outra vez em Pausa → Controlos.') : el('span'),
        tabs, grid,
        el('div', { class: 'cc-actions' }, this.btn(intro ? 'Bora jogar!' : 'Voltar', back, 'primary')),
      )));
  }

  showPause() {
    this.mount(el('div', { class: 'screen dialog pause' },
      el('div', { class: 'dlg small' },
        el('h2', {}, 'Pausa'),
        el('div', { class: 'mbtns' },
          this.btn('Continuar', () => this.h.onResume(), 'primary'),
          this.btn('Definições', () => this.showSettings(() => this.showPause())),
          this.btn('Controlos', () => this.showControls(() => this.showPause())),
          this.btn('Guardar e sair para o menu', () => this.h.onQuitToMenu()),
        ),
      )));
  }

  /** Simple message dialog (errors, info). */
  showMessage(title: string, text: string, back: () => void) {
    this.mount(el('div', { class: 'screen dialog' },
      el('div', { class: 'dlg small' }, el('h2', {}, title), el('p', {}, text), el('div', { class: 'cc-actions' }, this.btn('OK', back, 'primary')))));
  }

  /** Online login / registration form. */
  showAuth(submit: (mode: 'login' | 'register', user: string, pass: string) => Promise<string | null>, back: () => void) {
    let mode: 'login' | 'register' = 'login';
    const user = el('input', { class: 'minput', placeholder: 'Utilizador', autocomplete: 'username', maxlength: '20' });
    const pass = el('input', { class: 'minput', placeholder: 'Palavra-passe (mín. 8)', type: 'password', autocomplete: 'current-password' });
    const err = el('div', { class: 'merr' });
    const title = el('h2', {}, 'Entrar');
    const go = this.btn('Entrar', async () => {
      err.textContent = '';
      go.setAttribute('disabled', '');
      const e = await submit(mode, user.value.trim(), pass.value);
      go.removeAttribute('disabled');
      if (e) err.textContent = e;
    }, 'primary');
    const toggle = el('a', { href: '#', class: 'link' }, 'Ainda não tens conta? Cria uma');
    toggle.onclick = ev => {
      ev.preventDefault();
      mode = mode === 'login' ? 'register' : 'login';
      title.textContent = mode === 'login' ? 'Entrar' : 'Criar conta';
      (go.firstChild as HTMLElement).textContent = mode === 'login' ? 'Entrar' : 'Criar conta';
      toggle.textContent = mode === 'login' ? 'Ainda não tens conta? Cria uma' : 'Já tens conta? Entra';
    };
    pass.onkeydown = e => { if (e.key === 'Enter') go.click(); };
    this.mount(el('div', { class: 'screen dialog' },
      el('div', { class: 'dlg small' }, title,
        el('p', { class: 'muted' }, 'Servidor local de desenvolvimento. A palavra-passe é guardada com hash (scrypt).'),
        user, pass, err,
        el('div', { class: 'cc-actions' }, this.btn('Voltar', back), go), toggle)));
    if (!matchMedia('(pointer: coarse)').matches) setTimeout(() => user.focus(), 50);
  }
}
