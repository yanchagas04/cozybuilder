/**
 * Gerador pseudoaleatório determinístico (mulberry32).
 * `state` é todo o estado interno: salvá-lo e restaurá-lo continua a mesma sequência.
 */
export class Rng {
  state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  /** Próximo número em [0, 1). */
  next = (): number => {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Semente nova para uma partida. */
export const randomSeed = (): number => Math.floor(Math.random() * 4294967296);
