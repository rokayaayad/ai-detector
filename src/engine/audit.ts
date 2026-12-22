import type { Declaration, Rule } from "postcss";
import { findColors, gradientKind, isChromatic, isPurple, readColor } from "./color";
import { findClaim, findEmoji, findHype, findMock, isGenericHeadline, isGreeting, stripEmoji } from "./copy";
import { type Audit, type Hit, type SignId, score } from "./signs";
import { STAMP, type Source, describe, inKeyframes, inlineStyles, isSmall, matches } from "./source";
import { parseUtility } from "./tailwind";

const PURPLES = "(?:purple|violet|indigo|fuchsia)";
const HUES = "(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)";
const id = (el: Element) => el.getAttribute(STAMP) ?? "";
const clean = (text: string | null) => (text ?? "").replace(/\s+/g, " ").trim();

export const isOffGrid = (px: number) => {
  const n = Math.abs(px);
  return n > 3 && n % 4 !== 0 && !(n <= 10 && n % 2 === 0);
};

export const lengths = (value: string): number[] =>
  /calc|var|clamp|min\(|max\(/.test(value) ? [] : [...value.matchAll(/(-?\d*\.?\d+)(px|rem)\b/g)].map((m) => Number(m[1]) * (m[2] === "rem" ? 16 : 1));

const SPACING = /^(?:margin|padding|gap|row-gap|column-gap)(?:-|$)/;

export function heroOf(doc: Document): Element | null {
  const h1 = doc.querySelector("h1");
  if (!h1) return null;
  return h1.closest("section, header, main, [class*=hero]") ?? (h1.parentElement === doc.body ? null : h1.parentElement);
}

/** A short pill sitting directly before the main headline. */
export function heroBadge(doc: Document): Element | null {
  const h1 = doc.querySelector("h1");
  const prev = h1?.previousElementSibling;
  if (!prev || /^(NAV|IMG|SVG|H\d|HEADER|UL)$/i.test(prev.tagName)) return null;
  const text = clean(prev.textContent);
  if (!text || text.length > 60) return null;
  const flags = `${prev.className} ${prev.firstElementChild?.className ?? ""}`;
  return findEmoji(text).length || /rounded-full|badge|pill|chip|eyebrow/.test(flags) ? prev : null;
}

export function ownText(el: Element): string {
  return clean([...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(" "));
}

/** Elements whose background is only visible through their text. */
export function clippedElements({ doc, sheets }: Source): Set<Element> {
  const out = new Set<Element>(doc.querySelectorAll(".bg-clip-text"));
  for (const { root } of sheets)
    root.walkDecls(/background-clip$/, (d) => {
      if (/text/.test(d.value) && d.parent?.type === "rule") for (const el of matches(doc, d.parent as Rule)) out.add(el);
    });
  return out;
}

/** The gradient inside a utility such as `bg-[radial-gradient(...)]`, with its spaces restored. */
export const arbitraryGradient = (base: string): string | null => (/^bg-\[.*gradient\(/.test(base) ? base.slice(4, -1).replace(/_/g, " ") : null);

export function auditSource(source: Source): Audit {
  const { doc, sheets, tailwind } = source;
  const hits = new Map<SignId, Hit[]>();
  const add = (sign: SignId, where: string, what: string, els: Element[]) => {
    const list = hits.get(sign) ?? [];
    list.push({ where, what, ids: els.slice(0, 12).map(id).filter(Boolean) });
    hits.set(sign, list);
  };

  const clipped = clippedElements(source);
  const spacingValues = new Set<number>();
  const declaration = (d: Declaration, where: string, els: Element[], rule?: Rule) => {
    const prop = d.prop.toLowerCase();
    const value = d.value;
    const clipsText = (els.length > 0 && els.every((e) => clipped.has(e))) || !!rule?.some((n) => n.type === "decl" && /background-clip$/.test(n.prop) && /text/.test(n.value));

    if (/^background(-image)?$/.test(prop) || prop.startsWith("--")) {
      const kind = gradientKind(value);
      if (clipsText && kind) add("gradient-text", where, value, els);
      else if (kind === "purple") add("purple-gradient", where, value, els);
      else if (kind === "hue") add("hue-gradient", where, value, els);
      else if (kind === "wash") add("blob", where, value, els);
      else if (!kind) flat();
    } else if (/^(color|border(-\w+)*|fill|stroke|outline(-color)?|background-color)$/.test(prop)) flat();
    function flat() {
      const c = findColors(value).map(readColor).find((x) => x && isPurple(x) && x.a > 0.15 && x.c > 0.09);
      if (c) add("purple-accent", where, `${prop}: ${value}`, els);
    }

    if (/^(box-shadow|text-shadow|filter)$/.test(prop) && (prop !== "filter" || /drop-shadow\(/.test(value))) {
      if (findColors(value).map(readColor).some((c) => c && isChromatic(c) && c.a > 0.05)) add("glow", where, `${prop}: ${value}`, els);
    }
    // Compiled Tailwind keeps the blur in a variable.
    if (prop === "filter" || prop === "--tw-blur") {
      const blur = Number(/blur\((\d+)px\)/.exec(value)?.[1] ?? 0);
      if (blur >= 24) add("blob", where, value, els);
    }
    if (/^(-webkit-)?backdrop-filter$/.test(prop) && /blur/.test(value) && !prop.startsWith("-")) {
      if (els.some((el) => !/^(NAV|HEADER)$/.test(el.tagName))) add("glass", where, value, els);
    }
    if (prop === "font-weight" && (Number(value) >= 800 || (Number(value) >= 700 && els.some((e) => /^H[12]$/.test(e.tagName))))) add("heavy-type", where, `weight ${value}`, els);
    if (prop === "text-transform" && /uppercase/.test(value)) {
      const track = rule?.nodes.find((n): n is Declaration => n.type === "decl" && n.prop === "letter-spacing");
      if (track && Number.parseFloat(track.value) > 0) add("tracked-caps", where, `uppercase, ${track.value}`, els);
    }
    if (SPACING.test(prop)) {
      const list = lengths(value);
      for (const n of list) spacingValues.add(Math.abs(n));
      if (list.some(isOffGrid)) add("off-grid", where, `${prop}: ${value}`, els);
    }
    if (prop === "border-radius" && els.some((e) => isSmall(e) && clean(e.textContent).length > 2)) {
      if (lengths(value).some((n) => n >= 40)) add("pills", where, `border-radius: ${value}`, els);
    }
    if (/^animation(-iteration-count)?$/.test(prop) && /infinite/.test(value)) add("loops", where, value, els);
    if (/^transition(-property)?$/.test(prop) && /\ball\b/.test(value)) add("transition-all", where, value, els);
    if (prop === "transform" && rule && /:hover/.test(rule.selector) && /scale|translate/.test(value)) add("hover-lift", where, value, els);
  };

  for (const { root } of sheets) {
    root.walkRules((rule) => {
      if (inKeyframes(rule)) return;
      const els = matches(doc, rule);
      // Unused library rules say nothing about this page.
      if (!els.length && !/:root|^html|^body/.test(rule.selector)) return;
      rule.each((n) => {
        if (n.type === "decl") declaration(n, rule.selector.replace(/\s+/g, " ").slice(0, 60), els, rule);
      });
    });
  }
  for (const { el, root } of inlineStyles(doc)) root.walkDecls((d) => declaration(d, describe(el), [el], d.parent as Rule));

  if (tailwind) {
    for (const el of doc.querySelectorAll("[class]")) {
      const where = describe(el);
      const tokens = [...el.classList].map(parseUtility);
      const has = (re: RegExp) => tokens.find((t) => re.test(t.base))?.raw;
      const stops = tokens.filter((t) => !t.variants.length && new RegExp(`^(?:from|via|to)-(?:${HUES}-|\\[)`).test(t.base));
      if (has(/^bg-(gradient|linear|radial|conic)/) && stops.length) {
        const shown = stops.map((s) => s.raw).join(" ");
        const purple = stops.some((s) => new RegExp(`-${PURPLES}-`).test(s.base) || findColors(s.base).map(readColor).some((c) => c && isPurple(c)));
        const hues = new Set(stops.map((s) => s.base.split("-")[1]));
        if (has(/^bg-clip-text$/)) add("gradient-text", where, shown, [el]);
        else if (purple) add("purple-gradient", where, shown, [el]);
        else if (hues.size > 1) add("hue-gradient", where, shown, [el]);
      }
      for (const t of tokens) {
        const kind = gradientKind(arbitraryGradient(t.base) ?? "");
        if (kind === "wash") add("blob", where, t.raw, [el]);
        else if (kind === "purple") add("purple-gradient", where, t.raw, [el]);
        else if (kind === "hue") add("hue-gradient", where, t.raw, [el]);
      }
      const solid = tokens.find((t) => new RegExp(`^(?:bg|text|border|ring)-${PURPLES}-\\d`).test(t.base));
      if (solid) add("purple-accent", where, solid.raw, [el]);
      const glow = tokens.find((t) => new RegExp(`^(?:drop-)?shadow-${HUES}-`).test(t.base) || (/^(?:drop-)?shadow-\[/.test(t.base) && findColors(t.base.replace(/_/g, " ")).map(readColor).some((c) => c && isChromatic(c))));
      if (glow) add("glow", where, glow.raw, [el]);
      const blur = has(/^blur-(2xl|3xl|\[\d{2,}px\])$/);
      if (blur) add("blob", where, blur, [el]);
      const glass = has(/^backdrop-blur/);
      if (glass && !/^(NAV|HEADER)$/.test(el.tagName)) add("glass", where, glass, [el]);
      const heavy = has(/^font-(black|extrabold)$/) ?? (/^H[12]$/.test(el.tagName) ? has(/^font-bold$/) : undefined);
      if (heavy) add("heavy-type", where, heavy, [el]);
      if (has(/^uppercase$/) && has(/^tracking-(wide|\[)/)) add("tracked-caps", where, `uppercase ${has(/^tracking-/)}`, [el]);
      const spacing = tokens.filter((t) => /^-?(?:[mp][trblxyse]?|gap(?:-[xy])?|space-[xy])-\[/.test(t.base) && lengths(t.base).some(isOffGrid));
      if (spacing.length) add("off-grid", where, spacing.map((t) => t.raw).join(" "), [el]);
      if (has(/^rounded-full$/) && isSmall(el) && clean(el.textContent).length > 2) add("pills", where, "rounded-full", [el]);
      const loop = has(/^animate-(pulse|bounce|ping|\[.*infinite)/);
      if (loop) add("loops", where, loop, [el]);
      const lift = tokens.find((t) => t.variants.some((v) => /hover$/.test(v)) && /^(scale-1|-translate-y|rotate)/.test(t.base));
      if (lift) add("hover-lift", where, lift.raw, [el]);
      if (has(/^transition-all$/)) add("transition-all", where, "transition-all", [el]);
    }

    for (const parent of doc.body.querySelectorAll("*")) {
      const kids = [...parent.children].filter((c) => c.classList.length > 2);
      if (kids.length < 2 || new Set(kids.map((k) => k.tagName)).size > 1) continue;
      const pads = kids.map((k) => [...k.classList].filter((c) => /^p[xy]?-/.test(c)).sort().join(" "));
      const alike = kids.every((k) => [...k.classList].filter((c) => kids[0].classList.contains(c)).length >= kids[0].classList.length * 0.6);
      if (alike && pads.every(Boolean) && new Set(pads).size > 1) add("uneven-siblings", describe(parent), [...new Set(pads)].join(" / "), kids);
    }
  }
  if (spacingValues.size > 18) add("spacing-sprawl", "stylesheet", `${spacingValues.size} different values`, []);

  for (const el of doc.body.querySelectorAll("*")) {
    if (/^(SCRIPT|STYLE|SVG|PATH|NOSCRIPT|TEMPLATE|CODE|PRE|OPTION)$/i.test(el.tagName) || el.closest("code, pre, svg")) continue;
    const text = ownText(el);
    const hint = el.getAttribute("placeholder");
    if (!text && !hint) continue;
    const where = describe(el);
    const emoji = findEmoji(`${text} ${hint ?? ""}`);
    if (emoji.length) add(stripEmoji(text).trim() || !text ? "emoji-text" : "emoji-icon", where, emoji.join(" "), [el]);
    const hype = findHype(text);
    if (hype.length) add("hype", where, hype.join(", "), [el]);
    if (/!(?=\s|$)/.test(stripEmoji(text))) add("exclaim", where, text.slice(0, 60), [el]);
    const claim = findClaim(text);
    if (claim) add("claim", where, claim, [el]);
    const mock = findMock(text);
    if (mock) add("mock", where, mock, [el]);
  }

  for (const h of doc.querySelectorAll("h1, h2, h3")) {
    const text = clean(stripEmoji(h.textContent ?? ""));
    if (h.tagName === "H1" && isGreeting(text)) add("greeting", "h1", text, [h]);
    else if (h.tagName === "H1" && isGenericHeadline(text)) add("generic-headline", "h1", text, [h]);
    const major = text.split(/\s+/).filter((w) => /^[A-Za-z]{4,}/.test(w));
    if (major.length >= 3 && major.every((w) => /^[A-Z][a-z]/.test(w))) add("title-case", describe(h), text.slice(0, 60), [h]);
  }

  const badge = heroBadge(doc);
  if (badge) add("hero-badge", describe(badge), clean(badge.textContent), [badge]);

  const hero = heroOf(doc);
  if (hero) {
    const actions = [...hero.querySelectorAll("a, button")].filter((a) => !a.closest("nav") && clean(a.textContent));
    if (actions.length > 2 && actions.length < 7) add("button-pile", describe(hero), `${actions.length} actions`, actions);
    if (centeredElements(source, hero).length) add("centered", describe(hero), "centered headline, text and buttons", [hero]);
  }

  for (const grid of doc.body.querySelectorAll("*")) {
    const cards = [...grid.children];
    if (cards.length < 3 || cards.length > 9 || new Set(cards.map((c) => c.className)).size > 1) continue;
    if (cards.every((c) => c.querySelector("h2, h3, h4") && c.querySelector("p") && c.childElementCount <= 4 && clean(c.textContent).length < 260)) add("card-trio", describe(grid), `${cards.length} cards with the same shape`, cards);
  }

  return score(hits);
}

/** Whichever of the hero and its text wrappers carry the centering. */
export function centeredElements(source: Source, hero: Element): Element[] {
  const h1 = hero.querySelector("h1");
  const chain = new Set<Element>([hero, ...(h1 ? [h1] : [])]);
  for (let el = h1?.parentElement; el && hero.contains(el); el = el.parentElement) chain.add(el);
  const out = new Set<Element>();
  for (const el of chain) {
    if (source.tailwind && el.classList.contains("text-center")) out.add(el);
    if (/text-align:\s*center/.test(el.getAttribute("style") ?? "")) out.add(el);
  }
  for (const { root } of source.sheets)
    root.walkDecls("text-align", (d) => {
      if (d.value !== "center" || d.parent?.type !== "rule") return;
      for (const el of matches(source.doc, d.parent as Rule)) if (chain.has(el)) out.add(el);
    });
  return [...out];
}
