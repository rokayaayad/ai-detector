import { existsSync } from "node:fs";
import { SnapshotError, checkUrl, safeFetch } from "./fetch.mjs";
import { renderPage } from "./render.mjs";

const attr = (tag, name) => {
  const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag);
  return m ? (m[1] ?? m[2] ?? m[3]).replace(/&amp;/g, "&") : null;
};

const absolutize = (css, base) =>
  css.replace(/url\(\s*(["']?)(?!data:|#|https?:|\/\/)([^"')]+)\1\s*\)/gi, (all, _q, path) => {
    try {
      return `url("${new URL(path, base).href}")`;
    } catch {
      return all;
    }
  });

/** Replaces linked stylesheets with their contents, so the audit can read and rewrite them. */
export async function inlineStyles(html, pageUrl) {
  const base = new URL(attr(/<base\b[^>]*>/i.exec(html)?.[0] ?? "", "href") ?? "", pageUrl).href;
  const links = [...html.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]).filter((tag) => /\bstylesheet\b/i.test(attr(tag, "rel") ?? "") && attr(tag, "href"));
  const missed = [];
  const sheets = await Promise.all(
    links.slice(0, 20).map(async (tag) => {
      const href = new URL(attr(tag, "href"), base).href;
      if (/fonts\.googleapis\.com/.test(href)) return null;
      try {
        const res = await safeFetch(href, { accept: "text/css" });
        if (res.status >= 400) throw new Error();
        const css = absolutize(res.body.toString("utf8"), res.url).replace(/<\/style/gi, "<\\/style");
        const media = attr(tag, "media");
        return `<style data-href="${href.replace(/"/g, "&quot;")}">\n${media && media !== "all" ? `@media ${media} {\n${css}\n}` : css}\n</style>`;
      } catch {
        missed.push(href);
        return null;
      }
    }),
  );
  let out = html;
  links.slice(0, 20).forEach((tag, i) => {
    if (sheets[i]) out = out.replace(tag, () => sheets[i]);
  });
  if (!/<base\b/i.test(out)) out = /<head[^>]*>/i.test(out) ? out.replace(/<head[^>]*>/i, (h) => `${h}<base href="${base}">`) : `<base href="${base}">${out}`;
  return { html: out, missed };
}

const visibleText = (html) =>
  html.replace(/<(script|style|noscript|template|head)\b[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

/** Vibecoded sites are usually client-rendered: an empty root and a script tag. */
export const isShell = (html) => visibleText(html).length < 200 && /<script\b/i.test(html);

export async function snapshot(input) {
  const url = checkUrl(/^[a-z][a-z\d+.-]*:/i.test(input) && !/^[\w.-]+:\d+/.test(input) ? input : `https://${input}`);
  const page = await safeFetch(url.href, { accept: "text/html,application/xhtml+xml" });
  if (page.status >= 400) throw new SnapshotError(`${new URL(page.url).hostname} answered with error ${page.status}. It may block automated readers, so paste its HTML instead`);
  if (page.type && !/html/i.test(page.type)) throw new SnapshotError("That address is not a web page");

  const notes = [];
  let html = page.body.toString("utf8");
  if (isShell(html)) {
    const rendered = await renderPage(page.url);
    if (rendered) {
      html = rendered;
      notes.push("This page builds itself with JavaScript, so it was opened in a browser first.");
    } else notes.push("This page builds itself with JavaScript and no browser is installed on the server, so little of it could be read. Upload a screenshot or paste the rendered HTML instead.");
  }
  const { html: full, missed } = await inlineStyles(html, page.url);
  if (missed.length) notes.push(`${missed.length} stylesheet${missed.length > 1 ? "s" : ""} could not be read, so some styling is missing.`);
  return { url: page.url, html: full, notes };
}

export const chromiumPath = () => [process.env.CHROMIUM_PATH, "/opt/pw-browsers/chromium", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/google-chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find((p) => p && existsSync(p));
