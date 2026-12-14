import * as THREE from 'three';
import './ui/styles.css';
import { Game } from './core/Game';
import { type CameraState, exportSave, pickSaveFile, readSave, saveGame } from './core/SaveSystem';
import { initialLanguage, setLanguage, t } from './i18n/i18n';
import type { V2 } from './math/bezier';
import { CameraController } from './render/CameraController';
import { SceneManager } from './render/SceneManager';
import type { OverlayKind } from './render/OverlayRenderer';
import { createTerrain } from './render/Terrain';
import { BulldozeTool, InspectTool } from './tools/BulldozeTool';
import { PipeTool } from './tools/PipeTool';
import { PoleTool } from './tools/PoleTool';
import { RoadTool } from './tools/RoadTool';
import { ServiceTool } from './tools/ServiceTool';
import type { Tool, ToolContext } from './tools/Tool';
import { ZoneTool } from './tools/ZoneTool';
import { UI } from './ui/UI';

const app = document.getElementById('app')!;
const sm = new SceneManager(app);
const canvas = sm.renderer.domElement;
createTerrain(sm.scene);
const game = new Game(sm.scene);
const cam = new CameraController(sm.camera, canvas);

// ---------------------------------------------------------------- entrada
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const hit = new THREE.Vector3();
let mouse = { x: 0, y: 0, inside: false };

function groundPoint(): V2 | null {
  ndc.set((mouse.x / window.innerWidth) * 2 - 1, -(mouse.y / window.innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, sm.camera);
  return ray.ray.intersectPlane(ground, hit) ? { x: hit.x, z: hit.z } : null;
}

const ui = new UI(game, {
  road: (type, mode) => setTool(new RoadTool(ctx, type, mode)),
  zone: (z) => setTool(new ZoneTool(ctx, z)),
  service: (k) => setTool(new ServiceTool(ctx, k)),
  poles: () => setTool(new PoleTool(ctx)),
  pipes: () => setTool(new PipeTool(ctx)),
  bulldoze: (pipesOnly) => setTool(new BulldozeTool(ctx, pipesOnly)),
  layer: (kind) => {
    layer = kind;
    applyViews();
  },
  inspect: () => setTool(new InspectTool(ctx)),
  save: () => {
    saveGame(game, cameraState());
    game.toast('saved');
  },
  load: () => {
    const s = readSave();
    if (!s) return game.toast('noSave', undefined, 'error');
    loadData(s);
  },
  exportFile: () => exportSave(game, cameraState()),
  importFile: async () => {
    const s = await pickSaveFile();
    if (!s) return game.toast('importError', undefined, 'error');
    loadData(s);
  },
  newGame: (difficulty) => {
    game.reset(difficulty);
    ui.closePanel();
    ui.openCategory(null);
    ui.refresh();
  },
});

const ctx: ToolContext = {
  game,
  scene: sm.scene,
  ray,
  tooltip: (text, bad) => ui.tooltip(text, bad, mouse.x, mouse.y),
  select: (id) => ui.select(id),
};

let tool: Tool = new InspectTool(ctx);
/** mapa de calor escolhido pelo jogador (o da ferramenta tem prioridade) */
let layer: OverlayKind | null = null;

function applyViews(): void {
  game.overlayView.kind = tool.overlay ?? layer;
  game.networkView.underground = !!tool.underground;
}

function setTool(next: Tool): void {
  tool.deactivate?.();
  ui.tooltip(null);
  tool = next;
  tool.activate?.();
  game.setGridVisible(tool.showGrid);
  applyViews();
  ui.setHint(tool.hint);
  const p = groundPoint();
  if (p && mouse.inside) tool.move(p, new PointerEvent('pointermove'));
}

function cameraState(): CameraState {
  return { x: cam.target.x, z: cam.target.z, distance: cam.distance, yaw: cam.yaw, pitch: cam.pitch };
}

function loadData(s: NonNullable<ReturnType<typeof readSave>>): void {
  game.load(s);
  if (s.camera) {
    cam.target.set(s.camera.x, 0, s.camera.z);
    cam.distance = s.camera.distance;
    cam.yaw = s.camera.yaw;
    cam.pitch = s.camera.pitch;
  }
  ui.select(null);
  ui.openCategory(null);
  game.toast('loaded');
}

canvas.addEventListener('pointermove', (e) => {
  mouse = { x: e.clientX, y: e.clientY, inside: true };
  const p = groundPoint();
  if (p) tool.move(p, e);
});
canvas.addEventListener('pointerleave', () => {
  mouse.inside = false;
  ui.tooltip(null);
});
canvas.addEventListener('pointerdown', (e) => {
  mouse = { x: e.clientX, y: e.clientY, inside: true };
  const p = groundPoint();
  if (e.button === 0 && p) {
    canvas.setPointerCapture(e.pointerId);
    tool.down?.(p, e);
  }
});
canvas.addEventListener('pointerup', (e) => {
  const p = groundPoint() ?? { x: 0, z: 0 };
  if (e.button === 0) tool.up?.(p, e);
  // clique direito sem arrastar = cancelar
  if (e.button === 2 && !cam.rightDragged) cancel();
});

function cancel(): void {
  if (tool.cancel?.()) return;
  if (!(tool instanceof InspectTool)) ui.openCategory(null);
  else ui.select(null);
}

window.addEventListener('keydown', (e) => {
  const tag = (e.target as HTMLElement).tagName;
  if (tag === 'INPUT' || tag === 'SELECT') return;
  if (e.key === 'Escape') cancel();
  else if (e.key === ' ') {
    e.preventDefault();
    ui.setSpeed(game.speed === 0 ? 1 : 0);
  } else if (e.key === '1' || e.key === '2' || e.key === '3') ui.setSpeed(Number(e.key));
  else if (e.key === 'Delete' || e.key.toLowerCase() === 'b') ui.openCategory('bulldoze');
  else tool.key?.(e);
});

// ---------------------------------------------------------------- loop
let last = performance.now();
let uiTimer = 0;
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  cam.update(dt);
  game.update(dt);
  sm.followSun(cam.target, cam.distance);
  sm.render();
  uiTimer += dt;
  if (uiTimer > 0.25) {
    uiTimer = 0;
    ui.refresh();
  }
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- início
(async () => {
  const lang = initialLanguage();
  const res = await setLanguage(lang).catch(() => ({ ok: false }));
  if (!res.ok) await setLanguage('en');
  const save = readSave();
  if (save) loadData(save);
  else {
    ui.toast(t('welcome'));
    ui.showNewGame();
  }
  setTool(tool);
  requestAnimationFrame(frame);
})();

// acesso de depuração no console durante o desenvolvimento
if (import.meta.env.DEV) Object.assign(window, { cozy: { game, cam, sm, THREE } });
