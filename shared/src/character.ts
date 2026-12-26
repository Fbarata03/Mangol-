/** Character appearance — small integers so it is cheap to store and send over the network. */
export interface CharacterLook {
  body: 0 | 1;          // 0 = masculino, 1 = feminino
  skin: number;
  hair: number;
  hairColor: number;
  top: number;
  topColor: number;
  pattern: number;      // wax-print pattern index (used by "pano" clothes)
  bottom: number;
  bottomColor: number;
  hat: number;
}

export const SKIN_TONES = [0x3b2219, 0x4a2c20, 0x5c3a28, 0x6e4530, 0x87573a, 0xa0704f];
export const HAIR_STYLES = ['Curto', 'Careca', 'Tranças', 'Afro', 'Carrapitos', 'Lenço (turbante)', 'Puff'];
export const HAIR_COLORS = [0x111111, 0x2a1a10, 0x4a2a14, 0x8a5a2a, 0xc9a14a];
export const TOP_STYLES = ['T-shirt', 'Camisa', 'Camisa de pano', 'Camisola da Seleção', 'Vestido de pano'];
export const BOTTOM_STYLES = ['Calças', 'Calções', 'Saia de pano'];
export const HATS = ['Nenhum', 'Boné', 'Chapéu de palha'];
export const CLOTH_COLORS = [0xf4f4f4, 0x1c1c1c, 0xcc092f, 0xffcb00, 0x1f5fa8, 0x2e8b57, 0xe67e22, 0x8e44ad, 0x6d4c41, 0x95a5a6, 0x00a6a6, 0xed217c];

export const DEFAULT_LOOK: CharacterLook = { body: 0, skin: 2, hair: 0, hairColor: 0, top: 3, topColor: 2, pattern: 0, bottom: 0, bottomColor: 1, hat: 0 };

const LIMITS: Record<keyof CharacterLook, number> = {
  body: 2, skin: SKIN_TONES.length, hair: HAIR_STYLES.length, hairColor: HAIR_COLORS.length,
  top: TOP_STYLES.length, topColor: CLOTH_COLORS.length, pattern: 4, bottom: BOTTOM_STYLES.length,
  bottomColor: CLOTH_COLORS.length, hat: HATS.length,
};

/** Validate untrusted input (e.g. from the network) into a safe look. */
export function sanitizeLook(input: unknown): CharacterLook {
  const src = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const out = { ...DEFAULT_LOOK } as Record<string, number>;
  for (const k of Object.keys(LIMITS) as (keyof CharacterLook)[]) {
    const v = Number(src[k]);
    if (Number.isInteger(v) && v >= 0 && v < LIMITS[k]) out[k] = v;
  }
  return out as unknown as CharacterLook;
}

export function randomLook(rand: () => number = Math.random): CharacterLook {
  const pick = (n: number) => Math.floor(rand() * n);
  return {
    body: pick(2) as 0 | 1, skin: pick(SKIN_TONES.length), hair: pick(HAIR_STYLES.length), hairColor: pick(2),
    top: pick(TOP_STYLES.length), topColor: pick(CLOTH_COLORS.length), pattern: pick(4),
    bottom: pick(BOTTOM_STYLES.length), bottomColor: pick(CLOTH_COLORS.length), hat: rand() < 0.75 ? 0 : 1 + pick(2),
  };
}
