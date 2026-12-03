export type ZoneKind = 'R' | 'C' | 'I';

export interface ZoneLevelDef {
  /** moradores (R) ou empregos (C/I) */
  capacity: number;
  power: number;
  water: number;
}

export const ZONE_DEFS: Record<ZoneKind, ZoneLevelDef[]> = {
  R: [
    { capacity: 5, power: 0.3, water: 0.3 },
    { capacity: 16, power: 0.9, water: 0.9 },
    { capacity: 45, power: 2.2, water: 2.2 },
  ],
  C: [
    { capacity: 6, power: 0.6, water: 0.4 },
    { capacity: 16, power: 1.5, water: 1.0 },
    { capacity: 40, power: 3.0, water: 2.0 },
  ],
  I: [
    { capacity: 10, power: 1.2, water: 1.0 },
    { capacity: 24, power: 2.6, water: 2.0 },
    { capacity: 50, power: 4.5, water: 3.5 },
  ],
};

/** População mínima da cidade para um prédio subir ao nível 2 / 3. */
export const LEVEL_POP = [0, 350, 1400];

export type ServiceKey = 'wind' | 'coal' | 'waterTower' | 'pump';

export interface ServiceDef {
  /** largura (x local) e profundidade (z local, +z = frente para a rua) */
  w: number;
  d: number;
  cost: number;
  upkeep: number;
  power: number;
  water: number;
}

export const SERVICE_DEFS: Record<ServiceKey, ServiceDef> = {
  wind: { w: 8, d: 8, cost: 700, upkeep: 40, power: 8, water: 0 },
  coal: { w: 28, d: 22, cost: 9000, upkeep: 550, power: 90, water: 0 },
  waterTower: { w: 8, d: 8, cost: 900, upkeep: 45, power: 0, water: 10 },
  pump: { w: 18, d: 14, cost: 7000, upkeep: 380, power: 0, water: 80 },
};

export const SERVICE_KEYS = Object.keys(SERVICE_DEFS) as ServiceKey[];
