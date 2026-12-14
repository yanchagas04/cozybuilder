import * as THREE from 'three';
import { NETWORK, type Resource } from '../buildings/BuildingDefs';
import type { Game } from '../core/Game';
import { MAP_HALF } from '../roads/RoadGraph';
import { isLinked, lossFactor } from '../sim/Network';
import { CELL } from '../zoning/ZoneGrid';

export type OverlayKind = 'power' | 'water' | 'wind' | 'aquifer' | 'pollution';

const TEX = 150;

/** Mapas de calor: eficiência das redes por lote, vento, lençol freático e poluição. */
export class OverlayRenderer {
  private lots: THREE.InstancedMesh | null = null;
  private lotGeo = new THREE.PlaneGeometry(CELL - 0.7, CELL - 0.7).rotateX(-Math.PI / 2);
  private lotMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, depthWrite: false });
  private data = new Uint8Array(TEX * TEX * 4);
  private texture = new THREE.DataTexture(this.data, TEX, TEX);
  private ground: THREE.Mesh;
  private current: OverlayKind | null = null;
  private drawn = '';
  private stale = true;
  kind: OverlayKind | null = null;

  constructor(private scene: THREE.Scene) {
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.magFilter = THREE.LinearFilter;
    this.ground = new THREE.Mesh(
      new THREE.PlaneGeometry(MAP_HALF * 2, MAP_HALF * 2).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, depthWrite: false }),
    );
    this.ground.position.y = 0.45;
    this.ground.renderOrder = 4;
    this.ground.visible = false;
    scene.add(this.ground);
  }

  get needsGrids(): boolean {
    return this.kind === 'power' || this.kind === 'water';
  }

  dirty(): void {
    this.stale = true;
  }

  sync(game: Game): void {
    // o que faz cada mapa mudar; redes redesenhadas também chamam `dirty()`
    const stamp = this.needsGrids ? `${game.zones.version}` : this.kind === 'pollution' ? `${game.pollution.version}` : `${game.maps.seed}`;
    if (this.kind === this.current && stamp === this.drawn && !this.stale) return;
    this.current = this.kind;
    this.drawn = stamp;
    this.stale = false;
    if (this.lots) {
      this.scene.remove(this.lots);
      this.lots.dispose();
      this.lots = null;
    }
    this.ground.visible = this.kind === 'wind' || this.kind === 'aquifer' || this.kind === 'pollution';
    if (this.kind === 'power' || this.kind === 'water') this.drawLots(game, this.kind);
    else if (this.kind) this.drawGround(game, this.kind);
  }

  private drawLots(game: Game, resource: Resource): void {
    if (!game.zones.cells.size) return;
    const mesh = new THREE.InstancedMesh(this.lotGeo, this.lotMat, game.zones.cells.size);
    const obj = new THREE.Object3D();
    const color = new THREE.Color();
    const worst = lossFactor(NETWORK[resource].range) - 1;
    let i = 0;
    for (const cell of game.zones.cells.values()) {
      const link = game.lotLink(cell)[resource === 'power' ? 0 : 1];
      // verde (sem perda) → vermelho (no limite do alcance); roxo = fora do alcance; cinza = sem ligação
      if (isLinked(link)) color.setHSL(0.33 * (1 - Math.min(1, (lossFactor(link.dist) - 1) / worst)), 0.85, 0.5);
      else color.set(link === 'outOfRange' ? 0x8e44ad : 0x6b6b6b);
      obj.position.set(cell.x, 0.5, cell.z);
      obj.rotation.y = cell.rot;
      obj.updateMatrix();
      mesh.setMatrixAt(i, obj.matrix);
      mesh.setColorAt(i++, color);
    }
    mesh.renderOrder = 7;
    mesh.frustumCulled = false;
    this.lots = mesh;
    this.scene.add(mesh);
  }

  private drawGround(game: Game, kind: 'wind' | 'aquifer' | 'pollution'): void {
    const color = new THREE.Color();
    for (let j = 0; j < TEX; j++) {
      for (let i = 0; i < TEX; i++) {
        const x = ((i + 0.5) / TEX) * MAP_HALF * 2 - MAP_HALF;
        // a linha 0 da textura fica no lado +z do plano girado
        const z = MAP_HALF - ((j + 0.5) / TEX) * MAP_HALF * 2;
        let alpha = 0.6;
        if (kind === 'wind') color.setHSL(0.55, 0.8, 0.9 - (game.maps.wind(x, z) - 0.5) * 1.2);
        else if (kind === 'aquifer') {
          const v = game.maps.aquifer(x, z);
          if (v < 0.3) color.set(0x9c8b70);
          else color.setHSL(0.6, 0.75, 0.85 - v * 0.55);
        } else {
          const v = game.pollution.at(x, z);
          color.setHSL(0.08 - v * 0.08, 0.7, 0.5 - v * 0.3);
          alpha = v > 0.01 ? 0.3 + v * 0.55 : 0;
        }
        color.convertLinearToSRGB();
        this.data.set([color.r * 255, color.g * 255, color.b * 255, alpha * 255], (j * TEX + i) * 4);
      }
    }
    this.texture.needsUpdate = true;
  }
}
