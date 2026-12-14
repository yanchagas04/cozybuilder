import type { Game, SaveData } from './Game';

const KEY = 'cozybuilder-save';

export interface CameraState {
  x: number;
  z: number;
  distance: number;
  yaw: number;
  pitch: number;
}

export function hasSave(): boolean {
  return !!localStorage.getItem(KEY);
}

export function saveGame(game: Game, camera: CameraState): void {
  const data = game.serialize();
  data.camera = camera;
  localStorage.setItem(KEY, JSON.stringify(data));
}

export function readSave(): SaveData | null {
  const raw = localStorage.getItem(KEY);
  if (!raw) return null;
  return parseSave(raw);
}

export function parseSave(raw: string): SaveData | null {
  try {
    const d = JSON.parse(raw) as SaveData;
    // v1 é migrada em `Game.load`
    if ((d.v !== 1 && d.v !== 2) || !d.graph || !Array.isArray(d.buildings)) return null;
    return d;
  } catch {
    return null;
  }
}

export function exportSave(game: Game, camera: CameraState): void {
  const data = game.serialize();
  data.camera = camera;
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `cozybuilder-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function pickSaveFile(): Promise<SaveData | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return resolve(null);
      resolve(parseSave(await f.text()));
    };
    input.click();
  });
}
