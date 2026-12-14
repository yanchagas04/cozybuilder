/** Poluição do ar em uma grade sobre o mapa, e seus efeitos nas casas. */
import { MAP_HALF } from '../roads/RoadGraph';

export const POLLUTION = {
  cell: 16,
  /** a partir daqui casas não passam do nível 2 */
  medium: 0.25,
  /** a partir daqui casas não passam do nível 1 */
  high: 0.55,
  /** a partir daqui não nascem casas e as existentes perdem moradores */
  severe: 0.75,
  /** fração da capacidade que continua ocupada numa casa muito poluída */
  severeOccupancy: 0.5,
  industry: { strength: 0.25, radius: 30 },
};

export interface Polluter {
  x: number;
  z: number;
  strength: number;
  radius: number;
}

export function maxResidentialLevel(pollution: number): number {
  return pollution >= POLLUTION.high ? 1 : pollution >= POLLUTION.medium ? 2 : 3;
}

export class PollutionGrid {
  readonly size = Math.ceil((MAP_HALF * 2) / POLLUTION.cell);
  private data = new Float32Array(this.size * this.size);
  /** muda a cada recálculo */
  version = 0;

  private index(v: number): number {
    return Math.max(0, Math.min(this.size - 1, Math.floor((v + MAP_HALF) / POLLUTION.cell)));
  }

  at(x: number, z: number): number {
    return this.data[this.index(z) * this.size + this.index(x)];
  }

  update(sources: Iterable<Polluter>): void {
    this.data.fill(0);
    for (const s of sources) {
      for (let j = this.index(s.z - s.radius); j <= this.index(s.z + s.radius); j++) {
        for (let i = this.index(s.x - s.radius); i <= this.index(s.x + s.radius); i++) {
          const x = (i + 0.5) * POLLUTION.cell - MAP_HALF;
          const z = (j + 0.5) * POLLUTION.cell - MAP_HALF;
          const d = Math.hypot(x - s.x, z - s.z);
          if (d >= s.radius) continue;
          const k = j * this.size + i;
          this.data[k] = Math.min(1, this.data[k] + s.strength * (1 - d / s.radius));
        }
      }
    }
    this.version++;
  }
}
