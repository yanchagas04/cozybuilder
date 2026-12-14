import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { SERVICE_KEYS } from '../src/buildings/BuildingDefs';
import { Game, type SaveData } from '../src/core/Game';
import { DIFFICULTIES } from '../src/sim/Difficulty';
import { monthlyBudget } from '../src/sim/Economy';
import { MILESTONES, milestoneFor, unlockMilestone } from '../src/sim/Milestones';

vi.mock('../src/render/Icons', () => ({ iconMaterial: () => new THREE.SpriteMaterial() }));

const free = (x: number, z: number) => ({ kind: 'free' as const, p: { x, z } });
const game = () => new Game(new THREE.Scene(), 1);
const roundTrip = (g: Game): SaveData => JSON.parse(JSON.stringify(g.serialize()));

/** Cidade com uma rua e `residents` moradores fingidos, para atingir um marco em um dia. */
function withResidents(residents: number): Game {
  const g = game();
  g.buildRoad(g.graph.plan(free(-100, 0), null, free(100, 0), 'street'));
  const cell = [...g.zones.cells.values()][0];
  g.paintZone([cell], 'R');
  const s = roundTrip(g);
  s.buildings.push({
    id: 1,
    kind: 'zone',
    zone: 'R',
    level: 1,
    variant: 0,
    x: cell.x,
    z: cell.z,
    rot: cell.rot,
    occupants: residents,
    abandoned: false,
    noServiceDays: 0,
    age: 0,
  });
  s.cells = s.cells.map((c) => ({ ...c, buildingId: 1 }));
  s.nextBuildingId = 2;
  s.milestone = 0;
  g.load(s);
  return g;
}

describe('marcos', () => {
  it('cada construção é liberada por exatamente um marco', () => {
    for (const k of SERVICE_KEYS) expect(MILESTONES.filter((m) => m.unlocks.includes(k))).toHaveLength(1);
    expect(milestoneFor(499)).toBe(0);
    expect(milestoneFor(2000)).toBe(2);
  });

  it('começa só com o básico e recusa o que está bloqueado', () => {
    const g = game();
    expect(g.isUnlocked('wind')).toBe(true);
    expect(g.isUnlocked('coal')).toBe(false);
    expect(g.validateService('coal', 0, 0, 0)).toBe('locked');
  });

  it('atingir um marco paga o bônus, libera e não se perde', () => {
    const g = withResidents(600);
    const money = g.money;
    const reached: number[] = [];
    g.events.on('milestone', (i) => reached.push(i));
    g.simDay();
    expect(reached).toEqual([1]);
    expect(g.money).toBe(money + MILESTONES[1].bonus);
    expect(g.isUnlocked('solar')).toBe(true);
    expect(g.loanAmount).toBe(MILESTONES[1].loan);
    // a população cai, o marco fica
    for (const b of g.buildings.values()) b.occupants = 0;
    g.simDay();
    expect(g.milestone).toBe(1);
    const loaded = game();
    loaded.load(roundTrip(g));
    expect(loaded.milestone).toBe(1);
  });

  it('save sem marco deduz pela população, sem pagar bônus', () => {
    const s = roundTrip(withResidents(2500));
    delete s.milestone;
    const g = game();
    g.load(s);
    expect(g.milestone).toBe(2);
    expect(g.money).toBe(s.money);
    expect(g.milestone).toBeGreaterThanOrEqual(unlockMilestone('coal'));
  });
});

describe('dificuldade', () => {
  it('muda o dinheiro inicial, os preços e a arrecadação', () => {
    const g = game();
    g.reset('hard');
    expect(g.money).toBe(DIFFICULTIES.hard.startMoney);
    expect(g.price(1000)).toBe(1250);
    const base = { residents: 100, workersC: 0, workersI: 0, roadUpkeep: 100, serviceUpkeep: 0, networkUpkeep: 0, loan: null };
    const taxes = { R: 10, C: 10, I: 10 };
    const b = monthlyBudget({ ...base, taxes, incomeFactor: 0.8, costFactor: 1.25 });
    expect(b.income).toBeCloseTo(monthlyBudget({ ...base, taxes }).income * 0.8);
    expect(b.expenses).toBe(125);
  });

  it('sandbox não gasta dinheiro e libera tudo', () => {
    const g = game();
    g.reset('sandbox');
    g.money = 0;
    expect(g.buildRoad(g.graph.plan(free(-100, 0), null, free(100, 0), 'street'))).toBe(true);
    expect(g.money).toBe(0);
    expect(SERVICE_KEYS.every((k) => g.isUnlocked(k))).toBe(true);
    for (let d = 0; d < 60; d++) g.simDay();
    expect(g.money).toBe(0);
  });

  it('o modo vai no save; saves antigos são Normais', () => {
    const g = game();
    g.reset('easy');
    const s = roundTrip(g);
    const loaded = game();
    loaded.load(s);
    expect(loaded.difficulty).toBe('easy');
    delete s.difficulty;
    loaded.load(s);
    expect(loaded.difficulty).toBe('normal');
  });
});
