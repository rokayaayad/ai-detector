import { createWorker } from "tesseract.js";
import type { Box, Word } from "./layout";

const overlap = (a: Box, b: Box) => {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? (w * h) / Math.min(a.w * a.h, b.w * b.h) : 0;
};

/** Combines passes: a later line replaces the words it covers when it was read with more confidence. */
export function mergePasses(passes: Word[][][]): Word[][] {
  const good = (line: Word[]) => line.filter((w) => /[\p{L}\p{N}]/u.test(w.text));
  // Weighted by length, so a confident stray letter cannot outrank a full word.
  const worth = (words: Word[]) => words.reduce((sum, w) => sum + (w.confidence > 60 ? w.text.length ** 1.5 * (w.confidence / 100) : 0), 0);
  let merged: Word[][] = [];
  for (const pass of passes)
    for (const raw of pass) {
      const line = good(raw).filter((w) => w.confidence > 40);
      if (!line.length) continue;
      const covered = merged.flat().filter((w) => line.some((n) => overlap(w.box, n.box) > 0.35));
      if (covered.length && worth(line) <= worth(covered) * 1.05) continue;
      merged = merged.map((l) => l.filter((w) => !covered.includes(w))).filter((l) => l.length);
      merged.push(line);
    }
  // Same word, two readings: "fitness" at 95 beats "fithess" at 80.
  const all = passes.flat(2);
  const twin = (a: Word, b: Word) => overlap(a.box, b.box) > 0.7 && Math.abs(a.box.w - b.box.w) < a.box.w * 0.12 && a.text.length === b.text.length;
  return merged.map((line) => line.map((w) => all.filter((o) => twin(w, o)).reduce((best, o) => (o.confidence > best.confidence ? { ...o, box: w.box } : best), w)));
}

/** Dark text on white, whatever the colors were: each pixel becomes its distance from the local background. */
function flatten(source: HTMLCanvasElement): HTMLCanvasElement {
  const out = document.createElement("canvas");
  out.width = source.width;
  out.height = source.height;
  const ctx = out.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(source, 0, 0, out.width, out.height);
  const image = ctx.getImageData(0, 0, out.width, out.height);
  const px = image.data;
  const { width, height } = out;
  // The most common color in a tile is its background. Text covers less of a tile than what is behind it.
  const tile = Math.max(12, Math.round(width / 48));
  const cols = Math.ceil(width / tile);
  const rows = Math.ceil(height / tile);
  const base = new Float32Array(cols * rows * 3);
  for (let ty = 0; ty < rows; ty++)
    for (let tx = 0; tx < cols; tx++) {
      const bins = new Map<number, number[]>();
      for (let y = ty * tile; y < Math.min(height, (ty + 1) * tile); y += 2)
        for (let x = tx * tile; x < Math.min(width, (tx + 1) * tile); x += 2) {
          const i = (y * width + x) * 4;
          const key = ((px[i] >> 5) << 6) | ((px[i + 1] >> 5) << 3) | (px[i + 2] >> 5);
          const bin = bins.get(key) ?? [0, 0, 0, 0];
          bin[0]++;
          for (let c = 0; c < 3; c++) bin[c + 1] += px[i + c];
          bins.set(key, bin);
        }
      const top = [...bins.values()].sort((a, b) => b[0] - a[0])[0];
      for (let c = 0; c < 3; c++) base[(ty * cols + tx) * 3 + c] = top[c + 1] / top[0];
    }
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const t = (Math.floor(y / tile) * cols + Math.floor(x / tile)) * 3;
      const d = Math.max(Math.abs(px[i] - base[t]), Math.abs(px[i + 1] - base[t + 1]), Math.abs(px[i + 2] - base[t + 2]));
      const v = 255 - Math.min(255, Math.max(0, d - 24) * 1.8);
      px[i] = px[i + 1] = px[i + 2] = v;
    }
  ctx.putImageData(image, 0, 0);
  return out;
}

function shrink(source: HTMLCanvasElement, scale: number): HTMLCanvasElement {
  const out = document.createElement("canvas");
  out.width = Math.round(source.width * scale);
  out.height = Math.round(source.height * scale);
  out.getContext("2d")!.drawImage(source, 0, 0, out.width, out.height);
  return out;
}

/** Reads text in the browser with a self-hosted model. The image is never uploaded. */
export async function readText(canvas: HTMLCanvasElement, onProgress: (share: number) => void): Promise<Word[][]> {
  const base = `${location.origin}/ocr`;
  // Headlines are read best small, twice for a second opinion. Body text is read large, and light text on color after flattening.
  const passes = [
    { image: () => canvas, scale: 1 },
    { image: () => shrink(canvas, 0.4), scale: 0.4 },
    { image: () => flatten(canvas), scale: 1 },
    { image: () => shrink(canvas, 0.55), scale: 0.55 },
  ];
  const progress = passes.map(() => 0);
  // Two workers halve the wait. More would strain phones, since each holds its own model.
  const read: Word[][][] = [];
  const run = async (lane: number[]) => {
    let at = lane[0];
    const worker = await createWorker("eng", 1, {
      workerPath: `${base}/worker.min.js`,
      corePath: base,
      langPath: base,
      logger: (m) => {
        if (m.status !== "recognizing text") return;
        progress[at] = m.progress;
        onProgress(progress.reduce((a, b) => a + b, 0) / passes.length);
      },
    });
    try {
      for (at of lane) {
        const { image, scale } = passes[at];
        const { data } = await worker.recognize(image(), {}, { blocks: true });
        const lines = (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines));
        read[at] = lines.map((line) =>
          line.words.map(({ text, confidence, bbox }) => ({ text, confidence, box: { x: bbox.x0 / scale, y: bbox.y0 / scale, w: (bbox.x1 - bbox.x0) / scale, h: (bbox.y1 - bbox.y0) / scale } })),
        );
      }
    } finally {
      await worker.terminate();
    }
  };
  await Promise.all([run([0, 3]), run([2, 1])]);
  return mergePasses(read);
}
