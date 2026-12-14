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

export interface Spare {
  power: number;
  water: number;
}

export interface UtilityResult {
  served: Map<number, { powered: boolean; watered: boolean }>;
  /**
   * Produção que sobra em cada componente depois de atender os consumidores, descontando o que falta aos que
   * ficaram sem serviço (negativo = déficit). Quem quer crescer deve reservar daqui.
   */
  spare: Map<number, Spare>;
  powerProd: number;
  powerUse: number;
  waterProd: number;
  waterUse: number;
}

/** Reserva produção que sobra na componente. Recusa (sem reservar nada) se não houver para os dois recursos. */
export function reserveSpare(spare: Map<number, Spare>, comp: number | null, power: number, water: number): boolean {
  const s = comp === null ? undefined : spare.get(comp);
  if (!s || s.power < power - 1e-9 || s.water < water - 1e-9) return false;
  s.power -= power;
  s.water -= water;
  return true;
}

export function allocateUtilities(consumers: Consumer[], producers: Producer[]): UtilityResult {
  const left = new Map<number, Spare>();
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
    if (l) {
      if (!powered) l.power -= c.power;
      if (!watered) l.water -= c.water;
    }
  }
  return { served, spare: left, powerProd, powerUse, waterProd, waterUse };
}
