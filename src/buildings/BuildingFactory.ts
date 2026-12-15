import * as THREE from 'three';
import { Rng } from '../math/random';
import { GeoBuilder } from '../render/GeoBuilder';
import { MAT, PALETTE } from '../render/materials';
import type { ServiceKey, ZoneKind } from './BuildingDefs';

export const VARIANTS = 6;

const pick = <T>(R: () => number, arr: T[]): T => arr[Math.floor(R() * arr.length)];
const cache = new Map<string, THREE.BufferGeometry>();

/** Faixas de janelas ao redor de uma caixa (uma por andar). */
function windowBands(
  gb: GeoBuilder,
  x: number,
  z: number,
  sx: number,
  sz: number,
  y0: number,
  floors: number,
  fh: number,
  color: number,
): void {
  for (let f = 0; f < floors; f++) {
    gb.box(x, y0 + f * fh + fh * 0.35, z, sx + 0.12, fh * 0.38, sz + 0.12, color);
  }
}

function residential(gb: GeoBuilder, level: number, R: () => number): void {
  const wall = pick(R, PALETTE.walls);
  if (level === 1) {
    gb.box(0, 0, 0, 7.6, 0.08, 7.6, 0x9fd27f); // gramado
    const w = 4.4 + R() * 1.2;
    const d = 4.2 + R() * 0.8;
    const h = 2.8 + R() * 0.4;
    const roof = pick(R, PALETTE.roofs);
    const zc = -0.6;
    gb.box(0, 0, zc, w, h, d, wall);
    if (R() < 0.5) gb.gable(0, h, zc, w + 0.5, d + 0.6, 1.8 + R() * 0.6, roof, wall);
    else {
      gb.matrix.makeRotationY(Math.PI / 2);
      gb.gable(-zc, h, 0, d + 0.5, w + 0.6, 1.8 + R() * 0.6, roof, wall);
      gb.matrix.identity();
    }
    gb.box((R() - 0.5) * 1.6, 0, zc + d / 2 + 0.03, 0.9, 1.8, 0.1, 0x7a4e32); // porta
    gb.box(-w / 4 - 0.4, 1.3, zc + d / 2 + 0.03, 0.9, 0.8, 0.08, 0xa9d3ef);
    gb.box(w / 4 + 0.4, 1.3, zc + d / 2 + 0.03, 0.9, 0.8, 0.08, 0xa9d3ef);
    gb.box(w / 2 - 0.8, h, zc - 0.6, 0.6, 2.4, 0.6, 0x9a7b6a); // chaminé
    if (R() < 0.5) gb.box(-w / 2 - 1.2, 0, zc + 0.6, 2.2, 2.2, 3, wall, 0x8b8b8b); // garagem
    if (R() < 0.6) gb.blob(3, 1.4, 2.6, 0.9, pick(R, PALETTE.leaves)); // arbusto
  } else if (level === 2) {
    gb.box(0, 0, 0, 7.6, 0.08, 7.6, 0xb8d9a0);
    const floors = 2 + Math.floor(R() * 2);
    const fh = 2.9;
    const h = floors * fh;
    gb.box(0, 0, -0.5, 6.2, h, 5.8, wall);
    windowBands(gb, 0, -0.5, 6.2, 5.8, 0, floors, fh, 0x8fb7d6);
    gb.box(0, h, -0.5, 6.5, 0.4, 6.1, 0x8a8478);
    if (R() < 0.5) gb.gable(0, h + 0.4, -0.5, 6.4, 6, 1.6, pick(R, PALETTE.roofs), wall);
    else gb.box(1.2, h + 0.4, -1.2, 1.6, 1.0, 1.6, 0xb0aaa0);
    gb.box(0, 0, 2.45, 1.2, 2.1, 0.12, 0x7a4e32);
  } else {
    gb.box(0, 0, 0, 7.6, 0.08, 7.6, 0xc9c6bd);
    const floors = 5 + Math.floor(R() * 5);
    const fh = 3;
    const h = floors * fh;
    gb.box(0, 0, 0, 6.8, h, 6.8, wall);
    windowBands(gb, 0, 0, 6.8, 6.8, 0, floors, fh, pick(R, PALETTE.glass));
    gb.box(0, h, 0, 7.1, 0.5, 7.1, 0x8a8478);
    gb.box(-1.2, h + 0.5, 1, 2, 1.6, 2, 0xb0aaa0);
    if (R() < 0.5) gb.cylinder(1.6, h + 0.5, -1.6, 0.9, 0.9, 1.8, 7, 0x7f8c99);
  }
}

function commercial(gb: GeoBuilder, level: number, R: () => number): void {
  gb.box(0, 0, 0, 7.6, 0.08, 7.6, 0xcfcac0);
  if (level === 1) {
    const wall = pick(R, PALETTE.walls);
    const h = 3.4 + R() * 0.8;
    gb.box(0, 0, -0.6, 6.6, h, 5.6, wall);
    gb.box(0, 0.4, 2.22, 5.4, 1.9, 0.1, 0x8fc3e6); // vitrine
    const aw = pick(R, [0xd9534f, 0x3f88c5, 0x5cb85c, 0xf0ad4e, 0x9b59b6]);
    gb.box(0, 2.5, 2.8, 6.4, 0.18, 1.3, aw); // toldo
    gb.box(0, h, 0.6, 3.6, 1.1, 0.25, aw, 0xffffff); // letreiro
    gb.box(0, h, -0.6, 6.8, 0.3, 5.8, 0x8a8478);
  } else if (level === 2) {
    const floors = 3 + Math.floor(R() * 2);
    const fh = 3.2;
    const h = floors * fh;
    const glass = pick(R, PALETTE.glass);
    gb.box(0, 0, -0.3, 6.8, h, 6.4, glass);
    for (let f = 1; f <= floors; f++) gb.box(0, f * fh - 0.35, -0.3, 7.0, 0.35, 6.6, 0xeeeeee);
    gb.box(0, h, -0.3, 2.4, 1.6, 2.4, 0xb0aaa0);
    gb.box(0, 0, 3.0, 6.6, 0.15, 0.9, 0xeeeeee);
  } else {
    const floors = 7 + Math.floor(R() * 6);
    const fh = 3.3;
    const h = floors * fh;
    const glass = pick(R, PALETTE.glass);
    gb.box(0, 0, 0, 7, h, 7, glass);
    for (let f = 1; f <= floors; f += 2) gb.box(0, f * fh, 0, 7.15, 0.3, 7.15, 0xf0f0f0);
    gb.box(0, h, 0, 5.4, 3.2, 5.4, glass);
    gb.box(0, h + 3.2, 0, 5.7, 0.4, 5.7, 0xf0f0f0);
    gb.cylinder(0, h + 3.6, 0, 0.12, 0.05, 4, 4, 0xdddddd);
  }
}

function industrial(gb: GeoBuilder, level: number, R: () => number): void {
  gb.box(0, 0, 0, 7.6, 0.08, 7.6, 0xb9ab8f);
  const wall = pick(R, PALETTE.industrial);
  const accent = pick(R, [0x3e6e8e, 0x8e3e3e, 0x4e7e4e, 0xc98a2e]);
  if (level === 1) {
    gb.box(0, 0, -0.6, 7, 3.6, 6, wall);
    for (let i = 0; i < 3; i++) {
      gb.matrix.makeRotationY(Math.PI / 2);
      gb.gable(0.6, 3.6, -2.2 + i * 2.2, 6, 2.2, 1.2, accent, wall);
      gb.matrix.identity();
    }
    gb.box(0, 0, 2.43, 3, 2.6, 0.12, 0x6b6b6b);
    if (R() < 0.6) gb.box(-2.6, 0, 3.0, 1.2, 1.2, 1.2, 0xa0784a); // caixotes
  } else if (level === 2) {
    gb.box(-0.8, 0, -0.5, 5.6, 5, 6, wall);
    gb.box(-0.8, 5, -0.5, 5.8, 0.3, 6.2, accent);
    gb.cylinder(2.6, 0, -2, 0.55, 0.45, 11, 7, 0x8d6e63);
    gb.cylinder(2.6, 10.2, -2, 0.62, 0.62, 0.6, 7, 0xd9534f);
    gb.cylinder(2.5, 0, 1.6, 1.2, 1.2, 3.2, 8, 0xd0d0d0);
    gb.box(-0.8, 0, 2.53, 2.6, 2.8, 0.12, 0x6b6b6b);
  } else {
    gb.box(-1, 0, -0.5, 5.4, 6.5, 6.4, wall);
    gb.box(-1, 6.5, -0.5, 5.6, 0.4, 6.6, accent);
    gb.cylinder(2.5, 0, -2.2, 1.4, 1.4, 5.5, 8, 0xd8d8d8);
    gb.cylinder(2.5, 0, 1.4, 1.4, 1.4, 5.5, 8, 0xd8d8d8);
    gb.cylinder(-2.8, 6.9, -2.6, 0.6, 0.5, 9, 7, 0x8d6e63);
    gb.box(1.0, 4.0, -0.4, 2.4, 0.4, 0.4, 0x777777);
  }
}

/** Geometria (em cache) de um prédio zoneado. Frente para +Z, lote 8x8 centrado na origem. */
export function zoneGeometry(zone: ZoneKind, level: number, variant: number): THREE.BufferGeometry {
  const key = `${zone}${level}_${variant}`;
  let g = cache.get(key);
  if (g) return g;
  const gb = new GeoBuilder();
  const R = new Rng(level * 1000 + variant * 31 + zone.charCodeAt(0)).next;
  if (zone === 'R') residential(gb, level, R);
  else if (zone === 'C') commercial(gb, level, R);
  else industrial(gb, level, R);
  g = gb.build();
  cache.set(key, g);
  return g;
}

/** Objeto 3D de um prédio de serviço. Partes animadas ficam em userData.spin. */
export function serviceObject(key: ServiceKey): THREE.Group {
  const group = new THREE.Group();
  const gb = new GeoBuilder();
  const spin: THREE.Object3D[] = [];
  if (key === 'wind') {
    gb.box(0, 0, 0, 7.6, 0.08, 7.6, 0x9fd27f);
    gb.cylinder(0, 0, 0, 0.6, 0.3, 18, 8, 0xf2f2f2);
    gb.box(0, 17.6, -0.2, 1.1, 1.1, 2.6, 0xe6e6e6);
    // pás no plano XY, girando em torno do eixo Z
    const bl = new GeoBuilder();
    bl.box(0, -0.4, 0, 0.8, 0.8, 0.8, 0xdddddd);
    for (let i = 0; i < 3; i++) {
      bl.matrix.makeRotationZ((i / 3) * Math.PI * 2);
      bl.box(0, 0.3, 0, 0.5, 7.5, 0.12, 0xfafafa);
      bl.matrix.identity();
    }
    const hub = new THREE.Mesh(bl.build(), MAT.vertex);
    hub.position.set(0, 18.1, 1.2);
    hub.castShadow = true;
    group.add(hub);
    spin.push(hub);
  } else if (key === 'coal') {
    gb.box(0, 0, 0, 27.6, 0.1, 21.6, 0xb9ab8f);
    gb.box(-5, 0, 1, 14, 9, 11, 0xa9a39a);
    gb.box(-5, 9, 1, 14.3, 0.5, 11.3, 0x6d6a66);
    gb.box(-5, 0, 6.6, 4, 4, 0.2, 0x5b5b5b);
    for (const z of [-5, 5]) {
      gb.cylinder(7.5, 0, z, 4.6, 3.2, 9, 12, 0xcfcac2, false);
      gb.cylinder(7.5, 9, z, 3.2, 3.6, 6, 12, 0xcfcac2, false);
    }
    gb.cylinder(-10, 0, -6.5, 1.3, 0.9, 30, 8, 0xd9d4cc);
    gb.cylinder(-10, 26, -6.5, 1.02, 1.02, 2, 8, 0xd9534f);
    gb.box(-6, 0, -7.5, 8, 2.5, 4, 0x3b3b3b); // carvão
  } else if (key === 'waterTower') {
    gb.box(0, 0, 0, 7.6, 0.08, 7.6, 0xcfcac0);
    for (const [x, z] of [
      [-1.8, -1.8],
      [1.8, -1.8],
      [1.8, 1.8],
      [-1.8, 1.8],
    ])
      gb.box(x, 0, z, 0.4, 9, 0.4, 0x8a8f96);
    gb.cylinder(0, 9, 0, 3.0, 3.0, 4, 10, 0x5fa8d3);
    gb.cylinder(0, 13, 0, 3.2, 0, 1.6, 10, 0x3f7fa6);
  } else if (key === 'solar') {
    gb.box(0, 0, 0, 29.6, 0.08, 21.6, 0xc9b48a);
    for (const z of [-7, -1, 5])
      for (let x = -11; x <= 11; x += 5.5) {
        gb.box(x, 0, z, 0.3, 1.2, 0.3, 0x8a8f96);
        gb.matrix.makeRotationX(0.45).setPosition(x, 1.5, z);
        gb.box(0, 0, 0, 4.8, 0.2, 3.2, 0x2f4f7f, 0x3b66a8);
        gb.matrix.identity();
      }
  } else if (key === 'gas') {
    gb.box(0, 0, 0, 23.6, 0.1, 17.6, 0xbdb6a8);
    gb.box(-4, 0, 1, 11, 6, 9, 0xd8d3c8);
    gb.box(-4, 6, 1, 11.3, 0.4, 9.3, 0x7a8b99);
    for (const z of [-4, 3]) gb.cylinder(6.5, 0, z, 2.8, 2.8, 5, 12, 0xe8e4da);
    gb.cylinder(-9, 0, -6, 0.9, 0.7, 20, 8, 0xb5b0a6);
    gb.cylinder(-9, 17, -6, 0.76, 0.76, 1.5, 8, 0xd9534f);
  } else if (key === 'nuclear') {
    gb.box(0, 0, 0, 43.6, 0.1, 33.6, 0xcfcac0);
    for (const x of [-12, 10]) {
      gb.cylinder(x, 0, -6, 8, 5, 14, 16, 0xe6e2da, false);
      gb.cylinder(x, 14, -6, 5, 6, 8, 16, 0xe6e2da, false);
    }
    gb.cylinder(-8, 0, 10, 5, 5, 6, 14, 0xd9e4ec);
    gb.blob(-8, 6, 10, 4.6, 0xd9e4ec, 1);
    gb.box(9, 0, 9, 18, 6, 9, 0xa9a39a);
    gb.box(9, 6, 9, 18.3, 0.4, 9.3, 0xf2c14e);
  } else if (key === 'substation') {
    gb.box(0, 0, 0, 7.6, 0.1, 7.6, 0x9a9a9a);
    for (const x of [-2, 2]) {
      gb.box(x, 0, 0, 2.2, 2.4, 3, 0x6e7d88);
      for (const z of [-1, 0, 1]) gb.cylinder(x, 2.4, z, 0.18, 0.12, 1.4, 6, 0xf2c14e);
    }
    gb.box(0, 4.6, -3, 7, 0.25, 0.25, 0x555555);
    for (const x of [-3.4, 3.4]) gb.box(x, 0, -3, 0.3, 4.8, 0.3, 0x555555);
  } else if (key === 'booster') {
    gb.box(0, 0, 0, 7.6, 0.1, 7.6, 0xcfcac0);
    gb.box(-1, 0, 0, 4, 3, 5, 0xd9e4ec);
    gb.box(-1, 3, 0, 4.3, 0.35, 5.3, 0x3f7fa6);
    gb.cylinder(2.4, 0, -1.4, 0.9, 0.9, 2, 10, 0x4a7fa3);
    gb.cylinder(2.4, 0, 1.4, 0.9, 0.9, 2, 10, 0x4a7fa3);
  } else if (key === 'well') {
    gb.box(0, 0, 0, 7.6, 0.08, 7.6, 0xc9b48a);
    gb.cylinder(0, 0, 0, 2.2, 2.2, 1.2, 10, 0x9aa3a8);
    gb.cylinder(0, 1.15, 0, 1.8, 1.8, 0.1, 10, PALETTE.water);
    for (const x of [-2.3, 2.3]) gb.box(x, 0, 0, 0.3, 4, 0.3, 0x8a5a3b);
    gb.pyramid(0, 4, 0, 5.6, 3.6, 1.6, 0xc4553d);
  } else if (key === 'treatment') {
    gb.box(0, 0, 0, 29.6, 0.1, 21.6, 0xcfcac0);
    for (const [x, z] of [
      [2, -5],
      [11, -5],
      [2, 5],
      [11, 5],
    ]) {
      gb.cylinder(x, 0, z, 4.2, 4.2, 1.4, 16, 0x9aa3a8);
      gb.cylinder(x, 1.35, z, 3.7, 3.7, 0.1, 16, PALETTE.water);
    }
    gb.box(-9, 0, 1, 9, 5, 12, 0xd9e4ec);
    gb.box(-9, 5, 1, 9.3, 0.4, 12.3, 0x5a6b7d);
  } else {
    gb.box(0, 0, 0, 17.6, 0.1, 13.6, 0xcfcac0);
    gb.box(-4, 0, 2, 8, 4.2, 6, 0xd9e4ec);
    gb.box(-4, 4.2, 2, 8.3, 0.35, 6.3, 0x5a6b7d);
    gb.box(4, 0, -1, 7, 0.9, 9, 0x9aa3a8);
    gb.box(4, 0.9, -1, 6, 0.05, 8, PALETTE.water);
    gb.box(1.2, 1.4, 2, 3, 0.6, 0.6, 0x4a7fa3);
    gb.cylinder(-6.5, 0, -4, 1.4, 1.4, 3, 8, 0x4a7fa3);
  }
  const main = new THREE.Mesh(gb.build(), MAT.vertex);
  main.castShadow = true;
  main.receiveShadow = true;
  group.add(main);
  group.userData.spin = spin;
  return group;
}
