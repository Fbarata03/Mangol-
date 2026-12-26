export type VehicleKind = 'carro' | 'candongueiro' | 'taxi' | 'kupapata' | 'autocarro' | 'camiao' | 'ambulancia' | 'policia' | 'jipe';

export interface VehicleSpec {
  kind: VehicleKind;
  name: string;
  length: number; width: number; height: number; wheelBase: number;
  maxSpeed: number;   // m/s
  reverseSpeed: number;
  accel: number;      // m/s²
  brake: number;      // m/s²
  steer: number;      // max wheel angle (rad)
  grip: number;       // 0..1 — how fast lateral slide is killed
  mass: number;       // kg, used for collision damage
  seats: number;
  colors: number[];
  twoWheeler?: boolean;
  siren?: boolean;
}

/** Original vehicle designs (no real brands). Handling differs per type. */
export const VEHICLES: Record<VehicleKind, VehicleSpec> = {
  carro:        { kind: 'carro', name: 'Carro', length: 4.4, width: 1.8, height: 1.45, wheelBase: 2.6, maxSpeed: 44, reverseSpeed: 9, accel: 9, brake: 22, steer: 0.6, grip: 0.86, mass: 1200, seats: 4, colors: [0xc0392b, 0xecf0f1, 0x2c3e50, 0x7f8c8d, 0x27ae60, 0xf1c40f, 0x1f5fa8] },
  candongueiro: { kind: 'candongueiro', name: 'Candongueiro', length: 5.0, width: 1.9, height: 2.1, wheelBase: 2.9, maxSpeed: 34, reverseSpeed: 7, accel: 6.2, brake: 16, steer: 0.55, grip: 0.8, mass: 1900, seats: 15, colors: [0x1f6fc5] },
  taxi:         { kind: 'taxi', name: 'Táxi', length: 4.5, width: 1.8, height: 1.5, wheelBase: 2.65, maxSpeed: 40, reverseSpeed: 9, accel: 8, brake: 20, steer: 0.6, grip: 0.85, mass: 1250, seats: 4, colors: [0xf4d03f] },
  kupapata:     { kind: 'kupapata', name: 'Kupapata (moto)', length: 2.0, width: 0.75, height: 1.2, wheelBase: 1.35, maxSpeed: 40, reverseSpeed: 3, accel: 11, brake: 18, steer: 0.7, grip: 0.92, mass: 180, seats: 2, colors: [0xd35400, 0x2c3e50, 0xc0392b], twoWheeler: true },
  autocarro:    { kind: 'autocarro', name: 'Autocarro', length: 11, width: 2.5, height: 3.1, wheelBase: 6.2, maxSpeed: 24, reverseSpeed: 5, accel: 3.4, brake: 11, steer: 0.5, grip: 0.75, mass: 11000, seats: 40, colors: [0xe8e8e8] },
  camiao:       { kind: 'camiao', name: 'Camião', length: 8, width: 2.4, height: 3.2, wheelBase: 4.8, maxSpeed: 26, reverseSpeed: 5, accel: 3.6, brake: 10, steer: 0.5, grip: 0.75, mass: 9000, seats: 2, colors: [0x2e86c1, 0xa93226, 0x1e8449] },
  ambulancia:   { kind: 'ambulancia', name: 'Ambulância', length: 5.4, width: 2.0, height: 2.4, wheelBase: 3.2, maxSpeed: 40, reverseSpeed: 8, accel: 7, brake: 18, steer: 0.55, grip: 0.82, mass: 2600, seats: 4, colors: [0xf8f8f8], siren: true },
  policia:      { kind: 'policia', name: 'Polícia', length: 4.6, width: 1.85, height: 1.5, wheelBase: 2.7, maxSpeed: 48, reverseSpeed: 10, accel: 10, brake: 24, steer: 0.62, grip: 0.9, mass: 1400, seats: 4, colors: [0x14306b], siren: true },
  jipe:         { kind: 'jipe', name: 'Jipe', length: 4.7, width: 1.95, height: 1.9, wheelBase: 2.8, maxSpeed: 40, reverseSpeed: 9, accel: 8, brake: 20, steer: 0.58, grip: 0.84, mass: 2100, seats: 5, colors: [0x6e7f3e, 0x1c1c1c, 0xecf0f1, 0x7f5539] },
};
export const VEHICLE_KINDS = Object.keys(VEHICLES) as VehicleKind[];

/** Player movement limits (m/s) used by both client controller and server validation. */
export const MOVE = { walk: 2.2, run: 6.5, swim: 1.8, jump: 5.2, gravity: 18 };
