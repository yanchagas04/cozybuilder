import type * as THREE from 'three';
import type { Game } from '../core/Game';
import type { OverlayKind } from '../render/OverlayRenderer';
import type { V2 } from '../math/bezier';

export interface ToolContext {
  game: Game;
  scene: THREE.Scene;
  /** raio do mouse na posição atual (para escolher prédios) */
  ray: THREE.Raycaster;
  tooltip(text: string | null, bad?: boolean): void;
  select(buildingId: number | null): void;
}

export interface Tool {
  /** chave i18n da dica exibida na tela */
  hint: string;
  /** mostra a grade de zonas vazias */
  showGrid: boolean;
  /** mapa de calor exibido enquanto a ferramenta está ativa */
  overlay?: OverlayKind;
  /** mostra os canos (vista subterrânea) */
  underground?: boolean;
  activate?(): void;
  deactivate?(): void;
  move(p: V2, e: PointerEvent): void;
  down?(p: V2, e: PointerEvent): void;
  up?(p: V2, e: PointerEvent): void;
  /** retorna true se cancelou algo em andamento */
  cancel?(): boolean;
  key?(e: KeyboardEvent): void;
}

export const money = (n: number): string => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString();
