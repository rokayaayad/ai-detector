/** Turns recognised words into the blocks a page is made of. Pure geometry, no canvas. */

export interface Box { x: number; y: number; w: number; h: number }
export interface Word { text: string; confidence: number; box: Box }
export interface Segment { text: string; box: Box; height: number; control?: boolean }
export interface Block { text: string; box: Box; height: number; lines: number; control: boolean }

const union = (a: Box, b: Box): Box => {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};

/** Emoji and icons come back from OCR as stray symbols with low confidence. */
function readable(word: Word): boolean {
  if (!/[\p{L}\p{N}]/u.test(word.text)) return /^[&–—-]$/.test(word.text) && word.confidence > 80;
  if (word.confidence < 50) return false;
  return word.text.length > 1 || /^[aAI\d]$/.test(word.text) || word.confidence > 88;
}

/** One line per recognised row, split where a wide gap means separate items. */
export function toSegments(rows: Word[][]): Segment[] {
  const out: Segment[] = [];
  for (const row of rows) {
    const words = row.filter(readable).sort((a, b) => a.box.x - b.box.x);
    if (!words.length) continue;
    const heights = words.map((w) => w.box.h).sort((a, b) => a - b);
    const height = heights[Math.floor(heights.length / 2)];
    let current: Segment | null = null;
    for (const word of words) {
      if (current && word.box.x - (current.box.x + current.box.w) < height * 1.1) {
        current.text += ` ${word.text}`;
        current.box = union(current.box, word.box);
      } else {
        current = { text: word.text, box: { ...word.box }, height };
        out.push(current);
      }
    }
  }
  // One or two stray characters on their own are almost always an icon or emoji misread as text.
  return out.filter((s) => s.text.length > 2 || /^\d{2}$/.test(s.text));
}

export function toBlocks(segments: Segment[]): Block[] {
  const blocks: Block[] = [];
  for (const s of [...segments].sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x)) {
    const host = !s.control && blocks.find((b) => {
      if (b.control) return false;
      const gap = s.box.y - (b.box.y + b.box.h);
      const ratio = s.height / b.height;
      const left = Math.abs(s.box.x - b.box.x) < s.height * 0.8;
      const center = Math.abs(s.box.x + s.box.w / 2 - (b.box.x + b.box.w / 2)) < s.height;
      return gap > -s.height * 0.4 && gap < s.height * 0.95 && ratio > 0.72 && ratio < 1.38 && (left || center);
    });
    if (host) {
      host.text += ` ${s.text}`;
      host.box = union(host.box, s.box);
      host.lines++;
    } else blocks.push({ text: s.text, box: { ...s.box }, height: s.height, lines: 1, control: !!s.control });
  }
  return blocks;
}

const overlapY = (a: Box, b: Box) => Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > Math.min(a.h, b.h) * 0.4;

export function toRows(blocks: Block[]): Block[][] {
  const rows: Block[][] = [];
  for (const block of [...blocks].sort((a, b) => a.box.y - b.box.y)) {
    const row = rows.at(-1);
    if (row?.some((b) => overlapY(b.box, block.box))) row.push(block);
    else rows.push([block]);
  }
  for (const row of rows) row.sort((a, b) => a.box.x - b.box.x);
  return rows;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Rebuilds the visible text as plain semantic HTML. Images and charts cannot be recovered. */
export function rebuildHtml(blocks: Block[], width: number, height: number): string {
  if (!blocks.length) return "";
  const rows = toRows(blocks);
  const top = blocks.filter((b) => b.box.y < Math.max(height * 0.65, 900) && !b.control);
  const h1 = [...top].sort((a, b) => b.height - a.height)[0] ?? blocks[0];
  const sizes = blocks.filter((b) => !b.control && b !== h1).map((b) => b.height).sort((a, b) => a - b);
  const body = sizes[Math.floor(sizes.length / 2)] ?? h1.height / 2;

  let nav = "";
  if (rows[0].length >= 2 && rows[0].every((b) => b !== h1) && rows[0][0].box.y < height * 0.15) {
    const [logo, ...links] = rows.shift()!;
    nav = `<nav class="nav"><a class="wordmark" href="#">${esc(logo.text)}</a><div class="links">${links.map((l) => `<a href="#">${esc(l.text)}</a>`).join("")}</div></nav>`;
  }

  const hero: string[] = [];
  const sections: string[] = [];
  let actions: string[] = [];
  let primary = true;
  const flush = (into: string[]) => {
    if (!actions.length) return;
    into.push(`<div class="actions">${actions.join("")}</div>`);
    actions = [];
  };
  const action = (b: Block) => {
    actions.push(`<a class="button${primary ? " primary" : ""}" href="#">${esc(b.text)}</a>`);
    primary = false;
  };
  const isHeading = (b: Block) => b.height > body * 1.3 && b.text.length < 90;

  let into = hero;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (row.every((b) => b.control)) {
      row.forEach(action);
      continue;
    }
    flush(into);
    const text = row.filter((b) => !b.control);
    if (text.length >= 2) {
      // Following rows with blocks under the same columns belong to the same grid.
      const columns = text.map((b) => ({ x: b.box.x + b.box.w / 2, left: b.box.x, items: [b] }));
      const reach = width / columns.length / 2.2;
      const nearest = (b: Block) => columns.map((c) => ({ c, d: Math.min(Math.abs(c.left - b.box.x), Math.abs(c.x - (b.box.x + b.box.w / 2))) })).sort((p, q) => p.d - q.d)[0];
      while (i + 1 < rows.length && rows[i + 1].length >= 2 && rows[i + 1].length <= columns.length && rows[i + 1].every((b) => nearest(b).d < reach)) {
        for (const b of rows[++i]) nearest(b).c.items.push(b);
      }
      const cells = columns.map(({ items }) => `<li>${items.map((b, n) => (n === 0 && items.length > 1 ? `<h3>${esc(b.text)}</h3>` : `<p>${esc(b.text)}</p>`)).join("")}</li>`);
      into = sections;
      into.push(`<ul class="grid">${cells.join("")}</ul>`);
      row.filter((b) => b.control).forEach(action);
      continue;
    }
    for (const b of row) {
      if (b.control) action(b);
      else if (b === h1) into.push(`<h1>${esc(b.text)}</h1>`);
      else if (isHeading(b) && blocks.indexOf(b) > blocks.indexOf(h1)) {
        into = sections;
        into.push(`<h2>${esc(b.text)}</h2>`);
      } else into.push(`<p>${esc(b.text)}</p>`);
    }
  }
  flush(into);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(h1.text)}</title>
<style>${REBUILD_CSS}</style>
</head>
<body>
${nav}
<main>
<section class="hero">
${hero.join("\n")}
</section>
${sections.length ? `<section class="content">\n${sections.join("\n")}\n</section>` : ""}
</main>
</body>
</html>`;
}

const REBUILD_CSS = `
* { box-sizing: border-box; margin: 0; }
body { background: #fafafa; color: #333333; line-height: 1.5; font-family: sans-serif; }
a { color: inherit; text-decoration: none; }
.nav, .hero, .content { padding-left: max(24px, calc((100% - 1120px) / 2)); padding-right: max(24px, calc((100% - 1120px) / 2)); }
.nav { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px 24px; padding-top: 16px; padding-bottom: 16px; }
.wordmark { font-size: 17px; font-weight: 600; color: #111111; }
.links { display: flex; flex-wrap: wrap; gap: 24px; font-size: 14px; }
.hero { padding-top: 96px; padding-bottom: 80px; }
h1 { max-width: 20ch; font-size: clamp(38px, 6vw, 64px); line-height: 1.05; color: #111111; }
.hero p { max-width: 36rem; margin-top: 20px; font-size: 18px; }
.actions { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 32px; }
.button { padding: 12px 20px; border: 1px solid #dddddd; border-radius: 8px; background: #ffffff; font-size: 15px; }
.button.primary { border-color: transparent; background: #7c3aed; color: #ffffff; }
.content { padding-top: 64px; padding-bottom: 96px; background: #ffffff; }
h2 { max-width: 28ch; font-size: 32px; line-height: 1.15; color: #111111; }
.content > * + * { margin-top: 24px; }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 32px; padding: 0; list-style: none; }
.grid li { padding-top: 16px; border-top: 1px solid #dddddd; }
h3 { font-size: 18px; color: #111111; }
.grid p { margin-top: 8px; }
`;
