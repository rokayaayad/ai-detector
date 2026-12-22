import { type Color, isPurple, readColor } from "../engine/color";
import type { Box, Segment } from "./layout";

export interface Pixels { data: Uint8ClampedArray; width: number; height: number }

const hex = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
const at = (p: Pixels, x: number, y: number): [number, number, number] => {
  const i = (Math.min(p.height - 1, Math.max(0, Math.round(y))) * p.width + Math.min(p.width - 1, Math.max(0, Math.round(x)))) * 4;
  return [p.data[i], p.data[i + 1], p.data[i + 2]];
};
const gap = (a: number[], b: number[]) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);

export interface PurpleRegion { box: Box; gradient: boolean; from: string; to: string; share: number }

/** Connected areas of purple, and whether each one blends or is flat. */
export function purpleRegions(p: Pixels): PurpleRegion[] {
  const cell = Math.max(4, Math.round(p.width / 120));
  const cols = Math.floor(p.width / cell);
  const rows = Math.floor(p.height / cell);
  const colors: (Color | null)[] = [];
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      const c = readColor(hex(...at(p, (x + 0.5) * cell, (y + 0.5) * cell)))!;
      colors.push(isPurple(c) ? c : null);
    }
  const seen = new Uint8Array(colors.length);
  const out: PurpleRegion[] = [];
  for (let start = 0; start < colors.length; start++) {
    if (seen[start] || !colors[start]) continue;
    const stack = [start];
    const members: number[] = [];
    seen[start] = 1;
    while (stack.length) {
      const i = stack.pop()!;
      members.push(i);
      const x = i % cols;
      for (const j of [x > 0 ? i - 1 : -1, x < cols - 1 ? i + 1 : -1, i - cols, i + cols]) {
        if (j < 0 || j >= colors.length || seen[j] || !colors[j]) continue;
        seen[j] = 1;
        stack.push(j);
      }
    }
    const share = members.length / colors.length;
    if (members.length < 6) continue;
    const xs = members.map((i) => i % cols);
    const ys = members.map((i) => Math.floor(i / cols));
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    // Compare the averages of opposite ends, so antialiased text does not read as a blend.
    const end = (pick: (i: number) => boolean) => {
      const list = members.filter(pick).map((i) => colors[i]!).sort((a, b) => a.l - b.l);
      return list[Math.floor(list.length / 2)];
    };
    const ends: [Color | undefined, Color | undefined][] = [
      [end((i) => i % cols <= x0 + (x1 - x0) * 0.2), end((i) => i % cols >= x1 - (x1 - x0) * 0.2)],
      [end((i) => Math.floor(i / cols) <= y0 + (y1 - y0) * 0.2), end((i) => Math.floor(i / cols) >= y1 - (y1 - y0) * 0.2)],
    ];
    const distance = ([a, b]: (typeof ends)[number]) => (a && b ? Math.abs(a.h - b.h) / 60 + Math.abs(a.l - b.l) + Math.abs(a.c - b.c) : 0);
    const best = ends.sort((a, b) => distance(b) - distance(a))[0];
    out.push({ box: { x: x0 * cell, y: y0 * cell, w: (x1 - x0 + 1) * cell, h: (y1 - y0 + 1) * cell }, gradient: distance(best) > 0.12 && members.length >= 10, from: best[0]?.hex ?? "", to: best[1]?.hex ?? "", share });
  }
  return out.sort((a, b) => b.share - a.share);
}

/** Text sitting inside a small filled or outlined box is a button or badge. */
export function isControl(p: Pixels, s: Segment): boolean {
  const { x, y, w, h } = s.box;
  if (s.text.length > 32) return false;
  const edge = (sx: number, sy: number, dx: number, dy: number, limit: number) => {
    let last = at(p, sx, sy);
    for (let i = 1; i <= limit; i++) {
      const px = sx + dx * i;
      const py = sy + dy * i;
      if (px < 0 || py < 0 || px >= p.width || py >= p.height) return -1;
      const next = at(p, px, py);
      if (gap(last, next) > 36) return i;
      last = next;
    }
    return -1;
  };
  const pad = Math.max(2, h * 0.15);
  const midY = y + h / 2;
  const left = edge(x - pad, midY, -1, 0, h * 4.5);
  const right = edge(x + w + pad, midY, 1, 0, h * 5.5);
  if (left < 0 || right < 0) return false;
  const up = edge(x + w / 2, y - pad, 0, -1, h * 2.2);
  const down = edge(x + w / 2, y + h + pad, 0, 1, h * 2.2);
  return up > 0 && down > 0 && Math.abs(up - down) < h * 0.8;
}
