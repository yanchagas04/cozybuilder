/**
 * Simulador de balanceamento: um "jogador" automático constrói uma cidade sem renderização.
 * Quem importar este módulo precisa fazer mock de `src/render/Icons` (usa <canvas>).
 */
import * as THREE from 'three';
import { SERVICE_DEFS, SERVICE_KEYS, type ServiceKey } from '../../src/buildings/BuildingDefs';
import { Game } from '../../src/core/Game';
import { DAYS_PER_MONTH, START_MONEY } from '../../src/sim/Economy';

export interface Scenario {
  name: string;
  /** posições z das ruas horizontais, ligadas nas duas pontas */
  rows: number[];
  /** as ruas vão de -half a +half em x */
  half: number;
  startMoney: number;
  months: number;
}

export const SCENARIOS: Scenario[] = [
  { name: 'pequena', rows: [-60, 60], half: 200, startMoney: START_MONEY, months: 120 },
  { name: 'média', rows: [-150, -50, 50, 150], half: 250, startMoney: START_MONEY, months: 180 },
  { name: 'grande', rows: [-250, -150, -50, 50, 150, 250], half: 400, startMoney: START_MONEY, months: 180 },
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
}

/** O jogador amplia um recurso quando o consumo passa desta fração da produção. */
const EXPAND_AT = 0.8;
/** dinheiro que o jogador tenta manter guardado */
const RESERVE = 5000;

const free = (x: number, z: number) => ({ kind: 'free' as const, p: { x, z } });

function layout(g: Game, s: Scenario): void {
  for (const z of s.rows) g.buildRoad(g.graph.plan(free(-s.half, z), null, free(s.half, z), 'street'));
  const x = s.half - 10;
  const [first, last] = [s.rows[0], s.rows[s.rows.length - 1]];
  for (const side of [-x, x])
    g.buildRoad(g.graph.plan(g.graph.snap({ x: side, z: first }), null, g.graph.snap({ x: side, z: last }), 'street'));
  [...g.zones.cells.values()].forEach((c, i) => g.paintZone([c], c.x < 0 ? 'R' : i % 2 ? 'C' : 'I'));
}

/** Coloca o serviço no primeiro lugar livre à beira de uma rua. */
function place(g: Game, key: ServiceKey, s: Scenario): boolean {
  const off = SERVICE_DEFS[key].d / 2 + 5.5;
  for (const row of s.rows)
    for (let x = -s.half + 16; x <= s.half - 16; x += 4)
      for (const [z, rot] of [
        [row - off, 0],
        [row + off, Math.PI],
      ])
        if (!g.validateService(key, x, z, rot)) return g.placeService(key, x, z, rot);
  return false;
}

/** Amplia um recurso: a maior fonte que cabe no dinheiro, ou a mais barata se ainda não houver nenhuma. */
function expand(g: Game, s: Scenario, resource: 'power' | 'water'): void {
  const prod = [...g.buildings.values()].reduce((sum, b) => sum + (b.kind === 'service' ? SERVICE_DEFS[b.service!][resource] : 0), 0);
  const use = resource === 'power' ? g.stats.powerUse : g.stats.waterUse;
  if (prod && use < prod * EXPAND_AT) return;
  const sources = SERVICE_KEYS.filter((k) => SERVICE_DEFS[k][resource] > 0);
  const affordable = sources
    .filter((k) => SERVICE_DEFS[k].cost <= g.money - (prod ? RESERVE : 0))
    .sort((a, b) => SERVICE_DEFS[b][resource] - SERVICE_DEFS[a][resource]);
  if (affordable.length) place(g, prod ? affordable[0] : affordable[affordable.length - 1], s);
}

export function runScenario(s: Scenario, seed = 1): MonthSample[] {
  const g = new Game(new THREE.Scene(), seed);
  g.money = s.startMoney;
  layout(g, s);
  const samples: MonthSample[] = [];
  for (let month = 1; month <= s.months; month++) {
    expand(g, s, 'power');
    expand(g, s, 'water');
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
      powerUse: Math.round(g.stats.powerUse),
      powerProd: g.stats.powerProd,
      waterUse: Math.round(g.stats.waterUse),
      waterProd: g.stats.waterProd,
    });
  }
  return samples;
}

/** Primeiro mês em que a população chega a `population`, ou `null`. */
export const monthReached = (samples: MonthSample[], population: number): number | null =>
  samples.find((m) => m.population >= population)?.month ?? null;
