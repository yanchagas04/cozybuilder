import * as THREE from 'three';

export type IconKind = 'power' | 'water' | 'abandoned';

const textures = new Map<IconKind, THREE.SpriteMaterial>();

function draw(kind: IconKind): THREE.SpriteMaterial {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const bg = kind === 'power' ? '#f5c242' : kind === 'water' ? '#4aa3df' : '#8a8580';
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(32, 32, 30, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = bg;
  g.beginPath();
  g.arc(32, 32, 25, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#ffffff';
  g.beginPath();
  if (kind === 'power') {
    // raio
    g.moveTo(36, 10);
    g.lineTo(20, 36);
    g.lineTo(31, 36);
    g.lineTo(27, 54);
    g.lineTo(44, 27);
    g.lineTo(33, 27);
    g.closePath();
  } else if (kind === 'water') {
    // gota
    g.moveTo(32, 12);
    g.bezierCurveTo(44, 28, 46, 34, 46, 39);
    g.arc(32, 39, 14, 0, Math.PI);
    g.bezierCurveTo(18, 34, 20, 28, 32, 12);
  } else {
    g.font = 'bold 36px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('!', 32, 34);
  }
  g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true });
}

export function iconMaterial(kind: IconKind): THREE.SpriteMaterial {
  let m = textures.get(kind);
  if (!m) textures.set(kind, (m = draw(kind)));
  return m;
}
