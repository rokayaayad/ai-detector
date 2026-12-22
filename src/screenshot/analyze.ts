import { findClaim, findHype, findMock, isGenericHeadline, isGreeting } from "../engine/copy";
import { type Direction, type World, suggestDirection } from "../engine/direction";
import { type Audit, type Hit, type SignId, score } from "../engine/signs";
import { parseSource } from "../engine/source";
import { type Block, type Box, type Segment, rebuildHtml, toBlocks, toRows, toSegments } from "./layout";
import { readText } from "./ocr";
import { type Pixels, isControl, purpleRegions } from "./pixels";

export interface ShotReport {
  audit: Audit;
  image: { url: string; width: number; height: number };
  html: string;
  direction: Direction;
  ranked: World[];
  notes: string[];
}

export function auditShot(pixels: Pixels, segments: Segment[], blocks: Block[]): Audit {
  const hits = new Map<SignId, Hit[]>();
  const add = (sign: SignId, where: string, what: string, box: Box) => hits.set(sign, [...(hits.get(sign) ?? []), { where, what, ids: [], box }]);
  const percent = (n: number) => (n < 0.01 ? "under 1%" : `${Math.round(n * 100)}%`);

  for (const r of purpleRegions(pixels).slice(0, 8)) {
    if (r.gradient) add("purple-gradient", `${percent(r.share)} of the image`, `${r.from} to ${r.to}`, r.box);
    else add("purple-accent", `${percent(r.share)} of the image`, r.from, r.box);
  }

  const headline = [...blocks].filter((b) => !b.control).sort((a, b) => b.height - a.height)[0];
  for (const b of blocks) {
    const where = b === headline ? "largest text" : b.control ? "button" : "text";
    const short = b.text.length > 60 ? `${b.text.slice(0, 59)}…` : b.text;
    const hype = findHype(b.text);
    if (hype.length) add("hype", where, hype.join(", "), b.box);
    if (/!(?=\s|$)/.test(b.text)) add("exclaim", where, short, b.box);
    const claim = findClaim(b.text);
    if (claim) add("claim", where, claim, b.box);
    const mock = findMock(b.text);
    if (mock) add("mock", where, mock, b.box);
    if (b === headline) {
      if (isGreeting(b.text)) add("greeting", where, short, b.box);
      else if (isGenericHeadline(b.text)) add("generic-headline", where, short, b.box);
    }
    const major = b.text.split(/\s+/).filter((w) => /^[A-Za-z]{4,}/.test(w));
    if (!b.control && b.height > pixels.width / 60 && major.length >= 3 && major.every((w) => /^[A-Z][a-z]/.test(w))) add("title-case", where, short, b.box);
  }
  for (const s of segments) {
    const letters = s.text.replace(/[^A-Za-z]/g, "");
    if (letters.length >= 5 && s.text === s.text.toUpperCase() && s.box.w / (s.text.length * s.box.h) > 0.85) add("tracked-caps", "label", s.text, s.box);
  }

  const middle = pixels.width / 2;
  const wide = segments.filter((s) => !s.control && s.box.w > pixels.width * 0.12 && s.box.y < pixels.height * 0.8);
  const centered = wide.filter((s) => Math.abs(s.box.x + s.box.w / 2 - middle) < pixels.width * 0.015);
  if (centered.length >= 3 && new Set(centered.map((s) => Math.round(s.box.x / 10))).size >= 3) {
    const x = Math.min(...centered.map((s) => s.box.x));
    const y = Math.min(...centered.map((s) => s.box.y));
    add("centered", "text column", `${centered.length} lines centered on the page`, { x, y, w: Math.max(...centered.map((s) => s.box.x + s.box.w)) - x, h: Math.max(...centered.map((s) => s.box.y + s.box.h)) - y });
  }

  const rows = toRows(blocks).map((r) => ({ top: Math.min(...r.map((b) => b.box.y)), bottom: Math.max(...r.map((b) => b.box.y + b.box.h)) }));
  const gaps = rows.slice(1).map((r, i) => Math.round(r.top - rows[i].bottom)).filter((g) => g > 6);
  const steps: number[] = [];
  for (const g of [...gaps].sort((a, b) => a - b)) if (!steps.length || g - steps.at(-1)! > 4) steps.push(g);
  // A scale repeats its steps. Six or more gaps that never repeat were typed one at a time.
  if (gaps.length >= 6 && steps.length / gaps.length > 0.8) add("spacing-sprawl", "vertical gaps", `${steps.length} sizes in ${gaps.length} gaps`, { x: 0, y: rows[0].top, w: pixels.width, h: rows.at(-1)!.bottom - rows[0].top });

  return score(hits);
}

export async function analyzeShot(file: Blob, onProgress: (share: number) => void): Promise<ShotReport> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("That file could not be opened as an image. Use a PNG, JPG or WebP screenshot.");
  }
  if (bitmap.width < 200 || bitmap.height < 120) throw new Error("That image is too small to read. Use a screenshot at least 200px wide.");
  // Small text needs about 20px of height to be read well, and very large captures waste time.
  const scale = Math.min(bitmap.width < 1000 ? 2 : bitmap.width < 1700 ? 1.5 : 1, Math.sqrt(16_000_000 / (bitmap.width * bitmap.height)));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  const pixels: Pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const segments = toSegments(await readText(canvas, onProgress));
  for (const s of segments) s.control = isControl(pixels, s);
  const blocks = toBlocks(segments);
  const audit = auditShot(pixels, segments, blocks);
  const html = rebuildHtml(blocks, canvas.width, canvas.height);

  const notes = ["Emoji, motion, font weights and exact spacing cannot be read from an image, so this score covers color, copy and alignment."];
  if (!html) notes.push("No text could be read, so there is nothing to rebuild. Try a sharper screenshot, or paste the page's code.");
  else notes.push("The improved version rebuilds the text that could be read. Photos, charts and icons are not carried over.");
  const { direction, ranked } = suggestDirection(parseSource(html || "<p></p>"));
  return { audit, image: { url: URL.createObjectURL(file), width: canvas.width, height: canvas.height }, html, direction, ranked, notes };
}
