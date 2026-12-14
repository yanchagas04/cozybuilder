/**
 * Simulador de balanceamento: um "jogador" automático constrói uma cidade sem renderização, expandindo
 * uma rua por vez quando faltam lotes e há dinheiro, e ampliando energia e água quando ficam no limite.
 * Quem importar este módulo precisa fazer mock de `src/render/Icons` (usa <canvas>).
 */
import * as THREE from 'three';
import { NETWORK, SERVICE_DEFS, SERVICE_KEYS, type ServiceKey } from '../../src/buildings/BuildingDefs';
import { Game } from '../../src/core/Game';
import { ROAD_TYPES } from '../../src/roads/RoadGraph';
import { pipesAlong, polesAlong } from '../../src/sim/AutoNetwork';
import type { Difficulty } from '../../src/sim/Difficulty';
import { DAYS_PER_MONTH } from '../../src/sim/Economy';

export interface Scenario {
  name: string;
  /** posições z das ruas horizontais, na ordem em que são construídas */
  rows: number[];
  /** as ruas vão de -half a +half em x */
  half: number;
  months: number;
}

export const SCENARIOS: Scenario[] = [
  { name: 'pequena', rows: [50, -50], half: 200, months: 180 },
  { name: 'média', rows: [50, -50, 150, -150], half: 250, months: 180 },
  { name: 'grande', rows: [50, -50, 150, -150, 250, -250], half: 350, months: 180 },
];

/** Metas de ritmo do modo Normal (docs/fase-2.md), em meses de jogo. */
export const TARGETS = [
  { population: 500, min: 6, max: 12 },
  { population: 2000, min: 24, max: 36 },
  { population: 5000, min: 48, max: 72 },
  { population: 15000, min: 120, max: 180 },
];

export interface MonthSample {
  month: number;
  population: number;
  money: number;
  income: number;
  balance: number;
  buildings: [number, number, number];
  abandoned: number;
  powerUse: number;
  powerProd: number;
  waterUse: number;
  waterProd: number;
  /** o jogador quis construir algo necessário e não tinha dinheiro */
  broke: boolean;
}

/** O jogador amplia um recurso quando o consumo passa desta fração da produção. */
const EXPAND_AT = 0.8;
/** abre uma rua nova quando restam menos lotes residenciais vazios que isto */
const MIN_EMPTY_LOTS = 20;
/** dinheiro que o jogador tenta manter guardado */
const RESERVE = 3000;

const free = (x: number, z: number) => ({ kind: 'free' as const, p: { x, z } });

/** Estima o custo de uma rua nova, com postes e canos. */
function stageCost(g: Game, s: Scenario): number {
  const meters = s.half * 2 + 300;
  const perMeter = ROAD_TYPES.street.costPerM + NETWORK.pipeCostPerM + NETWORK.poleCost / NETWORK.power.spacing;
  return g.price(meters * perMeter);
}

function buildStage(g: Game, s: Scenario, i: number): void {
  const z = s.rows[i];
  g.buildRoad(g.graph.plan(free(-s.half, z), null, free(s.half, z), 'street'));
  if (i > 0) {
    // liga à rua construída mais próxima, nas pontas e no centro
    const near = s.rows.slice(0, i).reduce((a, b) => (Math.abs(b - z) < Math.abs(a - z) ? b : a));
    for (const x of [-(s.half - 10), 0, s.half - 10])
      g.buildRoad(g.graph.plan(g.graph.snap({ x, z: near }), null, g.graph.snap({ x, z }), 'street'));
  }
  for (const seg of g.graph.segs.values()) {
    for (const p of polesAlong(g.graph, seg)) g.buildPole(p);
    for (const [a, b] of pipesAlong(g.graph, seg)) if (!g.networks.pipeAt({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }, 1)) g.buildPipe(a, b);
  }
  let n = 0;
  for (const c of [...g.zones.cells.values()]) if (c.zone === 'none') g.paintZone([c], c.x < 0 ? 'R' : n++ % 2 ? 'C' : 'I');
}

/** Coloca o serviço no lugar livre à beira de uma rua construída, o mais perto do centro. */
function place(g: Game, key: ServiceKey, s: Scenario, stages: number): boolean {
  const off = SERVICE_DEFS[key].d / 2 + 5.5;
  const spots: [number, number, number][] = [];
  for (const row of s.rows.slice(0, stages))
    for (let x = -s.half + 16; x <= s.half - 16; x += 4) spots.push([x, row - off, 0], [x, row + off, Math.PI]);
  spots.sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]));
  const spot = spots.find(([x, z, rot]) => !g.validateService(key, x, z, rot));
  return !!spot && g.placeService(key, ...spot);
}

/**
 * Amplia um recurso: a maior fonte que cabe no dinheiro, ou a mais barata se ainda não houver nenhuma.
 * Devolve `false` se precisava e não tinha dinheiro.
 */
function expand(g: Game, s: Scenario, stages: number, resource: 'power' | 'water'): boolean {
  const prod = resource === 'power' ? g.stats.powerProd : g.stats.waterProd;
  const use = resource === 'power' ? g.stats.powerUse : g.stats.waterUse;
  if (prod && use < prod * EXPAND_AT) return true;
  const sources = SERVICE_KEYS.filter((k) => SERVICE_DEFS[k][resource] > 0 && g.isUnlocked(k));
  const affordable = sources
    .filter((k) => g.price(SERVICE_DEFS[k].cost) <= g.money - (prod ? RESERVE : 0))
    .sort((a, b) => SERVICE_DEFS[b][resource] - SERVICE_DEFS[a][resource]);
  if (!prod) affordable.reverse();
  return affordable.some((k) => place(g, k, s, stages));
}

export function runScenario(s: Scenario, difficulty: Difficulty = 'normal', seed = 1): MonthSample[] {
  const g = new Game(new THREE.Scene(), seed);
  g.reset(difficulty, seed);
  let stages = 0;
  buildStage(g, s, stages++);
  const samples: MonthSample[] = [];
  for (let month = 1; month <= s.months; month++) {
    let broke = !expand(g, s, stages, 'power');
    broke = !expand(g, s, stages, 'water') || broke;
    const empty = [...g.zones.cells.values()].filter((c) => c.zone === 'R' && c.buildingId === null).length;
    if (stages < s.rows.length && empty < MIN_EMPTY_LOTS) {
      if (g.money >= stageCost(g, s) + RESERVE) buildStage(g, s, stages++);
      else broke = true;
    }
    for (let day = 0; day < DAYS_PER_MONTH; day++) g.simDay();
    const zones = [...g.buildings.values()].filter((b) => b.kind === 'zone');
    samples.push({
      month,
      population: Math.round(g.stats.residents),
      money: Math.round(g.money),
      income: Math.round(g.budget.income),
      balance: Math.round(g.budget.balance),
      buildings: [1, 2, 3].map((l) => zones.filter((b) => b.level === l).length) as [number, number, number],
      abandoned: zones.filter((b) => b.abandoned).length,
      powerUse: g.stats.powerUse,
      powerProd: g.stats.powerProd,
      waterUse: g.stats.waterUse,
      waterProd: g.stats.waterProd,
      broke,
    });
  }
  return samples;
}

/** Primeiro mês em que a população chega a `population`, ou `null`. */
export const monthReached = (samples: MonthSample[], population: number): number | null =>
  samples.find((m) => m.population >= population)?.month ?? null;

/** Maior sequência de meses sem dinheiro para o que era necessário. */
export function longestBroke(samples: MonthSample[]): number {
  let best = 0;
  let run = 0;
  for (const m of samples) {
    run = m.broke ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}
