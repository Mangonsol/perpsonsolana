// Squarified treemap, ported as-is from layout() in design/Main.dc.html.
// Items must be sorted by value, largest first. Coordinates are in the caller's units.

export interface Rect { x: number; y: number; w: number; h: number }
type Node<T> = T & { v: number; a: number } & Rect;

export function layout<T extends { v: number }>(all: T[], x: number, y: number, w: number, h: number): (T & Rect)[] {
  // Zero-size items have no area to draw and would divide by zero in worst().
  const items = all.filter((i) => Number.isFinite(i.v) && i.v > 0);
  const total = items.reduce((s, i) => s + i.v, 0);
  if (!items.length || total <= 0 || w <= 0 || h <= 0) return [];
  const scale = (w * h) / total;
  const out: Node<T>[] = [];
  let row: Node<T>[] = [];
  let rx = x, ry = y, rw = w, rh = h;
  const nodes = items.map((i) => ({ ...i, a: i.v * scale, x: 0, y: 0, w: 0, h: 0 }) as Node<T>);

  const worst = (r: Node<T>[], side: number) => {
    let s = 0, mx = 0, mn = Infinity;
    for (const n of r) { s += n.a; mx = Math.max(mx, n.a); mn = Math.min(mn, n.a); }
    return Math.max((side * side * mx) / (s * s), (s * s) / (side * side * mn));
  };
  const place = (r: Node<T>[]) => {
    const s = r.reduce((q, n) => q + n.a, 0);
    if (rw >= rh) {
      const cw = s / rh; let cy = ry;
      for (const n of r) { const nh = n.a / cw; n.x = rx; n.y = cy; n.w = cw; n.h = nh; out.push(n); cy += nh; }
      rx += cw; rw -= cw;
    } else {
      const ch = s / rw; let cx = rx;
      for (const n of r) { const nw = n.a / ch; n.x = cx; n.y = ry; n.w = nw; n.h = ch; out.push(n); cx += nw; }
      ry += ch; rh -= ch;
    }
  };

  let i = 0;
  while (i < nodes.length) {
    const side = Math.min(rw, rh);
    if (!row.length || worst([...row, nodes[i]], side) <= worst(row, side)) { row.push(nodes[i]); i++; }
    else { place(row); row = []; }
  }
  if (row.length) place(row);
  return out;
}
