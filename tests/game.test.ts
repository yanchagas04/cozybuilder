import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { Game, type SaveData } from '../src/core/Game';
import { Rng } from '../src/math/random';
import { pipesAlong, polesAlong } from '../src/sim/AutoNetwork';
import { LIFECYCLE } from '../src/sim/Lifecycle';
import { maxResidentialLevel } from '../src/sim/Pollution';
import { MIN_AQUIFER } from '../src/sim/TerrainMaps';
import { DAYS_PER_MONTH } from '../src/sim/Economy';

// os ícones desenham em <canvas>, que não existe no Node
vi.mock('../src/render/Icons', () => ({ iconMaterial: () => new THREE.SpriteMaterial() }));

const free = (x: number, z: number) => ({ kind: 'free' as const, p: { x, z } });

/** Postes e canos ao longo de todas as ruas. */
function wire(g: Game): void {
  g.money += 1e6;
  for (const seg of g.graph.segs.values()) {
    for (const p of polesAlong(g.graph, seg)) g.buildPole(p);
    for (const [a, b] of pipesAlong(g.graph, seg)) g.buildPipe(a, b);
  }
  g.money -= 1e6;
}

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
    wire(g);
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

  it('postes e canos é que levam energia e água, não a rua', () => {
    const g = city(1);
    for (const id of [...g.networks.poles.keys()]) g.removePole(id);
    run(g, 60);
    expect(zoned(g)).toHaveLength(0);
  });

  it('prédio abandonado volta quando o serviço retorna', () => {
    const g = run(city(1), 30);
    const first = zoned(g)[0];
    const pipes = g.serialize().networks!;
    for (const id of [...g.networks.pipes.keys()]) g.removePipe(id);
    run(g, LIFECYCLE.abandonAfterDays + 1);
    expect(first.abandoned).toBe(true);
    g.networks.load(pipes);
    run(g, 10);
    expect(first.abandoned).toBe(false);
  });

  it('migra um save v1 criando postes e canos ao longo das ruas', () => {
    const v1 = roundTrip(run(city(1), 90));
    v1.v = 1;
    delete v1.networks;
    delete v1.mapSeed;
    const g = new Game(new THREE.Scene(), 999);
    const money = v1.money;
    g.load(v1);
    expect(g.money).toBe(money);
    expect(g.networks.poles.size).toBeGreaterThan(0);
    expect(g.networks.pipes.size).toBeGreaterThan(0);
    run(g, 2);
    const list = zoned(g).filter((b) => !b.abandoned);
    expect(list.length).toBeGreaterThan(10);
    // a perda na rede pode deixar alguns sem serviço numa cidade que já usava toda a produção
    expect(list.filter((b) => b.powered && b.watered).length / list.length).toBeGreaterThan(0.85);
    // fontes antigas não são penalizadas pelos mapas do terreno
    const towers = [...g.buildings.values()].filter((b) => b.service === 'waterTower' || b.service === 'wind');
    expect(towers.every((b) => b.service !== 'wind' || b.fullOutput)).toBe(true);
    expect(g.stats.powerProd).toBe(20);
  });

  it('a eólica produz conforme o vento e o poço exige lençol freático', () => {
    const g = city(1);
    const { power, factor } = g.productionOf('wind', 100, 100);
    expect(power).toBeCloseTo(10 * factor);
    expect(factor).toBeGreaterThanOrEqual(0.5);
    expect(factor).toBeLessThanOrEqual(1);
    g.money = 1e6;
    let checked = 0;
    for (let x = -100; x <= 100; x += 4) {
      const err = g.validateService('well', x, -9, 0);
      expect(err === 'noAquifer').toBe(g.maps.aquifer(x, -9) < MIN_AQUIFER);
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('usina a carvão polui e segura o nível das casas vizinhas', () => {
    const g = city(1);
    g.money = 1e6;
    g.milestone = 2;
    g.graph.commit(g.graph.plan(free(-200, 200), null, free(200, 200), 'street'));
    expect(g.placeService('coal', 0, 183, 0)).toBe(true);
    expect(g.pollution.at(0, 183)).toBeGreaterThan(0.8);
    expect(maxResidentialLevel(g.pollution.at(0, 183))).toBe(1);
    expect(g.pollution.at(0, -300)).toBe(0);
  });
});
