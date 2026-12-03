import * as THREE from 'three';

/** Paleta low-poly em tons pastel. */
export const PALETTE = {
  grass: 0x8cc66a,
  grassDark: 0x6fae55,
  dirt: 0xc9b48a,
  water: 0x5fb3d9,
  asphalt: 0x4a4f57,
  sidewalk: 0xc8c4bb,
  lineWhite: 0xf2f2f2,
  lineYellow: 0xf2c14e,
  sky: 0xbfe3f5,
  zoneR: 0x58c46f,
  zoneC: 0x4f8fe0,
  zoneI: 0xe0b33f,
  trunk: 0x8a5a3b,
  leaves: [0x4f9d4a, 0x5fae55, 0x3f8a48, 0x77b85a],
  walls: [0xf4ede1, 0xf2d7b6, 0xe9c9c0, 0xd9e4ec, 0xf6e7a8, 0xdbe8d3, 0xefd9e8],
  roofs: [0xc4553d, 0x8e5a44, 0x5a6b7d, 0x9c3f3f, 0x6e7d5b],
  glass: [0x8fb7d6, 0x6f9fc6, 0xa7c8de, 0x7fa9b8],
  industrial: [0xb7b1a6, 0xa29d94, 0xc6bfae, 0x9fa8a3],
};

export const MAT = {
  /** material padrão com cores por vértice */
  vertex: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
  abandoned: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, color: 0xa59e94 }),
  highlight: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, color: 0xff7a7a, emissive: 0x551111 }),
  ghostOk: new THREE.MeshBasicMaterial({ color: 0x6fe07a, transparent: true, opacity: 0.55, depthWrite: false }),
  ghostBad: new THREE.MeshBasicMaterial({ color: 0xff5a5a, transparent: true, opacity: 0.55, depthWrite: false }),
};
