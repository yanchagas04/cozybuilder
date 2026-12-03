/**
 * Energia e água se propagam pela rede de estradas: cada componente conectada
 * tem sua própria produção, distribuída aos consumidores em ordem de id.
 */
export interface Consumer {
  id: number;
  comp: number | null;
  power: number;
  water: number;
}

export interface Producer {
  comp: number | null;
  power: number;
  water: number;
}

export interface UtilityResult {
  served: Map<number, { powered: boolean; watered: boolean }>;
  powerProd: number;
  powerUse: number;
  waterProd: number;
  waterUse: number;
}

export function allocateUtilities(consumers: Consumer[], producers: Producer[]): UtilityResult {
  const left = new Map<number, { power: number; water: number }>();
  let powerProd = 0;
  let waterProd = 0;
  for (const p of producers) {
    powerProd += p.power;
    waterProd += p.water;
    if (p.comp === null) continue;
    const l = left.get(p.comp) ?? { power: 0, water: 0 };
    l.power += p.power;
    l.water += p.water;
    left.set(p.comp, l);
  }
  const served = new Map<number, { powered: boolean; watered: boolean }>();
  let powerUse = 0;
  let waterUse = 0;
  for (const c of [...consumers].sort((a, b) => a.id - b.id)) {
    powerUse += c.power;
    waterUse += c.water;
    const l = c.comp === null ? undefined : left.get(c.comp);
    let powered = false;
    let watered = false;
    if (l) {
      if (l.power >= c.power - 1e-9) {
        l.power -= c.power;
        powered = true;
      }
      if (l.water >= c.water - 1e-9) {
        l.water -= c.water;
        watered = true;
      }
    }
    served.set(c.id, { powered, watered });
  }
  return { served, powerProd, powerUse, waterProd, waterUse };
}
