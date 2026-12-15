import * as THREE from 'three';

/**
 * Monta geometria low-poly não indexada com cores por vértice (normais planas = flat shading).
 * Todas as formas são acumuladas e viram uma única BufferGeometry.
 */
export class GeoBuilder {
  private pos: number[] = [];
  private col: number[] = [];
  private c = new THREE.Color();
  /** transformação aplicada a tudo que for adicionado */
  matrix = new THREE.Matrix4();
  private v = new THREE.Vector3();

  private push(x: number, y: number, z: number): void {
    this.v.set(x, y, z).applyMatrix4(this.matrix);
    this.pos.push(this.v.x, this.v.y, this.v.z);
    this.col.push(this.c.r, this.c.g, this.c.b);
  }

  tri(a: number[], b: number[], c: number[], color: THREE.ColorRepresentation): this {
    this.c.set(color);
    this.push(a[0], a[1], a[2]);
    this.push(b[0], b[1], b[2]);
    this.push(c[0], c[1], c[2]);
    return this;
  }

  /** quadrilátero a-b-c-d em sentido anti-horário visto de fora */
  quad(a: number[], b: number[], c: number[], d: number[], color: THREE.ColorRepresentation): this {
    this.tri(a, b, c, color);
    this.tri(a, c, d, color);
    return this;
  }

  /** caixa com base em y0 (centro x,z) */
  box(
    x: number,
    y0: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    color: THREE.ColorRepresentation,
    topColor?: THREE.ColorRepresentation,
  ): this {
    const x0 = x - sx / 2,
      x1 = x + sx / 2;
    const z0 = z - sz / 2,
      z1 = z + sz / 2;
    const y1 = y0 + sy;
    this.quad([x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], topColor ?? color); // topo
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], color); // +z
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], color); // -z
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], color); // +x
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], color); // -x
    return this;
  }

  /** telhado de duas águas com cumeeira ao longo de X */
  gable(
    x: number,
    y0: number,
    z: number,
    sx: number,
    sz: number,
    h: number,
    color: THREE.ColorRepresentation,
    wall: THREE.ColorRepresentation,
  ): this {
    const x0 = x - sx / 2,
      x1 = x + sx / 2;
    const z0 = z - sz / 2,
      z1 = z + sz / 2;
    const y1 = y0 + h;
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z], [x0, y1, z], color);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z], [x1, y1, z], color);
    this.tri([x1, y0, z1], [x1, y0, z0], [x1, y1, z], wall);
    this.tri([x0, y0, z0], [x0, y0, z1], [x0, y1, z], wall);
    return this;
  }

  /** pirâmide de base quadrada */
  pyramid(x: number, y0: number, z: number, sx: number, sz: number, h: number, color: THREE.ColorRepresentation): this {
    const x0 = x - sx / 2,
      x1 = x + sx / 2;
    const z0 = z - sz / 2,
      z1 = z + sz / 2;
    const top = [x, y0 + h, z];
    this.tri([x0, y0, z1], [x1, y0, z1], top, color);
    this.tri([x1, y0, z1], [x1, y0, z0], top, color);
    this.tri([x1, y0, z0], [x0, y0, z0], top, color);
    this.tri([x0, y0, z0], [x0, y0, z1], top, color);
    return this;
  }

  /** cilindro/tronco de cone low-poly */
  cylinder(
    x: number,
    y0: number,
    z: number,
    r0: number,
    r1: number,
    h: number,
    seg: number,
    color: THREE.ColorRepresentation,
    cap = true,
  ): this {
    const y1 = y0 + h;
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2;
      const a1 = ((i + 1) / seg) * Math.PI * 2;
      const p00 = [x + Math.sin(a0) * r0, y0, z + Math.cos(a0) * r0];
      const p01 = [x + Math.sin(a1) * r0, y0, z + Math.cos(a1) * r0];
      const p10 = [x + Math.sin(a0) * r1, y1, z + Math.cos(a0) * r1];
      const p11 = [x + Math.sin(a1) * r1, y1, z + Math.cos(a1) * r1];
      this.quad(p00, p01, p11, p10, color);
      if (cap && r1 > 0) this.tri([x, y1, z], p10, p11, color);
    }
    return this;
  }

  /** icosaedro low-poly (copas de árvore) */
  blob(x: number, y: number, z: number, r: number, color: THREE.ColorRepresentation, detail = 0): this {
    const ico = new THREE.IcosahedronGeometry(r, detail);
    const g = ico.index ? ico.toNonIndexed() : ico;
    const p = g.getAttribute('position');
    this.c.set(color);
    for (let i = 0; i < p.count; i++) this.push(p.getX(i) + x, p.getY(i) + y, p.getZ(i) + z);
    g.dispose();
    return this;
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}
