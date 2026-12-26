import type { CityMap, Road, DistrictZone } from './types.ts';
import type { Rect } from '../math.ts';
import { PLACE_LOTS } from '../economy.ts';

/**
 * LUANDA — zona central (primeira área jogável).
 *
 * Layout inspired by the real geography of central Luanda: the Baía de Luanda opening to the
 * north-east, the Marginal (Av. 4 de Fevereiro) along the bay, the Ilha de Luanda peninsula
 * joined to the mainland at the south-west (Chicala), the Fortaleza de São Miguel above the
 * bay, the Baixa behind the Marginal and Kinaxixi / Largo da Independência further inland.
 * Positions are hand-approximated (not copied from any proprietary map) and compressed to a
 * playable scale. A future OSM import (tools/osm-import.mjs) will replace this street grid.
 *
 * Units: metres. x = east, z = south (north is -z).
 */

const NS_X = [-600, -450, -300, -150, 0, 150, 300, 450, 600, 750];
const EW_Z = [0, 150, 300, 450, 600];
const NS_NAMES = ['Rua da Chicala', 'Rua Major Kanhangulo', 'Rua Direita de Luanda', 'Av. Rainha Ginga',
  'Rua da Missão', 'Av. Lenine', 'Rua do Kinaxixi', 'Av. Ho Chi Minh', 'Rua do Rangel', 'Av. do Porto'];
const EW_NAMES = ['Rua da Mutamba', 'Av. Comandante Valódia', 'Rua do Mercado', 'Av. Deolinda Rodrigues', 'Rua da Maianga'];

const roads: Road[] = [
  { id: 'marginal', name: 'Av. 4 de Fevereiro (Marginal)', ax: -650, az: -160, bx: 800, bz: -160, width: 18, kind: 'avenue' },
  { id: 'ilha', name: 'Av. Murtala Mohammed (Ilha)', ax: -600, az: -545, bx: 680, bz: -545, width: 12, kind: 'avenue' },
  { id: 'chicala', name: 'Estrada da Chicala', ax: -600, az: -545, bx: -600, bz: -160, width: 12, kind: 'avenue' },
];
NS_X.forEach((x, i) => roads.push({ id: `ns${i}`, name: NS_NAMES[i], ax: x, az: -160, bx: x, bz: 600, width: i % 3 === 0 ? 14 : 11, kind: i % 3 === 0 ? 'avenue' : 'street' }));
EW_Z.forEach((z, i) => roads.push({ id: `ew${i}`, name: EW_NAMES[i], ax: -600, az: z, bx: 750, bz: z, width: i % 2 === 1 ? 14 : 11, kind: i % 2 === 1 ? 'avenue' : 'street' }));

const R = (x0: number, z0: number, x1: number, z1: number): Rect => ({ x0, z0, x1, z1 });

const districts: DistrictZone[] = [
  { name: 'Ilha de Luanda', rect: R(-650, -600, 700, -495), style: 'ilha' },
  { name: 'Chicala', rect: R(-650, -495, -540, -180), style: 'bairro' },
  { name: 'Porto de Luanda', rect: R(600, -180, 800, 0), style: 'port' },
  { name: 'Marginal', rect: R(-650, -180, 600, 0), style: 'towers' },
  { name: 'Rangel', rect: R(450, 300, 800, 700), style: 'bairro' },
  { name: 'Kinaxixi', rect: R(150, 300, 450, 700), style: 'mixed' },
  { name: 'Maianga', rect: R(-650, 300, 150, 700), style: 'mixed' },
  { name: 'Ingombota', rect: R(150, 0, 800, 300), style: 'colonial' },
  { name: 'Baixa', rect: R(-650, 0, 150, 300), style: 'colonial' },
];

export const LUANDA: CityMap = {
  id: 'luanda',
  name: 'Luanda',
  geoOrigin: { lat: -8.8147, lon: 13.2302 },
  seed: 1975,
  bounds: R(-700, -650, 850, 700),
  // Non-overlapping land rects: mainland, Chicala isthmus, Ilha peninsula.
  land: [R(-650, -180, 800, 680), R(-650, -500, -540, -180), R(-650, -595, 700, -500)],
  roads,
  districts,
  reserved: [
    R(-150, 0, 0, 150),      // Largo da Mutamba
    R(150, 300, 300, 450),   // Mercado do Kinaxixi
    R(450, 150, 600, 300),   // Largo da Independência
    R(-600, 450, -450, 600), // Memorial
    R(-450, -160, -300, 0),  // Fortaleza de São Miguel
    R(600, -160, 800, 0),    // Porto (custom props)
    ...PLACE_LOTS,           // hospital, car dealer, fuel stations
    R(-560, -595, 700, -552), // Ilha beach (ocean side): sand, canoes, beach football
  ],
  landmarks: [
    { id: 'fortaleza', name: 'Fortaleza de São Miguel', x: -375, z: -80, kind: 'fortress', rect: R(-440, -145, -310, -15), description: 'Fortaleza do séc. XVI sobre a baía.' },
    { id: 'mutamba', name: 'Largo da Mutamba', x: -75, z: 75, kind: 'square', rect: R(-150, 0, 0, 150), description: 'O coração da Baixa, cheio de candongueiros.' },
    { id: 'kinaxixi', name: 'Mercado do Kinaxixi', x: 225, z: 375, kind: 'market', rect: R(150, 300, 300, 450), description: 'Zungueiras, frutas, peixe e conversa.' },
    { id: 'independencia', name: 'Largo da Independência', x: 525, z: 225, kind: 'square', rect: R(450, 150, 600, 300), description: 'Praça com monumento e muito movimento.' },
    { id: 'memorial', name: 'Memorial (Praia do Bispo)', x: -525, z: 525, kind: 'memorial', rect: R(-600, 450, -450, 600), description: 'Grande memorial com torre que se vê de longe.' },
    { id: 'porto', name: 'Porto de Luanda', x: 700, z: -80, kind: 'port', rect: R(600, -160, 800, 0), description: 'Contentores, gruas e camiões.' },
    { id: 'marginal', name: 'Marginal de Luanda', x: 0, z: -174, kind: 'promenade', description: 'Calçadão com palmeiras ao longo da baía.' },
    { id: 'praia_ilha', name: 'Praia da Ilha', x: 100, z: -580, kind: 'beach', description: 'Areia, chapéus de sol e kuduro ao fim da tarde.' },
    { id: 'igreja', name: 'Igreja da Nazaré', x: -225, z: -60, kind: 'church', description: 'Igreja branca perto da Marginal.' },
  ],
  spawn: { x: -60, z: -172, yaw: 0 },
};

export function districtAt(map: CityMap, x: number, z: number): DistrictZone | undefined {
  return map.districts.find(d => x >= d.rect.x0 && x <= d.rect.x1 && z >= d.rect.z0 && z <= d.rect.z1);
}

export function isLand(map: CityMap, x: number, z: number): boolean {
  return map.land.some(r => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1);
}

export function roadAt(map: CityMap, x: number, z: number): Road | undefined {
  return map.roads.find(r => {
    const hw = r.width / 2;
    return x >= Math.min(r.ax, r.bx) - hw && x <= Math.max(r.ax, r.bx) + hw && z >= Math.min(r.az, r.bz) - hw && z <= Math.max(r.az, r.bz) + hw;
  });
}
