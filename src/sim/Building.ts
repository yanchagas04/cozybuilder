import type { ServiceKey, ZoneKind } from '../buildings/BuildingDefs';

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
  comp: number | null;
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
    comp: null,
    ...partial,
  };
}
