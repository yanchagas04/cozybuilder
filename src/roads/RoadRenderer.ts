import * as THREE from 'three';
import { type Curve, type Sampled, type V2, perp, pointAt, sampleCurve, tAtLength, tangentAt } from '../math/bezier';
import { GeoBuilder } from '../render/GeoBuilder';
import { MAT, PALETTE } from '../render/materials';
import { ROAD_TYPES, type RoadGraph, type RoadSeg, type RoadType } from './RoadGraph';

const Y_ASPHALT = 0.05;
const Y_CAP = 0.07;
const Y_WALK = 0.2;
const WALK = 1.6;

interface Frame {
  p: V2;
  n: V2;
}

/** Pontos ao longo da curva entre os comprimentos s0 e s1 (com normais). */
function frames(cu: Curve, s: Sampled, s0: number, s1: number): Frame[] {
  const out: Frame[] = [];
  const at = (d: number) => {
    const t = tAtLength(s, d);
    out.push({ p: pointAt(cu, t), n: perp(tangentAt(cu, t)) });
  };
  at(s0);
  for (let i = 0; i < s.acc.length; i++) if (s.acc[i] > s0 + 0.05 && s.acc[i] < s1 - 0.05) at(s.acc[i]);
  at(s1);
  return out;
}

/** Faixa entre os deslocamentos laterais o0 e o1 (o0 < o1), na altura y. Opcionalmente com laterais (meio-fio). */
function strip(gb: GeoBuilder, fr: Frame[], o0: number, o1: number, y: number, color: number, sides = false, sideColor = color): void {
  for (let i = 0; i < fr.length - 1; i++) {
    const A = fr[i];
    const B = fr[i + 1];
    const a0 = [A.p.x + A.n.x * o0, y, A.p.z + A.n.z * o0];
    const a1 = [A.p.x + A.n.x * o1, y, A.p.z + A.n.z * o1];
    const b0 = [B.p.x + B.n.x * o0, y, B.p.z + B.n.z * o0];
    const b1 = [B.p.x + B.n.x * o1, y, B.p.z + B.n.z * o1];
    gb.quad(a0, a1, b1, b0, color);
    if (sides) {
      gb.quad([b0[0], 0, b0[2]], [a0[0], 0, a0[2]], a0, b0, sideColor);
      gb.quad([a1[0], 0, a1[2]], [b1[0], 0, b1[2]], b1, a1, sideColor);
    }
  }
}

function dashes(gb: GeoBuilder, cu: Curve, s: Sampled, s0: number, s1: number, off: number, color: number, y: number): void {
  const dash = 3;
  const gap = 3;
  for (let d = s0 + gap / 2; d + dash <= s1; d += dash + gap) {
    strip(gb, frames(cu, s, d, d + dash), off - 0.12, off + 0.12, y, color);
  }
}

/** Gera a geometria de uma estrada. trimA/trimB: recuo (m) de calçadas e faixas nas pontas com cruzamento. */
export function buildRoadGeometry(cu: Curve, type: RoadType, trimA: number, trimB: number): THREE.BufferGeometry {
  const gb = new GeoBuilder();
  const s = sampleCurve(cu, 2);
  const hw = ROAD_TYPES[type].width / 2;
  const L = s.length;
  const all = frames(cu, s, 0, L);
  strip(gb, all, -hw, hw, Y_ASPHALT, PALETTE.asphalt);
  const s0 = Math.min(trimA, L / 2);
  const s1 = Math.max(L - trimB, L / 2);
  if (s1 - s0 > 0.5) {
    const tr = frames(cu, s, s0, s1);
    strip(gb, tr, hw - WALK, hw, Y_WALK, PALETTE.sidewalk, true, 0x9b978f);
    strip(gb, tr, -hw, -hw + WALK, Y_WALK, PALETTE.sidewalk, true, 0x9b978f);
    if (type === 'avenue') {
      strip(gb, tr, -0.8, 0.8, Y_WALK, 0x7cb35b, true, 0x9b978f);
      dashes(gb, cu, s, s0, s1, (hw - WALK + 0.8) / 2, PALETTE.lineWhite, Y_ASPHALT + 0.01);
      dashes(gb, cu, s, s0, s1, -(hw - WALK + 0.8) / 2, PALETTE.lineWhite, Y_ASPHALT + 0.01);
    } else {
      dashes(gb, cu, s, s0, s1, 0, PALETTE.lineYellow, Y_ASPHALT + 0.01);
    }
  }
  return gb.build();
}

export function buildCapGeometry(p: V2, r: number): THREE.BufferGeometry {
  const gb = new GeoBuilder();
  const n = 16;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2;
    const a1 = ((i + 1) / n) * Math.PI * 2;
    gb.tri(
      [p.x, Y_CAP, p.z],
      [p.x + Math.sin(a0) * r, Y_CAP, p.z + Math.cos(a0) * r],
      [p.x + Math.sin(a1) * r, Y_CAP, p.z + Math.cos(a1) * r],
      PALETTE.asphalt,
    );
  }
  return gb.build();
}

/** Mantém meshes de estradas/cruzamentos sincronizados com o grafo (reconstrói só o que mudou). */
export class RoadRenderer {
  group = new THREE.Group();
  private segMeshes = new Map<number, { key: string; mesh: THREE.Mesh }>();
  private capMeshes = new Map<number, { key: string; mesh: THREE.Mesh }>();

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
  }

  private nodeRadius(graph: RoadGraph, id: number): number {
    let r = 0;
    for (const sid of graph.nodes.get(id)!.segs) r = Math.max(r, graph.halfWidth(graph.segs.get(sid)!));
    return r;
  }

  private trim(graph: RoadGraph, nodeId: number): number {
    const n = graph.nodes.get(nodeId)!;
    return n.segs.size >= 3 ? this.nodeRadius(graph, nodeId) + 1.5 : 0;
  }

  sync(graph: RoadGraph): void {
    for (const [id, e] of this.segMeshes) {
      if (!graph.segs.has(id)) {
        this.group.remove(e.mesh);
        e.mesh.geometry.dispose();
        this.segMeshes.delete(id);
      }
    }
    for (const seg of graph.segs.values()) {
      const ta = this.trim(graph, seg.a);
      const tb = this.trim(graph, seg.b);
      const key = `${ta.toFixed(1)}|${tb.toFixed(1)}`;
      const e = this.segMeshes.get(seg.id);
      if (e && e.key === key) continue;
      if (e) {
        this.group.remove(e.mesh);
        e.mesh.geometry.dispose();
      }
      const mesh = new THREE.Mesh(buildRoadGeometry(graph.curveOf(seg), seg.type, ta, tb), MAT.vertex);
      mesh.receiveShadow = true;
      mesh.userData.segId = seg.id;
      this.group.add(mesh);
      this.segMeshes.set(seg.id, { key, mesh });
    }
    for (const [id, e] of this.capMeshes) {
      if (!graph.nodes.has(id)) {
        this.group.remove(e.mesh);
        e.mesh.geometry.dispose();
        this.capMeshes.delete(id);
      }
    }
    for (const n of graph.nodes.values()) {
      const r = this.nodeRadius(graph, n.id) + (n.segs.size >= 3 ? 1.5 : 0);
      const key = `${r}|${n.segs.size}`;
      const e = this.capMeshes.get(n.id);
      if (e && e.key === key) continue;
      if (e) {
        this.group.remove(e.mesh);
        e.mesh.geometry.dispose();
      }
      const mesh = new THREE.Mesh(buildCapGeometry({ x: n.x, z: n.z }, r), MAT.vertex);
      mesh.receiveShadow = true;
      this.group.add(mesh);
      this.capMeshes.set(n.id, { key, mesh });
    }
  }

  meshOf(segId: number): THREE.Mesh | undefined {
    return this.segMeshes.get(segId)?.mesh;
  }

  /** destaca (vermelho) uma estrada, usado pela ferramenta de demolição */
  highlight(seg: RoadSeg | null): void {
    for (const [id, e] of this.segMeshes) e.mesh.material = seg && id === seg.id ? MAT.highlight : MAT.vertex;
  }
}
