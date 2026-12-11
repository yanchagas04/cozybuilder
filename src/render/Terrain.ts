import * as THREE from 'three';
import { MAP_HALF } from '../roads/RoadGraph';
import { Rng } from '../math/random';
import { GeoBuilder } from './GeoBuilder';
import { MAT, PALETTE } from './materials';

/** Chão plano construível, borda de terra, colinas low-poly ao redor e água ao fundo. */
export function createTerrain(scene: THREE.Scene): THREE.Mesh {
  // área construível
  const g = new THREE.PlaneGeometry(MAP_HALF * 2, MAP_HALF * 2, 1, 1);
  g.rotateX(-Math.PI / 2);
  const ground = new THREE.Mesh(
    g,
    new THREE.MeshLambertMaterial({ color: PALETTE.grass, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }),
  );
  ground.receiveShadow = true;
  ground.name = 'ground';
  scene.add(ground);

  // anel externo ondulado (flat shading)
  const R = new Rng(7).next;
  const outer = new THREE.PlaneGeometry(3600, 3600, 90, 90);
  outer.rotateX(-Math.PI / 2);
  const p = outer.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const edge = Math.max(Math.abs(x), Math.abs(z)) - MAP_HALF;
    let y = -0.2;
    if (edge > 0) {
      const n = Math.sin(x * 0.011) * Math.cos(z * 0.013) + Math.sin((x + z) * 0.007) * 0.8;
      y = Math.min(edge * 0.25, 70) * (0.6 + 0.5 * n) + R() * 4;
      if (edge > 900) y = Math.max(-6, y - (edge - 900) * 0.4);
    }
    p.setY(i, y);
  }
  const outerNI = outer.toNonIndexed();
  outerNI.computeVertexNormals();
  const colors: number[] = [];
  const pn = outerNI.getAttribute('position');
  const c = new THREE.Color();
  for (let i = 0; i < pn.count; i += 3) {
    const y = (pn.getY(i) + pn.getY(i + 1) + pn.getY(i + 2)) / 3;
    c.set(y > 40 ? 0x8f9a7a : y > 6 ? PALETTE.grassDark : y < -1 ? PALETTE.dirt : PALETTE.grass);
    for (let k = 0; k < 3; k++) colors.push(c.r, c.g, c.b);
  }
  outerNI.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const outerMesh = new THREE.Mesh(outerNI, MAT.vertex);
  outerMesh.position.y = -0.05;
  outerMesh.receiveShadow = true;
  scene.add(outerMesh);

  // água distante
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(8000, 8000).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: PALETTE.water }),
  );
  water.position.y = -3;
  scene.add(water);

  // borda sutil da área construível
  const border = new GeoBuilder();
  const w = 1.2;
  const H = MAP_HALF;
  border.box(0, -0.02, -H, H * 2, 0.06, w, 0xe8dfc8);
  border.box(0, -0.02, H, H * 2, 0.06, w, 0xe8dfc8);
  border.box(-H, -0.02, 0, w, 0.06, H * 2, 0xe8dfc8);
  border.box(H, -0.02, 0, w, 0.06, H * 2, 0xe8dfc8);
  scene.add(new THREE.Mesh(border.build(), MAT.vertex));

  return ground;
}
