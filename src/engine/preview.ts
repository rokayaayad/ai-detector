import { STAMP, type Source } from "./source";
import { classesOf, compileUtilities } from "./tailwind";

const isDefined = (css: string, token: string) => css.includes(`.${CSS.escape(token)}`);

/** Utilities the page's own CSS does not already define, compiled once per call. */
async function utilities(source: Source): Promise<{ css: string; compiledSite: boolean }> {
  if (!source.tailwind) return { css: "", compiledSite: false };
  const own = source.sheets.map((s) => s.el.textContent ?? "").join("\n");
  const all = classesOf(source.doc);
  const missing = all.filter((c) => !isDefined(own, c));
  const compiledSite = all.length > 0 && missing.length < all.length / 2;
  const css = await compileUtilities(missing, !compiledSite);
  return { css, compiledSite };
}

function withUtilities(doc: Document, css: string, last: boolean) {
  if (!css) return;
  const el = doc.createElement("style");
  el.setAttribute("data-unslop", "utilities");
  el.textContent = `\n${css}\n`;
  if (last) doc.head.append(el);
  else {
    // After the token sheet, whose @import must stay first, and before the page's own rules.
    const first = doc.head.querySelector('style:not([data-unslop="tokens"])');
    doc.head.insertBefore(el, first);
  }
}

/** Static page for a script-free iframe. Element stamps stay so findings can be located. */
export async function previewHtml(source: Source): Promise<string> {
  const { css, compiledSite } = await utilities(source);
  const doc = source.doc.cloneNode(true) as Document;
  for (const el of doc.querySelectorAll("script, noscript, meta[http-equiv], iframe, object, embed")) el.remove();
  withUtilities(doc, css, compiledSite);
  // The preview frame is as tall as its content, so viewport units need a fixed screen to refer to.
  const html = `<!doctype html>\n${doc.documentElement.outerHTML}`;
  return html.replace(/(\d*\.?\d+)(?:s|d|l)?vh\b/g, (_, n: string) => `${Number(n) * 8}px`);
}

/** Clean code to hand over: the pasted fragment again, or a full page. */
export function exportCode(source: Source): string {
  const doc = source.doc.cloneNode(true) as Document;
  for (const el of doc.querySelectorAll(`[${STAMP}]`)) el.removeAttribute(STAMP);
  if (!source.fragment) return `<!doctype html>\n${doc.documentElement.outerHTML}\n`;
  const styles = [...doc.head.querySelectorAll("style")].map((s) => s.outerHTML).join("\n");
  return `${styles}${styles ? "\n\n" : ""}${doc.body.innerHTML.trim()}\n`;
}

/** A single file that renders on its own, with any Tailwind utilities compiled in. */
export async function exportPage(source: Source): Promise<string> {
  const { css, compiledSite } = source.tailwindScript ? { css: "", compiledSite: false } : await utilities(source);
  const doc = source.doc.cloneNode(true) as Document;
  for (const el of doc.querySelectorAll(`[${STAMP}]`)) el.removeAttribute(STAMP);
  withUtilities(doc, css, compiledSite);
  if (!doc.querySelector("meta[name=viewport]")) {
    const meta = doc.createElement("meta");
    meta.setAttribute("name", "viewport");
    meta.setAttribute("content", "width=device-width, initial-scale=1");
    doc.head.prepend(meta);
  }
  if (!doc.querySelector("meta[charset]")) {
    const meta = doc.createElement("meta");
    meta.setAttribute("charset", "utf-8");
    doc.head.prepend(meta);
  }
  return `<!doctype html>\n${doc.documentElement.outerHTML}\n`;
}
