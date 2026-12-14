import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { Game, type SaveData } from '../src/core/Game';
import { Rng } from '../src/math/random';
import { LIFECYCLE } from '../src/sim/Lifecycle';
import { DAYS_PER_MONTH } from '../src/sim/Economy';

// os ícones desenham em <canvas>, que não existe no Node
vi.mock('../src/render/Icons', () => ({ iconMaterial: () => new THREE.SpriteMaterial() }));

const free = (x: number, z: number) => ({ kind: 'free' as const, p: { x, z } });

/** Uma rua com zonas R/C/I dos dois lados e, opcionalmente, energia e água. */
function city(seed: number, services = true): Game {
  const g = new Game(new THREE.Scene(), seed);
  expect(g.buildRoad(g.graph.plan(free(-200, 0), null, free(200, 0), 'street'))).toBe(true);
  if (services) {
    for (const [key, x] of [
      ['wind', -180],
      ['wind', -160],
      ['waterTower', -140],
      ['waterTower', -120],
    ] as const) {
      expect(g.placeService(key, x, 9, Math.PI)).toBe(true);
    }
  }
  const cells = [...g.zones.cells.values()];
  g.paintZone(
    cells.filter((c) => c.x < 0),
    'R',
  );
  g.paintZone(
    cells.filter((c) => c.x >= 0 && c.x < 100),
    'C',
  );
  g.paintZone(
    cells.filter((c) => c.x >= 100),
    'I',
  );
  return g;
}

function run(g: Game, days: number): Game {
  for (let i = 0; i < days; i++) g.simDay();
  return g;
}

const zoned = (g: Game) => [...g.buildings.values()].filter((b) => b.kind === 'zone');

/** Save passando por JSON, como no navegador. */
const roundTrip = (g: Game): SaveData => JSON.parse(JSON.stringify(g.serialize()));

describe('rng', () => {
  it('continua a sequência a partir do estado', () => {
    const a = new Rng(7);
    a.next();
    const b = new Rng(a.state);
    expect(b.next()).toBe(a.next());
  });
});

describe('game', () => {
  it('é determinístico com a mesma semente', () => {
    expect(run(city(1), 90).serialize()).toEqual(run(city(1), 90).serialize());
    expect(run(city(2), 90).serialize()).not.toEqual(run(city(1), 90).serialize());
  });

  it('faz a cidade crescer quando há energia e água', () => {
    const g = run(city(1), 60);
    expect(zoned(g).length).toBeGreaterThan(10);
    expect(g.stats.residents).toBeGreaterThan(0);
  });

  it('não cria prédios sem energia e água, e avisa uma vez por mês', () => {
    const g = city(1, false);
    const toasts: string[] = [];
    g.events.on('toast', (t) => toasts.push(t.key));
    run(g, 60);
    expect(zoned(g)).toHaveLength(0);
    expect(toasts).toEqual(['needUtilities', 'needUtilities']);
  });

  it('não deixa o consumo passar da produção ao crescer e subir de nível', () => {
    const g = city(1);
    for (let day = 0; day < 1000; day++) {
      g.simDay();
      g.simDay();
      expect(g.stats.powerUse).toBeLessThanOrEqual(g.stats.powerProd + 1e-6);
      expect(g.stats.waterUse).toBeLessThanOrEqual(g.stats.waterProd + 1e-6);
    }
    expect(zoned(g).length).toBeGreaterThan(10);
    expect(zoned(g).filter((b) => b.abandoned)).toHaveLength(0);
  });

  it('abandona e depois demole prédios que perdem o serviço', () => {
    const g = run(city(1), 30);
    const first = zoned(g)[0];
    for (const b of [...g.buildings.values()]) if (b.kind === 'service') g.bulldozeBuilding(b.id);
    run(g, LIFECYCLE.abandonAfterDays + 1);
    expect(first.abandoned).toBe(true);
    expect(first.occupants).toBe(0);
    run(g, LIFECYCLE.expireAfterDays + 1);
    expect(g.buildings.has(first.id)).toBe(false);
  });

  it('aplica o saldo no fim do mês', () => {
    const g = run(city(1), DAYS_PER_MONTH - 1);
    const money = g.money;
    expect(g.lastMonth).toBeNull();
    g.simDay();
    expect(g.lastMonth).not.toBeNull();
    expect(g.money).toBeCloseTo(money + g.lastMonth!.balance);
  });

  it('continua igual depois de salvar e carregar', () => {
    const original = run(city(3), 75);
    const loaded = new Game(new THREE.Scene(), 999);
    loaded.load(roundTrip(original));
    expect(roundTrip(loaded)).toEqual(roundTrip(original));
    expect(roundTrip(run(loaded, 60))).toEqual(roundTrip(run(original, 60)));
  });

  it('preserva o tempo de abandono no save', () => {
    const g = run(city(1), 30);
    for (const b of [...g.buildings.values()]) if (b.kind === 'service') g.bulldozeBuilding(b.id);
    run(g, LIFECYCLE.abandonAfterDays + 20);
    const loaded = new Game(new THREE.Scene(), 999);
    loaded.load(roundTrip(g));
    expect(zoned(loaded).map((b) => b.abandonedDays)).toEqual(zoned(g).map((b) => b.abandonedDays));
    expect(zoned(loaded).some((b) => b.abandonedDays > 0)).toBe(true);
  });

  it('carrega saves sem rng nem abandonedDays', () => {
    const old = roundTrip(run(city(1), 30));
    delete old.rng;
    for (const b of old.buildings) delete b.abandonedDays;
    const g = new Game(new THREE.Scene(), 999);
    g.load(old);
    expect(g.buildings.size).toBe(old.buildings.length);
    expect(zoned(g).every((b) => b.abandonedDays === 0)).toBe(true);
    run(g, 30);
  });
});
