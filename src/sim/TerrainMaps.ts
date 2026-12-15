/** Mapas naturais do terreno, gerados a partir da semente da partida. */
import { Rng } from '../math/random';
import { MAP_HALF } from '../roads/RoadGraph';

/** Poço e bombeamento precisam de pelo menos isto de lençol freático. */
export const MIN_AQUIFER = 0.3;

const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Ruído de valor suave em grade, de 0 a 1. */
function valueNoise(seed: number, cell: number): (x: number, z: number) => number {
  const size = Math.ceil((MAP_HALF * 2) / cell) + 3;
  const R = new Rng(seed).next;
  const grid = Array.from({ length: size * size }, () => R());
  return (x, z) => {
    const gx = clamp01((x + MAP_HALF) / (MAP_HALF * 2)) * (size - 3);
    const gz = clamp01((z + MAP_HALF) / (MAP_HALF * 2)) * (size - 3);
    const ix = Math.floor(gx);
    const iz = Math.floor(gz);
    const fx = smooth(gx - ix);
    const fz = smooth(gz - iz);
    const at = (i: number, j: number) => grid[j * size + i];
    const top = at(ix, iz) * (1 - fx) + at(ix + 1, iz) * fx;
    const bottom = at(ix, iz + 1) * (1 - fx) + at(ix + 1, iz + 1) * fx;
    return top * (1 - fz) + bottom * fz;
  };
}

export class TerrainMaps {
  private windNoise: (x: number, z: number) => number;
  private waterNoise: (x: number, z: number) => number;

  constructor(readonly seed: number) {
    this.windNoise = valueNoise(seed ^ 0x5eed1, 240);
    this.waterNoise = valueNoise(seed ^ 0xa90a, 200);
  }

  /** 0,5 a 1: mais forte perto das bordas do mapa. */
  wind(x: number, z: number): number {
    const edge = clamp01(Math.max(Math.abs(x), Math.abs(z)) / MAP_HALF);
    return 0.5 + 0.5 * clamp01(this.windNoise(x, z) * 0.7 + edge * edge * 0.6);
  }

  /** 0 a 1, em manchas. */
  aquifer(x: number, z: number): number {
    return clamp01((this.waterNoise(x, z) - 0.5) * 1.8 + 0.5);
  }
}
