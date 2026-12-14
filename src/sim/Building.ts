import type { ServiceKey, ZoneKind } from '../buildings/BuildingDefs';
import type { LinkState } from './Network';

/** Estado lógico de um prédio. O visual fica em `BuildingRenderer`. */
export interface Building {
  id: number;
  kind: 'zone' | 'service';
  zone?: ZoneKind;
  service?: ServiceKey;
  level: number;
  variant: number;
  x: number;
  z: number;
  rot: number;
  occupants: number;
  powered: boolean;
  watered: boolean;
  noServiceDays: number;
  abandoned: boolean;
  abandonedDays: number;
  age: number;
  cellKey: string | null;
  /** fonte vinda de um save v1: produz o valor cheio, ignorando vento e lençol freático */
  fullOutput?: boolean;
  /** como o prédio se liga às redes; recalculado quando elas mudam */
  powerLink: LinkState;
  waterLink: LinkState;
}

export type NewBuilding = Partial<Building> & Pick<Building, 'id' | 'kind' | 'x' | 'z' | 'rot' | 'level' | 'variant'>;

export function createBuilding(partial: NewBuilding): Building {
  return {
    occupants: 0,
    powered: false,
    watered: false,
    noServiceDays: 0,
    abandoned: false,
    abandonedDays: 0,
    age: 0,
    cellKey: null,
    powerLink: 'noConnection',
    waterLink: 'noConnection',
    ...partial,
  };
}
