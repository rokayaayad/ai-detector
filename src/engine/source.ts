import postcss, { type Declaration, type Root, type Rule } from "postcss";
import { usesTailwind } from "./tailwind";

export interface SheetRef {
  root: Root;
  el: HTMLStyleElement;
}

export interface Source {
  doc: Document;
  sheets: SheetRef[];
  tailwind: boolean;
  /** The page loads the Tailwind script itself, so exported code needs no compiled utilities. */
  tailwindScript: boolean;
  /** Pasted as a component, not a full page. Exported the same way. */
  fragment: boolean;
  notes: string[];
}

export const STAMP = "data-unslop-id";

const looksLikeHtml = (code: string) => /<\/?[a-z][\w-]*(\s[^<>]*)?\/?>/i.test(code);

/** Bare CSS has nothing to render, so build one plain element per selector to show it on. */
function specimen(css: string): string {
  const root = document.implementation.createHTMLDocument("");
  let parsed: Root;
  try {
    parsed = postcss.parse(css);
  } catch {
    return "";
  }
  parsed.walkRules((rule) => {
    if (rule.parent?.type === "atrule" && /keyframes/.test((rule.parent as { name?: string }).name ?? "")) return;
    for (const full of rule.selectors) {
      const selector = full.replace(/::?[\w-]+(\([^)]*\))?/g, "").replace(/[>+~]/g, " ").trim();
      if (!selector || /[*[]/.test(selector)) continue;
      let parent: Element = root.body;
      for (const step of selector.split(/\s+/)) {
        const tag = /^[a-z][\w-]*/i.exec(step)?.[0] ?? (/btn|button|cta/i.test(step) ? "button" : "div");
        if (/^(html|body|head)$/i.test(tag)) continue;
        const classes = [...step.matchAll(/\.([\w-]+)/g)].map((m) => m[1]);
        const id = /#([\w-]+)/.exec(step)?.[1];
        const same = [...parent.children].find((c) => c.tagName.toLowerCase() === tag.toLowerCase() && classes.every((k) => c.classList.contains(k)) && (!id || c.id === id));
        if (same) {
          parent = same;
          continue;
        }
        const el = root.createElement(tag);
        if (classes.length) el.className = classes.join(" ");
        if (id) el.id = id;
        parent.append(el);
        parent = el;
      }
    }
  });
  for (const el of root.body.querySelectorAll("*")) {
    if (el.childElementCount || /^(IMG|INPUT|HR|BR|SVG)$/i.test(el.tagName)) continue;
    el.textContent = /^h[1-6]$/i.test(el.tagName) ? "Sample heading" : /^(button|a)$/i.test(el.tagName) ? "Sample action" : "Sample text";
  }
  return root.body.innerHTML;
}

export function parseSource(html: string, css = ""): Source {
  const notes: string[] = [];
  let markup = html.trim();
  let styles = css.trim();

  if (markup && !looksLikeHtml(markup)) {
    styles = `${markup}\n${styles}`;
    markup = "";
  }
  if (!markup && styles) {
    markup = specimen(styles);
    notes.push("Only CSS was pasted, so the preview uses sample elements built from your selectors.");
  }
  if (/\bclassName=/.test(markup)) {
    const jsx = /return\s*\(\s*(<[\s\S]*>)\s*\)\s*;?\s*\}/.exec(markup)?.[1] ?? markup;
    markup = jsx
      .replace(/\bclassName=\{?(["'`])([\s\S]*?)\1\}?/g, (_, __, value: string) => `class="${value.replace(/\$\{[^}]*\}/g, "").replace(/"/g, "")}"`)
      .replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, "")
      .replace(/<([A-Za-z][\w.]*)((?:\s[^<>]*?)?)\s*\/>/g, (all, tag: string, rest: string) => (/^(img|input|br|hr|meta|link|source|path|circle|rect|line)$/i.test(tag) ? all : `<${tag}${rest}></${tag}>`));
    notes.push("JSX was read as static HTML. Expressions in braces stay as text, and the improved code uses class, not className.");
  }

  const fragment = !/<html[\s>]|<body[\s>]|<!doctype/i.test(markup);
  const doc = new DOMParser().parseFromString(markup, "text/html");
  if (styles) {
    const el = doc.createElement("style");
    el.textContent = `\n${styles}\n`;
    doc.head.append(el);
  }

  const sheets: SheetRef[] = [];
  for (const el of doc.querySelectorAll("style")) {
    if (/tailwind/.test(el.getAttribute("type") ?? "")) continue;
    try {
      sheets.push({ root: postcss.parse(el.textContent ?? ""), el });
    } catch {
      notes.push("One style block has a syntax error and was left as it is.");
    }
  }

  let id = 0;
  for (const el of doc.body.querySelectorAll("*")) el.setAttribute(STAMP, String(++id));
  doc.body.setAttribute(STAMP, "0");

  const tailwindScript = [...doc.querySelectorAll("script[src]")].some((s) => /tailwindcss/.test(s.getAttribute("src") ?? ""));
  return { doc, sheets, tailwind: tailwindScript || usesTailwind(doc), tailwindScript, fragment, notes };
}

const plain = (selector: string) =>
  selector
    .replace(/::[\w-]+(\([^)]*\))?/g, "")
    .replace(/:(hover|focus|focus-visible|focus-within|active|visited|before|after|disabled|checked|target)\b/g, "")
    .replace(/(^|[\s>+~])(?=$|[\s>+~])/g, "$1")
    .trim();

/** Elements a rule applies to, ignoring states and pseudo elements. */
export function matches(doc: Document, rule: Rule): Element[] {
  const out = new Set<Element>();
  for (const selector of rule.selectors) {
    const query = plain(selector);
    if (!query) continue;
    try {
      for (const el of doc.querySelectorAll(query)) {
        out.add(el);
        if (out.size > 400) return [...out];
      }
    } catch {
      /* A selector this browser cannot read matches nothing. */
    }
  }
  return [...out];
}

export const inKeyframes = (node: Declaration | Rule): boolean => {
  let parent = node.parent as { type?: string; name?: string; parent?: unknown } | undefined;
  while (parent) {
    if (parent.type === "atrule" && /keyframes/i.test(parent.name ?? "")) return true;
    parent = parent.parent as typeof parent;
  }
  return false;
};

/** Inline styles as declarations, so both backends share one path. */
export function inlineStyles(doc: Document): { el: Element; root: Root }[] {
  const out: { el: Element; root: Root }[] = [];
  for (const el of doc.querySelectorAll("[style]")) {
    try {
      out.push({ el, root: postcss.parse(`x{${el.getAttribute("style")}}`) });
    } catch {
      /* Leave a broken style attribute alone. */
    }
  }
  return out;
}

export function describe(el: Element): string {
  const tag = el.tagName.toLowerCase();
  if (el.id) return `${tag}#${el.id}`;
  const name = [...el.classList].find((k) => /^[a-z][a-z-]{2,}$/i.test(k) && !/^(flex|grid|block|relative|absolute|hidden|container|group|text|font|bg|inline)/.test(k));
  if (name) return `${tag}.${name}`;
  const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
  return text ? `${tag} “${text.length > 28 ? `${text.slice(0, 27)}…` : text}”` : tag;
}

const SMALL_TAGS = /^(A|BUTTON|SPAN|INPUT|I|B|STRONG|EM|SMALL|LABEL|SVG|IMG|KBD|CODE)$/i;
const SMALL_NAMES = /(^|[-_\s])(btn|button|badge|pill|tag|chip|icon|avatar|logo|dot|mark|bar|progress)([-_\s]|$)/i;

/** Controls, badges and icon tiles, as opposed to surfaces like cards and sections. */
export function isSmall(el: Element): boolean {
  if (/^(BODY|HTML|SECTION|HEADER|MAIN|FOOTER|NAV|ASIDE|ARTICLE|H1|H2)$/.test(el.tagName)) return false;
  if (SMALL_TAGS.test(el.tagName)) return el.childElementCount < 4;
  if (SMALL_NAMES.test(el.getAttribute("class") ?? "") && el.childElementCount < 4) return true;
  const fixed = [...el.classList].some((k) => /^(w|h|size)-(\d|1\d|20)$/.test(k));
  return fixed && (el.textContent ?? "").trim().length < 12;
}
