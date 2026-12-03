import * as THREE from 'three';
import { PALETTE } from './materials';

export class SceneManager {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  sun: THREE.DirectionalLight;

  constructor(container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color(PALETTE.sky);
    this.scene.fog = new THREE.Fog(PALETTE.sky, 700, 1800);

    this.camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 4, 5000);

    const hemi = new THREE.HemisphereLight(0xeaf6ff, 0x7a9a5a, 1.6);
    this.scene.add(hemi);

    this.sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -220;
    sc.right = 220;
    sc.top = 220;
    sc.bottom = -220;
    sc.near = 10;
    sc.far = 900;
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.6;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  /** Mantém a área de sombra centrada onde a câmera está olhando. */
  followSun(target: THREE.Vector3, distance: number): void {
    const s = Math.min(420, Math.max(120, distance * 0.9));
    const sc = this.sun.shadow.camera;
    if (sc.right !== s) {
      sc.left = -s;
      sc.right = s;
      sc.top = s;
      sc.bottom = -s;
      sc.updateProjectionMatrix();
    }
    // move em passos de texel para evitar tremulação da sombra
    const step = (2 * s) / 2048;
    const tx = Math.round(target.x / step) * step;
    const tz = Math.round(target.z / step) * step;
    this.sun.target.position.set(tx, 0, tz);
    this.sun.position.set(tx + 260, 420, tz + 180);
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }
}
