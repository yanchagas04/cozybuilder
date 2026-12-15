import { describe, expect, it } from 'vitest';
import { NETWORK } from '../src/buildings/BuildingDefs';
import { isLinked, Networks, ResourceGrid, type Station } from '../src/sim/Network';
import { PollutionGrid } from '../src/sim/Pollution';
import { TerrainMaps } from '../src/sim/TerrainMaps';

const station = (id: number, x: number, extra: Partial<Station> = {}): Station => ({
  id,
  resource: 'power',
  x,
  z: 10,
  w: 8,
  d: 8,
  rot: 0,
  extender: false,
  ...extra,
});

/** Linha de postes de x=0 até `length`. */
function line(length: number): Networks {
  const n = new Networks();
  for (let x = 0; x <= length; x += NETWORK.power.spacing) n.addPole({ x, z: 0 });
  return n;
}

const dist = (g: ResourceGrid, x: number) => {
  const l = g.linkAt({ x, z: 0 });
  return isLinked(l) ? l.dist : l;
};

describe('rede de energia', () => {
  it('mede a distância pela rede a partir da fonte', () => {
    const g = new ResourceGrid(line(350), 'power', [station(1, 0)]);
    expect(dist(g, 0)).toBeCloseTo(0);
    // a fonte alimenta direto os postes a até 40 m: o mais distante deles fica em x=35
    expect(dist(g, 350)).toBeCloseTo(315);
    expect(dist(g, 900)).toBe('noConnection');
  });

  it('corta no alcance, e a subestação o renova', () => {
    const nets = line(1050);
    expect(dist(new ResourceGrid(nets, 'power', [station(1, 0)]), 875)).toBe('outOfRange');
    const g = new ResourceGrid(nets, 'power', [station(1, 0), station(2, 560, { extender: true })]);
    expect(dist(g, 875)).toBeCloseTo(875 - 560, -2);
  });

  it('subestação sem caminho até uma fonte não faz nada', () => {
    const g = new ResourceGrid(line(350), 'power', [station(2, 175, { extender: true })]);
    expect(dist(g, 175)).toBe('outOfRange');
  });

  it('postes distantes formam componentes separadas', () => {
    const nets = new Networks();
    nets.addPole({ x: 0, z: 0 });
    nets.addPole({ x: NETWORK.power.link + 20, z: 0 });
    expect(nets.wires()).toHaveLength(0);
  });
});

describe('rede de água', () => {
  it('cria junções em T e em cruzamentos', () => {
    const n = new Networks();
    n.addPipe({ x: -50, z: 0 }, { x: 50, z: 0 });
    n.addPipe({ x: 20, z: 0 }, { x: 20, z: 60 });
    expect(n.pipes.size).toBe(3);
    n.addPipe({ x: -20, z: -40 }, { x: -20, z: 40 });
    expect(n.pipes.size).toBe(6);
    const g = new ResourceGrid(n, 'water', [station(1, -50, { resource: 'water' })]);
    const far = g.linkAt({ x: 20, z: 60 });
    expect(isLinked(far) && far.dist).toBeCloseTo(130, 0);
  });

  it('atende lotes ao longo do cano, não só nas pontas', () => {
    const n = new Networks();
    n.addPipe({ x: 0, z: 0 }, { x: 300, z: 0 });
    const g = new ResourceGrid(n, 'water', [station(1, 0, { resource: 'water' })]);
    const link = g.linkAt({ x: 150, z: 30 });
    expect(isLinked(link) && link.dist).toBeCloseTo(180, 0);
    expect(g.linkAt({ x: 150, z: NETWORK.water.reach + 5 })).toBe('noConnection');
  });

  it('uma fonte no meio de um cano longo conta a distância a partir do ponto de contato', () => {
    const n = new Networks();
    n.addPipe({ x: 0, z: 0 }, { x: 300, z: 0 });
    const g = new ResourceGrid(n, 'water', [station(1, 150, { resource: 'water' })]);
    const end = g.linkAt({ x: 300, z: 0 });
    expect(isLinked(end) && end.dist).toBeCloseTo(150, 0);
  });

  it('remover um cano separa a rede e apaga nós soltos', () => {
    const n = new Networks();
    n.addPipe({ x: 0, z: 0 }, { x: 100, z: 0 });
    n.removePipe([...n.pipes.keys()][0]);
    expect(n.pipeNodes.size).toBe(0);
  });
});

describe('terreno e poluição', () => {
  it('os mapas dependem só da semente', () => {
    const a = new TerrainMaps(5);
    expect(new TerrainMaps(5).aquifer(100, -40)).toBe(a.aquifer(100, -40));
    expect(new TerrainMaps(6).aquifer(100, -40)).not.toBe(a.aquifer(100, -40));
  });

  it('a poluição cai com a distância', () => {
    const p = new PollutionGrid();
    p.update([{ x: 0, z: 0, strength: 1, radius: 150 }]);
    expect(p.at(8, 8)).toBeGreaterThan(p.at(100, 8));
    expect(p.at(200, 8)).toBe(0);
  });
});
