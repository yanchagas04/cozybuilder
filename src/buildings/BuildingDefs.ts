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
export const LEVEL_POP = [0, 500, 2000];

export type Resource = 'power' | 'water';

export type ServiceKey =
  | 'wind'
  | 'solar'
  | 'coal'
  | 'gas'
  | 'nuclear'
  | 'substation'
  | 'waterTower'
  | 'well'
  | 'pump'
  | 'treatment'
  | 'booster';

export interface ServiceDef {
  /** em qual rede a construção atua */
  resource: Resource;
  /** largura (x local) e profundidade (z local, +z = frente para a rua) */
  w: number;
  d: number;
  cost: number;
  upkeep: number;
  power: number;
  water: number;
  /** extensor: não produz, mas zera a distância (alcance e perda) a partir dele */
  extender?: boolean;
  /** mapa do terreno que multiplica a produção */
  terrain?: 'wind' | 'aquifer';
  /** força (0..1) e raio da poluição */
  pollution?: { strength: number; radius: number };
  /** distância mínima de lotes residenciais */
  awayFromHomes?: number;
}

export const SERVICE_DEFS: Record<ServiceKey, ServiceDef> = {
  wind: { resource: 'power', w: 8, d: 8, cost: 2000, upkeep: 40, power: 10, water: 0, terrain: 'wind' },
  solar: { resource: 'power', w: 30, d: 22, cost: 9000, upkeep: 90, power: 20, water: 0 },
  coal: { resource: 'power', w: 28, d: 22, cost: 22000, upkeep: 700, power: 100, water: 0, pollution: { strength: 1, radius: 150 } },
  gas: { resource: 'power', w: 24, d: 18, cost: 45000, upkeep: 1200, power: 180, water: 0, pollution: { strength: 0.6, radius: 90 } },
  nuclear: { resource: 'power', w: 44, d: 34, cost: 250000, upkeep: 5000, power: 1000, water: 0, awayFromHomes: 120 },
  substation: { resource: 'power', w: 8, d: 8, cost: 3000, upkeep: 60, power: 0, water: 0, extender: true },
  waterTower: { resource: 'water', w: 8, d: 8, cost: 1500, upkeep: 30, power: 0, water: 10 },
  well: { resource: 'water', w: 8, d: 8, cost: 4000, upkeep: 60, power: 0, water: 25, terrain: 'aquifer' },
  pump: { resource: 'water', w: 18, d: 14, cost: 20000, upkeep: 500, power: 0, water: 90, terrain: 'aquifer' },
  treatment: { resource: 'water', w: 30, d: 22, cost: 60000, upkeep: 1400, power: 0, water: 300, pollution: { strength: 0.3, radius: 60 } },
  booster: { resource: 'water', w: 8, d: 8, cost: 2500, upkeep: 50, power: 0, water: 0, extender: true },
};

export const SERVICE_KEYS = Object.keys(SERVICE_DEFS) as ServiceKey[];

export const NETWORK = {
  power: {
    /** dois postes se ligam até esta distância */
    link: 40,
    /** distância máxima entre postes colocados arrastando */
    spacing: 35,
    /** um lote é atendido por um poste até esta distância */
    reach: 44,
    /** uma fonte ou extensor se liga a postes até esta distância da sua área */
    sourceReach: 40,
    /** alcance pela rede a partir da fonte ou extensor */
    range: 600,
  },
  water: {
    reach: 36,
    sourceReach: 16,
    range: 500,
  },
  /** produção a mais consumida a cada 100 m de rede */
  lossPer100m: 0.05,
  poleCost: 30,
  poleUpkeep: 0.5,
  pipeCostPerM: 3,
  pipeUpkeepPerM: 0.03,
};
