import * as THREE from 'three';
import { MAP_HALF } from '../roads/RoadGraph';

/** Câmera estilo RTS: pan (WASD / botão do meio), rotação (Q/E / botão direito), zoom (scroll). */
export class CameraController {
  target = new THREE.Vector3(0, 0, 0);
  distance = 260;
  yaw = Math.PI * 0.25;
  pitch = 0.85;
  private keys = new Set<string>();
  private drag: { button: number; x: number; y: number; moved: number } | null = null;
  /** true se o último clique direito foi usado para girar (não deve cancelar ferramentas) */
  rightDragged = false;

  constructor(
    private cam: THREE.PerspectiveCamera,
    el: HTMLElement,
  ) {
    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'SELECT') return;
      this.keys.add(e.key.toLowerCase());
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.distance *= 1.0012 ** e.deltaY;
        this.distance = THREE.MathUtils.clamp(this.distance, 30, 900);
      },
      { passive: false },
    );
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => {
      if (e.button === 1 || e.button === 2) {
        this.drag = { button: e.button, x: e.clientX, y: e.clientY, moved: 0 };
        if (e.button === 2) this.rightDragged = false;
        el.setPointerCapture(e.pointerId);
      }
    });
    el.addEventListener('pointermove', (e) => {
      if (!this.drag) return;
      const dx = e.clientX - this.drag.x;
      const dy = e.clientY - this.drag.y;
      this.drag.x = e.clientX;
      this.drag.y = e.clientY;
      this.drag.moved += Math.abs(dx) + Math.abs(dy);
      if (this.drag.button === 2) {
        if (this.drag.moved > 4) this.rightDragged = true;
        this.yaw -= dx * 0.005;
        this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.004, 0.25, 1.45);
      } else {
        this.pan(-dx * this.distance * 0.0016, -dy * this.distance * 0.0016);
      }
    });
    el.addEventListener('pointerup', (e) => {
      if (this.drag && this.drag.button === e.button) this.drag = null;
    });
  }

  private pan(right: number, forward: number): void {
    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const rx = -fz;
    const rz = fx;
    this.target.x += rx * right + fx * -forward;
    this.target.z += rz * right + fz * -forward;
    const lim = MAP_HALF + 100;
    this.target.x = THREE.MathUtils.clamp(this.target.x, -lim, lim);
    this.target.z = THREE.MathUtils.clamp(this.target.z, -lim, lim);
  }

  update(dt: number): void {
    const sp = this.distance * 1.1 * dt;
    const k = this.keys;
    let f = 0;
    let r = 0;
    if (k.has('w') || k.has('arrowup')) f += 1;
    if (k.has('s') || k.has('arrowdown')) f -= 1;
    if (k.has('d') || k.has('arrowright')) r += 1;
    if (k.has('a') || k.has('arrowleft')) r -= 1;
    if (f || r) this.pan(r * sp, -f * sp);
    if (k.has('q')) this.yaw += dt * 1.6;
    if (k.has('e')) this.yaw -= dt * 1.6;
    if (k.has('z') || k.has('+') || k.has('=')) this.distance = Math.max(30, this.distance * (1 - dt * 1.5));
    if (k.has('x') || k.has('-')) this.distance = Math.min(900, this.distance * (1 + dt * 1.5));

    const h = Math.sin(this.pitch) * this.distance;
    const d = Math.cos(this.pitch) * this.distance;
    this.cam.position.set(this.target.x + Math.sin(this.yaw) * d, h, this.target.z + Math.cos(this.yaw) * d);
    this.cam.lookAt(this.target);
  }
}
