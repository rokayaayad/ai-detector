import postcss from "postcss";
import { type Color, contrast, readColor } from "./color";
import type { Tokens } from "./direction";
import { previewHtml } from "./preview";
import { STAMP, type Source } from "./source";

/**
 * Last step of the method: render the result and check it. Recoloring works on rules, so text can
 * land on a surface its rule never knew about. Measure real contrast and fix what fails.
 */
export async function fixContrast(source: Source, tokens: Tokens): Promise<number> {
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-same-origin");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.style.cssText = "position:fixed;left:-9999px;top:0;width:1280px;height:900px;visibility:hidden;border:0";
  document.body.append(frame);
  try {
    const html = await previewHtml(source);
    await new Promise<void>((done) => {
      // Slow remote images must not hold the result back.
      const timer = setTimeout(done, 4000);
      frame.onload = () => {
        clearTimeout(timer);
        done();
      };
      frame.srcdoc = html;
    });
    const view = frame.contentWindow;
    const doc = frame.contentDocument;
    if (!view || !doc?.body) return 0;

    const failing: { id: string; dark: boolean }[] = [];
    for (const el of doc.body.querySelectorAll<HTMLElement>(`[${STAMP}]`)) {
      // Line icons take the text color, so they are checked with it.
      const text = [...el.childNodes].some((n) => (n.nodeType === 3 && n.textContent!.trim()) || /^svg$/i.test(n.nodeName));
      if (!text || !el.getClientRects().length) continue;
      const style = view.getComputedStyle(el);
      if (style.visibility === "hidden" || Number(style.opacity) === 0) continue;
      const bg = backdrop(el, view);
      if (!bg) continue;
      const fg = readColor(style.color);
      if (!fg) continue;
      const large = Number.parseFloat(style.fontSize) >= 24;
      if (contrast(blend(fg, bg), bg) < (large ? 3 : 4.5)) failing.push({ id: el.getAttribute(STAMP)!, dark: (readColor(bg)?.l ?? 1) < 0.62 });
    }
    if (!failing.length) return 0;

    for (const { id, dark } of failing) source.doc.querySelector(`[${STAMP}="${id}"]`)?.classList.add(dark ? "u-on-dark" : "u-on-light");
    const used = [failing.some((f) => f.dark) && `.u-on-dark { color: ${tokens.onNight} !important; }`, failing.some((f) => !f.dark) && `.u-on-light { color: ${tokens.ink} !important; }`].filter(Boolean).join("\n");
    const el = source.doc.createElement("style");
    el.setAttribute("data-unslop", "contrast");
    el.textContent = `\n/* Text that would have been too faint on its new surface */\n${used}\n`;
    source.doc.head.append(el);
    source.sheets.push({ root: postcss.parse(used), el });
    return failing.length;
  } finally {
    frame.remove();
  }
}

const channels = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
function blend(fg: Color, bg: string): string {
  if (fg.a >= 1) return fg.hex;
  const under = channels(bg);
  return `#${channels(fg.hex).map((v, i) => Math.round(v * fg.a + under[i] * (1 - fg.a)).toString(16).padStart(2, "0")).join("")}`;
}

/** Effective background color, or null when an image or gradient sits behind the text. */
function backdrop(el: Element, view: Window): string | null {
  const layers: Color[] = [];
  for (let at: Element | null = el; at; at = at.parentElement) {
    const style = view.getComputedStyle(at);
    if (style.backgroundImage !== "none") return null;
    const c = readColor(style.backgroundColor);
    if (!c || c.a === 0) continue;
    layers.push(c);
    if (c.a >= 1) break;
  }
  return layers.reverse().reduce((under, c) => blend(c, under), "#ffffff");
}
