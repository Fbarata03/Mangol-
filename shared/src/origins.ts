/** Where your character was born — sets the starting district, money and story flavour. */
export interface Origin {
  id: string;
  name: string;
  district: string;
  description: string;
  money: number;
  spawn: { x: number; z: number; yaw: number };
}

export const ORIGINS: Origin[] = [
  {
    id: 'musseque', name: 'Musseque', district: 'Rangel',
    description: 'Cresceste entre ruas de areia e casas de chapa. Pouco kumbu, muita garra e todo o bairro te conhece.',
    money: 1500, spawn: { x: 525, z: 459, yaw: Math.PI },
  },
  {
    id: 'baixa', name: 'Baixa', district: 'Baixa / Mutamba',
    description: 'Filho da cidade: candongueiros, lojas e a confusão da Mutamba. Nem rico, nem pobre — desenrascado.',
    money: 5000, spawn: { x: -60, z: 22, yaw: Math.PI },
  },
  {
    id: 'marginal', name: 'Marginal', district: 'Marginal',
    description: 'Apartamento com vista para a baía. Começas com mais kumbu, mas a família espera muito de ti.',
    money: 15000, spawn: { x: -60, z: -172, yaw: 0 },
  },
];

export const originById = (id: string) => ORIGINS.find(o => o.id === id) ?? ORIGINS[1];
