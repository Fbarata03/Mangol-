import type { CharacterLook } from './character.ts';
import type { VehicleKind } from './vehicles.ts';

/** Story characters (original). */
export interface StoryNpc { id: string; name: string; role: string; x: number; z: number; yaw: number; look: CharacterLook }

export const STORY_NPCS: StoryNpc[] = [
  { id: 'zeca', name: 'Tio Zeca', role: 'Dono da linha de candongueiros Mutamba–Kinaxixi', x: -62, z: 16, yaw: Math.PI,
    look: { body: 0, skin: 1, hair: 1, hairColor: 0, top: 1, topColor: 6, pattern: 0, bottom: 0, bottomColor: 8, hat: 2 } },
  { id: 'lurdes', name: 'Mana Lurdes', role: 'Zungueira do Kinaxixi, sabe tudo de todos', x: 210, z: 309, yaw: Math.PI,
    look: { body: 1, skin: 2, hair: 5, hairColor: 0, top: 4, topColor: 3, pattern: 1, bottom: 2, bottomColor: 2, hat: 0 } },
  { id: 'kilu', name: 'Kilú', role: 'DJ de kuduro e kamba de infância', x: 90, z: -536.5, yaw: Math.PI,
    look: { body: 0, skin: 3, hair: 4, hairColor: 0, top: 0, topColor: 3, pattern: 2, bottom: 1, bottomColor: 4, hat: 1 } },
  { id: 'esperanca', name: 'Dona Esperança', role: 'Dona do restaurante "Mufete da Ilha"', x: -210, z: -536.5, yaw: Math.PI,
    look: { body: 1, skin: 1, hair: 5, hairColor: 0, top: 4, topColor: 0, pattern: 3, bottom: 2, bottomColor: 0, hat: 0 } },
];

export type Line = [speaker: string, text: string];
export type MissionCategory = 'historia' | 'trabalho' | 'corrida' | 'exploracao' | 'social';

export type Step =
  | { type: 'talk'; lines: Line[] }
  | { type: 'goto'; x: number; z: number; r?: number; text: string; inVehicle?: boolean; timeLimit?: number }
  | { type: 'enter'; kind: VehicleKind; spawn: { x: number; z: number; heading: number }; text: string }
  | { type: 'pickup'; stops: [number, number][]; text: string; timeLimit?: number }
  | { type: 'deliver'; x: number; z: number; text: string; timeLimit?: number; maxDamage?: number }
  | { type: 'race'; points: [number, number][]; rivals: number; text: string }
  | { type: 'follow'; kind: VehicleKind; path: [number, number][]; speed: number; minDist: number; maxDist: number; text: string }
  | { type: 'dance'; seconds: number; text: string };

export interface Mission {
  id: string;
  title: string;
  giver: string;              // StoryNpc id
  category: MissionCategory;
  summary: string;
  requires: string[];
  reward: number;             // Kz, paid by the server when online
  repeatable?: boolean;
  /** Where the mission ends — the server checks the player is near here before paying. */
  end: { x: number; z: number };
  /** Minimum plausible duration in seconds (anti-cheat for online rewards). */
  minSeconds: number;
  steps: Step[];
}

export const MISSIONS: Mission[] = [
  {
    id: 'regresso', title: 'Regresso à Banda', giver: 'zeca', category: 'historia', requires: [], reward: 500, minSeconds: 5,
    summary: 'Voltaste a Luanda depois de anos fora. O Tio Zeca espera-te na Mutamba.',
    end: { x: -62, z: 16 },
    steps: [{ type: 'talk', lines: [
      ['Tio Zeca', 'Ééé, olha quem chegou! Estás bué crescido, sobrinho!'],
      ['Tio Zeca', 'A banda mudou muito. O Mabeco anda a comprar as linhas todas de candongueiro.'],
      ['Tio Zeca', 'Se não fizermos kumbu este mês, perco a minha linha Mutamba–Kinaxixi.'],
      ['Tio Zeca', 'Preciso de alguém de confiança ao volante. Estás pronto?'],
    ] }],
  },
  {
    id: 'primeira_corrida', title: 'Primeira Corrida', giver: 'zeca', category: 'historia', requires: ['regresso'], reward: 3000, minSeconds: 60,
    summary: 'Conduz o candongueiro do Tio Zeca, apanha passageiros em três paragens e leva-os ao Kinaxixi.',
    end: { x: 225, z: 303 },
    steps: [
      { type: 'talk', lines: [['Tio Zeca', 'O azul e branco ali é o meu orgulho. Trata-o bem!'], ['Tio Zeca', 'Três paragens, depois Kinaxixi. E nada de correrias, ouviste?']] },
      { type: 'enter', kind: 'candongueiro', spawn: { x: -40, z: 30, heading: Math.PI / 2 }, text: 'Entra no candongueiro do Tio Zeca (F).' },
      { type: 'pickup', stops: [[-200, -153.5], [-296, -60], [455, 225]], text: 'Apanha os passageiros nas paragens (pára em cima do marcador).', timeLimit: 300 },
      { type: 'deliver', x: 225, z: 303, text: 'Leva os passageiros ao Mercado do Kinaxixi.', timeLimit: 150, maxDamage: 70 },
      { type: 'talk', lines: [['Passageira', 'Obrigada, motorista! Até que conduzes bem, hein.'], ['Tio Zeca (telefone)', 'Já me disseram que correu bem. Passa pela Mana Lurdes, ela precisa de ajuda.']] },
    ],
  },
  {
    id: 'encomenda_lurdes', title: 'A Encomenda da Mana Lurdes', giver: 'lurdes', category: 'historia', requires: ['primeira_corrida'], reward: 4000, minSeconds: 60,
    summary: 'Vai ao Porto buscar a fruta da Mana Lurdes e traz tudo ao Kinaxixi sem estragar a carga.',
    end: { x: 210, z: 309 },
    steps: [
      { type: 'talk', lines: [['Mana Lurdes', 'Ah, és tu o sobrinho do Zeca? Ele não pára de falar de ti.'], ['Mana Lurdes', 'A minha fruta chegou ao Porto. Leva o camião e traz tudo inteiro — se partir, não vendo!']] },
      { type: 'enter', kind: 'camiao', spawn: { x: 260, z: 306, heading: Math.PI / 2 }, text: 'Entra no camião da Mana Lurdes.' },
      { type: 'goto', x: 690, z: -60, r: 10, inVehicle: true, text: 'Vai ao Porto de Luanda buscar a carga.' },
      { type: 'deliver', x: 225, z: 303, text: 'Leva a fruta ao Kinaxixi. Cuidado: se o camião ficar com menos de 50%, a fruta estraga.', maxDamage: 50 },
      { type: 'talk', lines: [['Mana Lurdes', 'Tudo inteiro! És dos bons.'], ['Mana Lurdes', 'Ouvi dizer que os homens do Mabeco andam pelo Porto… Fala com o Kilú na Ilha, ele sabe coisas.']] },
    ],
  },
  {
    id: 'som_do_kilu', title: 'O Som do Kilú', giver: 'kilu', category: 'historia', requires: ['encomenda_lurdes'], reward: 5000, minSeconds: 90,
    summary: 'A festa de kuduro na Ilha começa já. Vai buscar a aparelhagem do Kilú ao Rangel antes que o povo desista.',
    end: { x: 90, z: -536.5 },
    steps: [
      { type: 'talk', lines: [['Kilú', 'Mano! Há quanto tempo, kamba! Xé, chegaste na hora certa.'], ['Kilú', 'A minha aparelhagem ficou no Rangel e a festa começa daqui a pouco. Vais lá buscar?']] },
      { type: 'enter', kind: 'kupapata', spawn: { x: 110, z: -540.1, heading: -Math.PI / 2 }, text: 'Pega na kupapata do Kilú.' },
      { type: 'goto', x: 525, z: 455, r: 8, inVehicle: true, text: 'Vai ao Rangel buscar a aparelhagem.', timeLimit: 240 },
      { type: 'deliver', x: 90, z: -540, text: 'Volta à Ilha com o som antes que a festa acabe!', timeLimit: 240 },
      { type: 'dance', seconds: 8, text: 'A festa começou! Dança kuduro (8 segundos).' },
      { type: 'talk', lines: [['Kilú', 'Isso é que é kuduro! A banda toda está aqui.'], ['Kilú', 'Escuta: o Mabeco vai fazer uma corrida na Marginal. Quem ganhar fica com respeito na rua. Estás dentro?']] },
    ],
  },
  {
    id: 'corrida_marginal', title: 'Corrida da Marginal', giver: 'kilu', category: 'corrida', requires: ['som_do_kilu'], reward: 8000, minSeconds: 45,
    summary: 'Corrida de rua contra três pilotos do Mabeco: Marginal, Ingombota e Baixa.',
    end: { x: -150, z: -157 },
    steps: [
      { type: 'enter', kind: 'carro', spawn: { x: -560, z: -156, heading: Math.PI / 2 }, text: 'Entra no carro de corrida na linha de partida.' },
      { type: 'race', rivals: 3, text: 'Passa por todos os pontos e chega primeiro!', points: [
        [-400, -156], [-150, -156], [150, -156], [400, -156], [453, -100], [453, 50], [453, 146], [300, 146], [100, 146], [-100, 146], [-147, 50], [-147, -100], [-150, -157],
      ] },
      { type: 'talk', lines: [['Kilú', 'Ganhaste! O Mabeco ficou com cara de quem comeu jindungo!'], ['Kilú', 'Mas cuidado… ele não perdoa. Vai falar com a Dona Esperança, ela viu umas coisas.']] },
    ],
  },
  {
    id: 'homens_mabeco', title: 'Os Homens do Mabeco', giver: 'esperanca', category: 'historia', requires: ['corrida_marginal'], reward: 6000, minSeconds: 60,
    summary: 'Segue o jipe preto dos homens do Mabeco sem seres visto e descobre o que andam a tramar.',
    end: { x: 700, z: -60 },
    steps: [
      { type: 'talk', lines: [['Dona Esperança', 'Filho, senta. Come primeiro, depois falamos.'], ['Dona Esperança', 'Um jipe preto passa aqui todos os dias. Os homens falam do Porto e das licenças do teu tio.'], ['Dona Esperança', 'Segue-os — mas de longe, que essa gente é perigosa.']] },
      { type: 'enter', kind: 'jipe', spawn: { x: -180, z: -540.1, heading: Math.PI / 2 }, text: 'Pega no jipe da Dona Esperança.' },
      { type: 'follow', kind: 'jipe', speed: 11, minDist: 12, maxDist: 90, text: 'Segue o jipe preto. Nem perto demais (12 m), nem longe demais (90 m).', path: [
        [-260, -539], [-594, -539], [-594, -300], [-594, -154], [-300, -154], [0, -154], [300, -154], [594, -154], [700, -100], [700, -60],
      ] },
      { type: 'talk', lines: [['Homem do Mabeco', '…as licenças do Zeca saem amanhã. Depois a linha é nossa.'], ['Tu', '(Tenho de avisar o Tio Zeca. Isto ainda não acabou…)']] },
    ],
  },
  // ---------------------------------------------------------------- repeatable jobs
  {
    id: 'job_candongueiro', title: 'Trabalho: Candongueiro', giver: 'zeca', category: 'trabalho', requires: ['primeira_corrida'], reward: 1800, repeatable: true, minSeconds: 45,
    summary: 'Faz uma volta na linha: três paragens aleatórias e paga ao fim.',
    end: { x: -50, z: 4 },
    steps: [
      { type: 'enter', kind: 'candongueiro', spawn: { x: -40, z: 30, heading: Math.PI / 2 }, text: 'Entra no candongueiro.' },
      { type: 'pickup', stops: [], text: 'Apanha passageiros nas paragens.', timeLimit: 360 },
      { type: 'deliver', x: -50, z: 4, text: 'Volta à Mutamba.', timeLimit: 200, maxDamage: 80 },
    ],
  },
  {
    id: 'job_entregas', title: 'Trabalho: Entregas de mufete', giver: 'esperanca', category: 'trabalho', requires: ['regresso'], reward: 1200, repeatable: true, minSeconds: 30,
    summary: 'Leva o mufete da Dona Esperança a um cliente na cidade, ainda quente.',
    end: { x: -150, z: 0 },
    steps: [
      { type: 'enter', kind: 'kupapata', spawn: { x: -190, z: -540.1, heading: Math.PI / 2 }, text: 'Pega na kupapata das entregas.' },
      { type: 'deliver', x: -150, z: 0, text: 'Entrega o mufete ao cliente antes que arrefeça.', timeLimit: 150 },
    ],
  },
];

export const missionById = (id: string) => MISSIONS.find(m => m.id === id);

/** One-time bonus for discovering each landmark (exploration challenge). */
export const DISCOVERY_REWARD = 500;
