/**
 * Distribuição de energia e água: cada componente de rede tem sua produção, entregue aos consumidores
 * do mais próximo para o mais distante. Entregar longe consome mais produção (perda).
 */
import { type Link, lossFactor } from './Network';

export interface Consumer {
  id: number;
  power: number;
  water: number;
  powerLink: Link | null;
  waterLink: Link | null;
}

export interface Producer {
  powerComp: number | null;
  waterComp: number | null;
  power: number;
  water: number;
}

/** Produção que sobra por componente (negativa = déficit). Quem quer crescer deve reservar daqui. */
export interface Spare {
  power: Map<number, number>;
  water: Map<number, number>;
}

export interface UtilityResult {
  served: Map<number, { powered: boolean; watered: boolean }>;
  spare: Spare;
  powerProd: number;
  powerUse: number;
  waterProd: number;
  waterUse: number;
}

/** Reserva o consumo (mais a perda) nas duas redes. Recusa, sem reservar nada, se faltar em alguma. */
export function reserveSpare(spare: Spare, powerLink: Link | null, waterLink: Link | null, power: number, water: number): boolean {
  if (!powerLink || !waterLink) return false;
  const p = power * lossFactor(powerLink.dist);
  const w = water * lossFactor(waterLink.dist);
  const sp = spare.power.get(powerLink.comp) ?? 0;
  const sw = spare.water.get(waterLink.comp) ?? 0;
  if (sp < p - 1e-9 || sw < w - 1e-9) return false;
  spare.power.set(powerLink.comp, sp - p);
  spare.water.set(waterLink.comp, sw - w);
  return true;
}

function allocate(
  consumers: Consumer[],
  producers: Producer[],
  resource: 'power' | 'water',
): { served: Set<number>; spare: Map<number, number>; prod: number; use: number } {
  const compKey = `${resource}Comp` as const;
  const linkKey = `${resource}Link` as const;
  const spare = new Map<number, number>();
  let prod = 0;
  let use = 0;
  for (const p of producers) {
    prod += p[resource];
    const comp = p[compKey];
    if (comp !== null) spare.set(comp, (spare.get(comp) ?? 0) + p[resource]);
  }
  const left = new Map(spare);
  const served = new Set<number>();
  const order = [...consumers].sort((a, b) => (a[linkKey]?.dist ?? Infinity) - (b[linkKey]?.dist ?? Infinity) || a.id - b.id);
  for (const c of order) {
    const link = c[linkKey];
    if (!link) {
      use += c[resource];
      continue;
    }
    const need = c[resource] * lossFactor(link.dist);
    use += need;
    spare.set(link.comp, (spare.get(link.comp) ?? 0) - need);
    const l = left.get(link.comp) ?? 0;
    if (l >= need - 1e-9) {
      left.set(link.comp, l - need);
      served.add(c.id);
    }
  }
  return { served, spare, prod, use };
}

export function allocateUtilities(consumers: Consumer[], producers: Producer[]): UtilityResult {
  const power = allocate(consumers, producers, 'power');
  const water = allocate(consumers, producers, 'water');
  return {
    served: new Map(consumers.map((c) => [c.id, { powered: power.served.has(c.id), watered: water.served.has(c.id) }])),
    spare: { power: power.spare, water: water.spare },
    powerProd: power.prod,
    powerUse: power.use,
    waterProd: water.prod,
    waterUse: water.use,
  };
}
