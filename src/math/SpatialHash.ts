/** Hash espacial simples em grade para consultas por raio no plano XZ. */
export class SpatialHash<T> {
  private map = new Map<number, T[]>();
  constructor(private cell: number) {}

  private key(ix: number, iz: number): number {
    return (ix + 4096) * 8192 + (iz + 4096);
  }

  insert(x: number, z: number, item: T): void {
    const k = this.key(Math.floor(x / this.cell), Math.floor(z / this.cell));
    let arr = this.map.get(k);
    if (!arr) this.map.set(k, (arr = []));
    arr.push(item);
  }

  query(x: number, z: number, r: number, out: T[] = []): T[] {
    const x0 = Math.floor((x - r) / this.cell);
    const x1 = Math.floor((x + r) / this.cell);
    const z0 = Math.floor((z - r) / this.cell);
    const z1 = Math.floor((z + r) / this.cell);
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const arr = this.map.get(this.key(ix, iz));
        if (arr) for (const it of arr) out.push(it);
      }
    }
    return out;
  }

  clear(): void {
    this.map.clear();
  }
}
