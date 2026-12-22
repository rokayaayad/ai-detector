import postcss, { type Declaration, type Rule } from "postcss";
import { type Color, contrast, findColors, gradientKind, isChromatic, isPurple, isSemantic, readColor, replaceColors } from "./color";
import { arbitraryGradient, centeredElements, clippedElements, heroBadge, heroOf, isOffGrid, ownText } from "./audit";
import { cleanText, findClaim, findEmoji, findMock, isGenericHeadline, isGreeting, learnNames } from "./copy";
import type { Direction, Tokens } from "./direction";
import { iconElement, iconFor } from "./icons";
import type { Pass, Verdict } from "./signs";
import { type Source, describe, inKeyframes, inlineStyles, isSmall, matches } from "./source";
import { parseUtility } from "./tailwind";

export interface Change {
  pass: Pass;
  where: string;
  from: string;
  to: string;
}

export interface Improvement {
  changes: Change[];
  /** What a person still has to decide or supply. */
  asks: string[];
}

export interface Options {
  passes: Set<Pass>;
  verdict: Verdict;
}

const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
const TOKEN_CSS: Record<keyof Tokens, string> = {
  page: "--u-page", card: "--u-card", raised: "--u-raised", line: "--u-line", ink: "--u-ink", ink2: "--u-ink-2", ink3: "--u-ink-3",
  night: "--u-night", nightCard: "--u-night-card", nightRaised: "--u-night-raised", nightLine: "--u-night-line", onNight: "--u-on-night", onNight2: "--u-on-night-2", onNight3: "--u-on-night-3",
  accent: "--u-accent", accentInk: "--u-accent-ink", accentOnNight: "--u-accent-on-night",
};
type Token = keyof Tokens;

export function tokensFor(direction: Direction): Tokens {
  const { tokens } = direction.world;
  if (!direction.brand) return tokens;
  const accent = contrast(direction.brand, "#ffffff") >= 4.5 ? direction.brand : tokens.accent;
  return { ...tokens, accent, accentInk: accent };
}

const DECLS = (rule: Rule) => rule.nodes.filter((n): n is Declaration => n.type === "decl");
const squash = (s: string) => s.replace(/\s+/g, " ").trim();

export function improveSource(source: Source, direction: Direction, options: Options): Improvement {
  const { doc, sheets, tailwind } = source;
  const { world } = direction;
  const heavy = options.verdict === "heavy";
  const tokens = tokensFor(direction);
  const changes: Change[] = [];
  const asks: string[] = [];
  const names = learnNames(doc);
  let usesTokens = false;

  const log = (pass: Pass, where: string, from: string, to: string) => {
    if (squash(from) !== squash(to)) changes.push({ pass, where, from: squash(from), to: squash(to) || "removed" });
  };

  /* ---- shared access to both styling backends ---- */

  const inline = inlineStyles(doc);
  const eachRule = (fn: (rule: Rule, els: Element[], where: string) => void) => {
    for (const { root } of sheets)
      root.walkRules((rule) => {
        if (!inKeyframes(rule)) fn(rule, matches(doc, rule), rule.selector.replace(/\s+/g, " ").slice(0, 60));
      });
    for (const { el, root } of inline) root.walkRules((rule) => fn(rule, [el], describe(el)));
  };
  const setDecl = (pass: Pass, where: string, d: Declaration, value: string | null) => {
    if (value === d.value) return;
    log(pass, where, `${d.prop}: ${d.value}`, value === null ? "" : `${d.prop}: ${value}`);
    if (value === null) d.remove();
    else d.value = value;
  };

  /** Return undefined to keep a utility, null to drop it, a string to replace it. */
  const eachUtility = (pass: Pass, fn: (base: string, variants: string[], el: Element) => string | null | undefined) => {
    if (!tailwind) return;
    for (const el of doc.querySelectorAll("[class]")) {
      const before = [...el.classList];
      const after: string[] = [];
      const gone: string[] = [];
      const added: string[] = [];
      for (const raw of before) {
        const u = parseUtility(raw);
        const next = fn(u.base, u.variants, el);
        if (next === undefined) after.push(raw);
        else {
          gone.push(raw);
          if (next !== null) {
            const full = [...u.variants, next].join(":");
            after.push(full);
            added.push(full);
          }
        }
      }
      if (!gone.length || gone.join() === added.join()) continue;
      el.setAttribute("class", [...new Set(after)].join(" "));
      if (!el.getAttribute("class")) el.removeAttribute("class");
      log(pass, describe(el), gone.join(" "), [...new Set(added)].join(" "));
    }
  };

  /* ---- polarity: whether a surface is dark, before anything is recolored ---- */

  const bodyBackground = (): Color | null => {
    let found: Color | null = null;
    for (const { root } of sheets)
      root.walkRules((rule) => {
        if (inKeyframes(rule) || !/(^|,)\s*(html|body|:root)\s*(,|$)/.test(rule.selector)) return;
        for (const d of DECLS(rule)) if (/^background(-color|-image)?$/.test(d.prop)) found = averageOf(d.value) ?? found;
      });
    return found;
  };
  const shadeOf = (token: string) => Number(/-(\d{2,3})(?:\/|$)/.exec(token)?.[1] ?? 0);
  const darkClass = (el: Element): boolean | null => {
    for (const raw of el.classList) {
      const { base, variants } = parseUtility(raw);
      if (variants.length) continue;
      if (/^bg-white$/.test(base)) return false;
      if (/^bg-black$/.test(base)) return true;
      if (/^(bg|from)-[a-z]+-\d{2,3}$/.test(base)) return shadeOf(base) >= 500;
      const hex = /^(?:bg|from)-\[(#[0-9a-f]+)\]$/i.exec(base)?.[1];
      if (hex) return (readColor(hex)?.l ?? 1) < 0.62;
    }
    return null;
  };
  const bodyColor = bodyBackground();
  const pageDark = darkClass(doc.body) ?? (doc.body.children.length === 1 ? darkClass(doc.body.children[0]) : null) ?? (bodyColor ? bodyColor.l < 0.62 : false);
  const darkness = new Map<Element, boolean>();
  for (const el of doc.body.querySelectorAll("*")) {
    let at: Element | null = el;
    let dark: boolean | null = null;
    while (at && dark === null) {
      dark = darkClass(at);
      at = at.parentElement;
    }
    darkness.set(el, dark ?? pageDark);
  }
  const onDark = (el: Element) => darkness.get(el) ?? pageDark;

  /* ---- color roles ---- */

  const keepsHue = (c: Color) => isSemantic(c) || (!isPurple(c) && !heavy) || (!!direction.brand && Math.abs((readColor(direction.brand)?.h ?? 0) - c.h) < 14 && isChromatic(c));

  function surface(c: Color, small: boolean, isBody: boolean): Token | string | null {
    if (c.a < 0.03) return null;
    if (c.a < 0.6) return isChromatic(c) ? (pageDark ? "rgba(255, 255, 255, 0.05)" : "rgba(0, 0, 0, 0.04)") : null;
    if (isChromatic(c)) {
      if (keepsHue(c)) return null;
      if (c.l > 0.88) return "raised";
      if (c.l < 0.32) return isBody ? "night" : "nightCard";
      return small ? "accent" : "night";
    }
    if (!heavy) return null;
    if (isBody) return c.l > 0.6 ? "page" : c.l < 0.35 ? "night" : null;
    if (c.l > 0.99) return "card";
    if (c.l > 0.955) return "page";
    if (c.l > 0.87) return "raised";
    if (c.l < 0.2) return "night";
    if (c.l < 0.27) return "nightCard";
    if (c.l < 0.4) return "nightRaised";
    return null;
  }

  function text(c: Color, dark: boolean): Token | string | null {
    if (c.a < 0.03) return null;
    if (isChromatic(c)) {
      if (keepsHue(c)) return null;
      if (c.l > 0.84) return "onNight2";
      if (c.l < 0.36) return "ink";
      return dark ? "accentOnNight" : "accentInk";
    }
    if (!heavy || c.a < 0.98) return null;
    if (c.l > 0.93) return "onNight";
    if (c.l > 0.76) return "onNight2";
    if (c.l > 0.62) return dark ? "onNight3" : "ink3";
    if (c.l > 0.52) return dark ? "onNight3" : "ink3";
    if (c.l > 0.38) return "ink2";
    return "ink";
  }

  const line = (c: Color, dark: boolean): Token | null => (c.a < 0.03 || (isChromatic(c) ? keepsHue(c) : !heavy) ? null : dark ? "nightLine" : "line");
  const asVar = (role: Token | string) => {
    if (!(role in TOKEN_CSS)) return role;
    usesTokens = true;
    return `var(${TOKEN_CSS[role as Token]})`;
  };
  const asHex = (role: Token | string) => (role in TOKEN_CSS ? tokens[role as Token] : role.replace(/\s/g, ""));

  /* ---- 1. spacing ---- */

  const snap = (px: number) => (isOffGrid(px) ? Math.sign(px) * Math.max(4, Math.round(Math.abs(px) / 4) * 4) : px);
  const spacing = () => {
    eachRule((rule, _els, where) => {
      for (const d of DECLS(rule)) {
        if (!/^(?:margin|padding|gap|row-gap|column-gap)(?:-|$)/.test(d.prop) || /calc|var|clamp/.test(d.value)) continue;
        const next = d.value.replace(/(-?\d*\.?\d+)(px|rem)\b/g, (all, n: string, unit: string) => {
          const px = Number(n) * (unit === "rem" ? 16 : 1);
          const to = snap(px);
          return to === px ? all : unit === "rem" ? `${to / 16}rem` : `${to}px`;
        });
        setDecl("spacing", where, d, next);
      }
    });
    eachUtility("spacing", (base) => {
      const m = /^(-?(?:[mp][trblxyse]?|gap(?:-[xy])?|space-[xy]))-\[(-?[\d.]+)(px|rem)\]$/.exec(base);
      if (!m) return;
      const px = snap(Number(m[2]) * (m[3] === "rem" ? 16 : 1));
      return px % 2 ? undefined : `${px < 0 ? "-" : ""}${m[1]}-${Math.abs(px) / 4}`;
    });
    // Sibling cards with the same structure share the most common padding.
    if (tailwind)
      for (const parent of doc.body.querySelectorAll("*")) {
        const kids = [...parent.children].filter((c) => c.classList.length > 2);
        if (kids.length < 2 || new Set(kids.map((k) => k.tagName)).size > 1) continue;
        const pads = kids.map((k) => [...k.classList].filter((c) => /^p[xy]?-/.test(c)));
        const alike = kids.every((k) => [...k.classList].filter((c) => kids[0].classList.contains(c)).length >= kids[0].classList.length * 0.6);
        if (!alike || !pads.every((p) => p.length) || new Set(pads.map((p) => p.join(" "))).size < 2) continue;
        const tally = pads.map((p) => p.join(" "));
        const best = [...tally].sort((a, b) => tally.filter((t) => t === b).length - tally.filter((t) => t === a).length)[0];
        kids.forEach((k, i) => {
          if (tally[i] === best) return;
          log("spacing", describe(k), tally[i], best);
          k.classList.remove(...pads[i]);
          k.classList.add(...best.split(" "));
        });
      }
  };

  /* ---- 2. color ---- */

  const clippedText = clippedElements(source);
  const dropped = new Set<Element>();
  const removeEl = (pass: Pass, el: Element, why: string) => {
    if (dropped.has(el) || !el.isConnected) return;
    dropped.add(el);
    log(pass, describe(el), why, "");
    el.remove();
  };
  const decorative = (el: Element) => !squash(el.textContent ?? "") && !el.querySelector("img, svg, video, canvas, input") && !/^(IMG|INPUT|SVG|VIDEO|CANVAS|HR|BR)$/i.test(el.tagName);

  const color = () => {
    if (tailwind)
      for (const el of [...doc.body.querySelectorAll("[class]")])
        if (decorative(el) && [...el.classList].some((k) => /^blur-(2xl|3xl|\[\d{2,})/.test(parseUtility(k).base))) removeEl("color", el, "blurred color blob");

    eachRule((rule, els, where) => {
      if (rule.parent?.type === "root" && !els.length && !/:root|html|body/.test(rule.selector)) return;
      const decls = DECLS(rule);
      const get = (re: RegExp) => decls.find((d) => re.test(d.prop));
      const clip = decls.find((d) => /background-clip$/.test(d.prop) && /text/.test(d.value));
      if (clip) {
        log("color", where, "gradient text", "solid text color");
        for (const d of decls) if (/^background|background-clip$|text-fill-color$/.test(d.prop) || (d.prop === "color" && /transparent/.test(d.value))) d.remove();
        return;
      }
      const gradient = decls.find((d) => /^background(-image)?$/.test(d.prop) && gradientKind(d.value));
      if (gradient && els.length && els.every((e) => clippedText.has(e))) {
        setDecl("color", where, gradient, null);
        return;
      }
      const isBlob = decls.some((d) => /^(filter|--tw-blur)$/.test(d.prop) && Number(/blur\((\d+)px\)/.exec(d.value)?.[1] ?? 0) >= 24);
      const bg = get(/^background(-image)?$/);
      const pseudo = /::?(before|after)/.test(rule.selector);
      if (isBlob || (pseudo && bg && gradientKind(bg.value) && gradientKind(bg.value) !== "tone")) {
        if (pseudo) {
          log("color", where, "decorative glow", "");
          rule.remove();
          return;
        }
        for (const el of els) if (isBlob ? !squash(el.textContent ?? "") && !/^(IMG|VIDEO)$/.test(el.tagName) : decorative(el)) removeEl("color", el, "blurred color blob");
      }

      const isBody = els.some((e) => /^(BODY|HTML)$/.test(e.tagName)) || /^(html|body)\b/.test(rule.selector);
      const small = els.length > 0 && els.every(isSmall);
      let ruleDark: boolean | null = null;
      for (const d of decls) {
        const prop = d.prop.toLowerCase();
        if (/^background(-image|-color)?$/.test(prop)) {
          const kind = gradientKind(d.value);
          if (kind && kind !== "tone") {
            const base = averageOf(d.value);
            // A wash sits on top of a flat color, which stays.
            const flat = kind === "wash" && (base === null || base.a < 0.6) ? null : base && surface(base, small, isBody);
            const value = flat ? asVar(flat) : null;
            log("color", where, `${d.prop}: ${d.value}`, value ? `background: ${value}` : "");
            if (value) {
              d.prop = "background";
              d.value = value;
              ruleDark = isDarkRole(flat!);
            } else d.remove();
          } else if (!kind) {
            const next = replaceColors(d.value, (t) => {
              const c = readColor(t);
              const role = c && surface(c, small, isBody);
              if (c && c.a > 0.6) ruleDark = role ? isDarkRole(role) : c.l < 0.62;
              return role ? asVar(role) : t;
            });
            setDecl("color", where, d, next);
          }
        }
      }
      const dark = ruleDark ?? (els.length ? onDark(els[0]) : pageDark);
      for (const d of DECLS(rule)) {
        const prop = d.prop.toLowerCase();
        if (/^(color|fill|stroke|caret-color|accent-color|text-decoration-color)$/.test(prop)) {
          setDecl("color", where, d, replaceColors(d.value, (t) => {
            const c = readColor(t);
            const role = c && text(c, dark);
            return role ? asVar(role) : t;
          }));
        } else if (/^(border(-(top|right|bottom|left))?(-color)?|outline(-color)?|column-rule)$/.test(prop)) {
          const focus = /:focus/.test(rule.selector) || prop.startsWith("outline");
          setDecl("color", where, d, replaceColors(d.value, (t) => {
            const c = readColor(t);
            if (!c) return t;
            if (focus || (small && c.a > 0.9 && isChromatic(c))) {
              const role = isChromatic(c) && !keepsHue(c) ? (dark ? "accentOnNight" : "accentInk") : null;
              return role ? asVar(role) : t;
            }
            const role = line(c, dark);
            return role ? asVar(role) : t;
          }));
        } else if (/^(box-shadow|text-shadow)$/.test(prop)) {
          if (findColors(d.value).map(readColor).some((c) => c && isChromatic(c) && c.a > 0.02)) setDecl("color", where, d, prop === "text-shadow" || dark ? null : "0 1px 2px rgba(0, 0, 0, 0.06)");
        } else if (prop === "filter" && /drop-shadow\(/.test(d.value)) setDecl("color", where, d, null);
        else if (/backdrop-filter$/.test(prop) && !els.some((e) => /^(NAV|HEADER)$/.test(e.tagName))) setDecl("color", where, d, null);
        else if (prop.startsWith("--")) customProperty(d, where);
      }
    });

    /* Tailwind: keep the shade, change the family, so contrast relationships survive. */
    const NEUTRALS = /^(gray|slate|zinc|neutral|stone)$/;
    const HUES = /^(red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)$/;
    const PURPLE = /^(indigo|violet|purple|fuchsia)$/;
    const SEMANTIC = /^(red|green|emerald|amber|yellow)$/;
    const n = world.neutral;
    const a = world.accentFamily;
    const solids = new Map<Element, string>();
    if (tailwind)
      for (const el of doc.querySelectorAll("[class]")) {
        const bases = [...el.classList].map(parseUtility).filter((u) => !u.variants.length).map((u) => u.base);
        if (!bases.some((b) => /^bg-(gradient|linear|radial|conic)-/.test(b)) || bases.includes("bg-clip-text")) continue;
        const from = bases.filter((b) => /^(from|via|to)-/.test(b) && b !== "to-transparent" && b !== "from-transparent");
        const shades = from.map((b) => {
          const hex = findColors(b)[0];
          if (hex) return (1 - (readColor(hex)?.l ?? 0.5)) * 1000;
          return /-white/.test(b) ? 0 : /-black/.test(b) ? 950 : shadeOf(b);
        });
        if (!shades.length) continue;
        const faint = from.every((b) => /\/\d+$/.test(b) && Number(b.split("/")[1]) < 60);
        const shade = shades.reduce((x, y) => x + y, 0) / shades.length;
        const control = /^(A|BUTTON)$/.test(el.tagName);
        solids.set(el, faint ? `bg-${n}-500/10` : control ? `bg-${a}-700` : shade < 250 ? (el === doc.body || !isSmall(el) ? `bg-${n}-50` : `bg-${n}-100`) : isSmall(el) ? (shade > 760 ? `bg-${n}-800` : `bg-${a}-700`) : `bg-${n}-950`);
      }
    eachUtility("color", (base, variants, el) => {
      const clipped = el.classList.contains("bg-clip-text");
      if (/^bg-(gradient|linear|radial|conic)-/.test(base)) return clipped || variants.length ? null : (solids.get(el) ?? null);
      if (/^(from|via|to)-/.test(base) && /^(from|via|to)-(\[|transparent|white|black|[a-z]+-\d|\d+%)/.test(base)) return null;
      if (/^bg-clip-text$/.test(base) || (clipped && base === "text-transparent")) return null;
      const drawn = arbitraryGradient(base);
      if (drawn) {
        const kind = gradientKind(drawn);
        const average = averageOf(drawn);
        const role = kind === "wash" || !average ? null : surface(average, isSmall(el), el === doc.body);
        return kind === "tone" ? undefined : role ? `bg-[${asHex(role)}]` : null;
      }
      if (/^backdrop-(blur|saturate|brightness)/.test(base) && !/^(NAV|HEADER)$/.test(el.tagName)) return null;
      if (/^(drop-)?shadow-\[/.test(base) && findColors(base.replace(/_/g, " ")).map(readColor).some((c) => c && isChromatic(c))) return null;
      const colored = /^(drop-)?shadow-([a-z]+)-\d/.exec(base);
      if (colored && HUES.test(colored[2])) return null;
      if (/^(shadow-(lg|xl|2xl)|drop-shadow-(lg|xl|2xl))$/.test(base)) return heavy ? (onDark(el) ? null : "shadow-sm") : undefined;

      const arbitrary = /^(bg|text|border|ring)-\[(#[0-9a-f]+|(?:rgba?|hsla?)\([^\]]+\))\](\/\d+)?$/i.exec(base);
      if (arbitrary) {
        const c = readColor(arbitrary[2].replace(/_/g, " "));
        if (!c) return;
        const role = arbitrary[1] === "bg" ? surface(c, isSmall(el), el === doc.body) : arbitrary[1] === "text" ? text(c, onDark(el)) : line(c, onDark(el));
        return role ? `${arbitrary[1]}-[${asHex(role)}]` : undefined;
      }

      const m = /^(bg|text|border(?:-[trblxyse])?|ring(?:-offset)?|divide|placeholder|fill|stroke|outline|decoration|caret|accent)-([a-z]+)-(\d{2,3})(\/\d+)?$/.exec(base);
      if (!m) return;
      const [, prop, family, s, alpha = ""] = m;
      const shade = Number(s);
      if (NEUTRALS.test(family)) return heavy && family !== n ? `${prop}-${n}-${s}${alpha}` : undefined;
      if (!HUES.test(family) || (SEMANTIC.test(family) && !(family === a))) return;
      if (!PURPLE.test(family) && !heavy) return;
      const hovering = variants.some((v) => /hover|active/.test(v));
      const focus = variants.some((v) => /focus/.test(v));
      if (prop === "bg") {
        if (alpha) return `bg-${n}-500/10`;
        if (shade <= 200) return `bg-${n}-100`;
        if (shade >= 800) return shade >= 900 ? `bg-${n}-950` : `bg-${n}-900`;
        return isSmall(el) || hovering ? `bg-${a}-${hovering ? 800 : 700}` : `bg-${n}-900`;
      }
      if (/^(text|placeholder|fill|stroke|decoration|caret|accent)$/.test(prop)) {
        if (shade <= 200) return `${prop}-${n}-${shade <= 100 ? 200 : 300}`;
        if (shade <= 400) return onDark(el) ? `${prop}-${a}-400` : `${prop}-${a}-700`;
        return shade >= 800 ? `${prop}-${n}-800` : onDark(el) ? `${prop}-${a}-400` : `${prop}-${a}-700`;
      }
      if (focus || prop === "outline") return `${prop}-${a}-600`;
      return `${prop}-${n}-${onDark(el) ? 800 : 200}`;
    });
  };

  function customProperty(d: Declaration, where: string) {
    const name = d.prop.toLowerCase();
    const kind = gradientKind(d.value);
    const role = (c: Color): Token | string | null => {
      if (/(foreground|text|ink|heading|muted-fg)/.test(name)) return text(c, pageDark);
      if (/(border|line|input|divider)/.test(name)) return line(c, pageDark);
      if (/(bg|background|surface|card|popover|panel|sidebar)/.test(name)) return surface(c, false, /^--(bg|background)$/.test(name));
      return isPurple(c) && c.l < 0.88 && c.l > 0.32 ? (/(ring|link)/.test(name) && pageDark ? "accentOnNight" : "accent") : surface(c, true, false);
    };
    if (kind && kind !== "tone") {
      const base = averageOf(d.value);
      const to = base && role(base);
      setDecl("color", where, d, to ? asHex(to) : "none");
      return;
    }
    // shadcn/ui stores bare channels: `262 83% 58%`.
    if (/^-?[\d.]+(deg)?\s+[\d.]+%\s+[\d.]+%$/.test(d.value.trim())) {
      const c = readColor(`hsl(${d.value.trim().replace(/deg/, "")})`);
      const to = c && role(c);
      if (to && /^#[0-9a-f]{6}$/i.test(asHex(to))) setDecl("color", where, d, hslChannels(asHex(to)));
      return;
    }
    if (kind) return;
    setDecl("color", where, d, replaceColors(d.value, (t) => {
      const c = readColor(t);
      const to = c && (/shadow|glow/.test(name) ? (isChromatic(c) ? "rgba(0, 0, 0, 0.06)" : null) : role(c));
      return to ? asHex(to) : t;
    }));
  }

  /* ---- 3. icons ---- */

  const icons = () => {
    for (const el of [...doc.body.querySelectorAll("*")]) {
      if (!el.isConnected || el.childElementCount || el.closest("svg, script, style, code, pre")) continue;
      const own = ownText(el);
      const emoji = findEmoji(own);
      if (!emoji.length || own.replace(/[\s\uFE0F\u200D]/g, "") !== emoji.join("").replace(/[\s\uFE0F\u200D]/g, "")) continue;
      const where = describe(el);
      const icon = emoji.length === 1 ? iconFor(emoji[0]) : null;
      if (icon && el.closest("h1, h2, h3, p") === null) {
        const svg = iconElement(doc, icon);
        // Next to other text the icon stays inline. Alone in its box it drops the emoji's line height.
        if (el.closest("a, button, li") && el.tagName === "SPAN") svg.setAttribute("style", "display: inline-block; vertical-align: -0.2em");
        el.replaceChildren(svg);
        log("icons", where, own, "line icon");
      } else {
        const parent = el.parentElement;
        el.remove();
        if (parent && parent !== doc.body && !parent.childNodes.length) parent.remove();
        log("icons", where, own, "");
      }
    }
    for (const node of textNodes(doc)) {
      const value = node.data;
      if (!findEmoji(value).length) continue;
      const next = cleanEmoji(value);
      log("icons", describe(node.parentElement!), value, next);
      node.data = next;
    }
    for (const el of doc.querySelectorAll("[placeholder]")) {
      const p = el.getAttribute("placeholder")!;
      if (findEmoji(p).length) el.setAttribute("placeholder", cleanEmoji(p).trim());
    }
    doc.title = cleanEmoji(doc.title).trim();
    eachRule((rule, _els, where) => {
      const content = DECLS(rule).find((d) => d.prop === "content" && findEmoji(d.value).length);
      if (!content) return;
      log("icons", where, content.value, "");
      rule.remove();
    });
  };

  /* ---- 4. copy ---- */

  const copy = () => {
    const h1 = doc.querySelector("h1");
    if (h1 && isGreeting(squash(h1.textContent ?? ""))) {
      log("copy", "h1", h1.textContent ?? "", "Overview");
      h1.textContent = "Overview";
      asks.push("The greeting headline became “Overview”. Use the page name or the period it covers");
    }
    for (const el of [...doc.body.querySelectorAll("*")]) {
      if (!el.isConnected || el.closest("script, style, svg, code, pre")) continue;
      const own = ownText(el);
      const claim = findClaim(own);
      if (!claim) continue;
      const full = squash(el.textContent ?? "");
      if (/^H[1-6]$/.test(el.tagName) || el.closest("h1, h2, h3, h4, a, button")) {
        asks.push(`“${claim}” is still in a heading or link. Keep it only if you can cite it`);
      } else if (full.length <= claim.length + 24) {
        log("copy", describe(el), full, "");
        const parent = el.parentElement;
        el.remove();
        if (parent && parent !== doc.body && !squash(parent.textContent ?? "") && !parent.querySelector("img, input, svg")) parent.remove();
        asks.push(`Removed “${full}”. Put it back if you can cite a source`);
      } else {
        for (const node of ([...el.childNodes].filter((x) => x.nodeType === 3) as Text[]).filter((x) => findClaim(x.data))) {
          const next = node.data.split(/(?<=[.!?])\s+/).filter((s) => !findClaim(s)).join(" ");
          if (!next.trim()) {
            asks.push(`“${claim}” has no source on the page. Cite it or cut it`);
            continue;
          }
          log("copy", describe(el), node.data, next);
          node.data = next;
          asks.push(`Removed the sentence with “${claim}”. Put it back if you can cite a source`);
        }
      }
    }
    // Headline words are often split across spans that only carried a gradient. Join them so they read as one line.
    for (const h of doc.querySelectorAll("h1, h2, h3")) {
      if (!h.childElementCount || ![...h.querySelectorAll("*")].every((c) => /^(SPAN|BR|B|STRONG|EM|I)$/.test(c.tagName))) continue;
      for (const br of h.querySelectorAll("br")) br.replaceWith(" ");
      const joined = squash(h.textContent ?? "");
      const cleaned = cleanText(joined, { names, role: "heading" });
      if (cleaned === joined || !cleaned) continue;
      log("copy", describe(h), joined, cleaned);
      h.textContent = cleaned;
    }
    const headingCase = new Map<Element, boolean>();
    for (const node of textNodes(doc)) {
      const el = node.parentElement!;
      const heading = el.closest("h1, h2, h3, h4, h5, h6");
      const block = heading ?? el.closest("a, button, label, th, dt");
      const role = heading ? "heading" : block || (squash(node.data).split(" ").length <= 5 && !el.closest("p, li")) ? "label" : "body";
      const siblings = heading ? textNodes(doc, heading) : [node];
      const continues = heading !== null && siblings.find((x) => x.data.trim()) !== node;
      if (heading && !headingCase.has(heading)) {
        const words = squash(heading.textContent ?? "").split(" ").filter((w) => /^[A-Za-z]{4,}/.test(w));
        headingCase.set(heading, words.length >= 3 && words.every((w) => /^[A-Z][a-z]/.test(w)));
      }
      let next = cleanText(node.data, { names, role });
      if (heading && headingCase.get(heading)) next = lowerTitle(next, names, continues);
      else if (continues && next.trim() && /^\s*[a-z]/.test(node.data)) next = next.replace(/[A-Z]/, (c) => c.toLowerCase());
      if (next === node.data) continue;
      log("copy", describe(el), node.data, next);
      node.data = next;
      if (!next && !squash(el.textContent ?? "") && !el.childElementCount && el !== doc.body) el.remove();
    }
    for (const el of doc.querySelectorAll("[placeholder]")) {
      const p = el.getAttribute("placeholder")!;
      const next = cleanText(p, { names, role: "label" }).trim();
      log("copy", describe(el), p, next);
      el.setAttribute("placeholder", next);
    }
    doc.title = cleanText(doc.title, { names, role: "heading" }).trim();

    const headline = squash(doc.querySelector("h1")?.textContent ?? "");
    if (headline && isGenericHeadline(headline)) asks.push(`“${headline}” still fits any product. Name what yours does and who it is for`);
    const mock = findMock(doc.body.textContent ?? "");
    if (mock) asks.push(`“${mock}” looks like placeholder data. Replace it with something real`);
  };

  /* ---- 5. type ---- */

  const type = () => {
    const fontProps = (rule: Rule, els: Element[], where: string) => {
      const decls = DECLS(rule);
      const upper = decls.find((d) => d.prop === "text-transform" && /uppercase/.test(d.value));
      for (const d of decls) {
        if (d.prop === "font-weight") {
          const w = d.value === "bold" ? 700 : d.value === "bolder" ? 800 : Number(d.value);
          if (w >= 700) setDecl("type", where, d, els.some((e) => /^(H1|H2|H3)$/.test(e.tagName)) || w >= 800 ? "500" : "600");
        }
        if (d.prop === "letter-spacing") {
          const spacing = Number.parseFloat(d.value);
          if (upper && spacing > 0) setDecl("type", where, d, null);
        }
        if (d === upper) setDecl("type", where, d, null);
        if (d.prop === "font-size") {
          const px = /^([\d.]+)(px|rem)$/.exec(d.value);
          if (px && Number(px[1]) * (px[2] === "rem" ? 16 : 1) > 72) setDecl("type", where, d, "64px");
        }
        if (heavy && d.prop === "font-family" && !/mono|code|icon|awesome|symbol|inherit|var\(/i.test(d.value)) {
          usesTokens = true;
          setDecl("type", where, d, els.length && els.every((e) => /^H[12]$/.test(e.tagName)) ? "var(--u-display)" : "var(--u-sans)");
        }
      }
    };
    eachRule(fontProps);
    eachUtility("type", (base, _variants, el) => {
      if (/^font-(black|extrabold)$/.test(base)) return "font-medium";
      if (base === "font-bold") return /^H[1-4]$/.test(el.tagName) || /(^| )text-(3|4|5|6|7|8|9)xl/.test(el.className) ? "font-medium" : "font-semibold";
      const caps = el.classList.contains("uppercase");
      if (base === "uppercase") return null;
      if (/^tracking-(wide|wider|widest|\[0?\.\d+em\])$/.test(base) && caps) return null;
      if (/^tracking-tight(er)?$/.test(base) && /(^| )text-(xs|sm)( |$)/.test(el.className)) return null;
      if (/^text-(8|9)xl$/.test(base)) return "text-7xl";
      if (base === "italic" && !/^(EM|CITE|BLOCKQUOTE)$/.test(el.tagName)) return null;
      return;
    });
    // h1 to h3 default to bold in the browser, so plain CSS pages need the weight said once.
    if (!tailwind && heavy) usesTokens = true;
  };

  /* ---- 6. layout ---- */

  const layout = () => {
    const hero = heroOf(doc);
    if (hero) {
      const actions = [...hero.querySelectorAll("a, button")].filter((x) => !x.closest("nav") && squash(x.textContent ?? ""));
      if (actions.length > 2 && actions.length < 7) asks.push(`The hero has ${actions.length} actions. Keep one primary and at most one secondary`);
    }
    const isLogin = !!doc.querySelector("input[type=password]");
    if (!heavy || !hero || isLogin || !centeredElements(source, hero).length) return;

    const sections = [...doc.body.querySelectorAll("section, header, main > div, [class*=hero]")].filter((s) => s.contains(hero) || hero.contains(s) || s.querySelector("h2, h3"));
    if (!sections.includes(hero)) sections.push(hero);
    const scope = (el: Element) => sections.some((s) => s.contains(el)) && !el.closest("nav, footer, table, dialog");
    const isText = (el: Element) => /^(H[1-6]|P|UL|OL)$/.test(el.tagName) || (!el.childElementCount && !isSmall(el));

    if (tailwind) {
      const width = /max-w-(5xl|6xl|7xl)/.exec([...doc.querySelectorAll("[class*=max-w-]")].map((e) => (e.closest("nav") || !hero.contains(e) ? e.getAttribute("class") : "")).join(" "))?.[1] ?? "6xl";
      eachUtility("layout", (base, variants, el) => {
        if (!scope(el) || isSmall(el)) return;
        if (base === "text-center") return null;
        const column = el.classList.contains("flex-col");
        if (base === "items-center" && column) return "items-start";
        if (base === "justify-center" && !column && el.classList.contains("flex") && [...el.children].every((c) => /^(A|BUTTON)$/.test(c.tagName))) return "justify-start";
        if (base === "mx-auto" && isText(el)) return null;
        if (!variants.length && /^max-w-(2|3|4|5)xl$/.test(base) && el.classList.contains("mx-auto") && !isText(el) && el.querySelector("h1, h2")) return `max-w-${width}`;
        return;
      });
      const h1 = hero.querySelector("h1");
      // Sections usually pad inside their container. Move the hero's side padding inward so the edges line up.
      const wrapper = h1?.closest(`.max-w-${width}`);
      const reference = [...doc.querySelectorAll(`.max-w-${width}`)].find((e) => !hero.contains(e));
      const inset = reference && [...reference.classList].filter((c) => /^(\w+:)?px-/.test(c));
      if (wrapper && wrapper !== hero && hero.contains(wrapper) && inset?.length && ![...wrapper.classList].some((c) => /^(\w+:)?px-/.test(c))) {
        hero.classList.remove(...[...hero.classList].filter((c) => /^(\w+:)?px-/.test(c)));
        wrapper.classList.add(...inset);
      }
      if (h1 && !/max-w-/.test(h1.getAttribute("class") ?? "")) h1.classList.add("max-w-3xl");
      if (h1 && !h1.closest("[class*=max-w-]:not(h1)")) {
        const inner = h1.parentElement === doc.body ? null : h1.parentElement;
        const rem = { "5xl": 64, "6xl": 72, "7xl": 80 }[width];
        inner?.classList.add(`px-[max(1.5rem,calc((100%-${rem}rem)/2))]`);
      }
      return;
    }

    let container = 1120;
    eachRule((rule, els) => {
      const mw = DECLS(rule).find((d) => d.prop === "max-width" && /^\d{3,4}px$/.test(d.value));
      const px = mw ? Number.parseInt(mw.value) : 0;
      if (px >= 900 && px <= 1440 && !els.some((e) => hero.contains(e))) container = px;
    });
    const edge = `max(24px, calc((100% - ${container}px) / 2))`;
    const contained = (el: Element) => {
      for (let at: Element | null = el; at && at !== doc.body; at = at.parentElement) if (wide.has(at)) return true;
      return false;
    };
    const wide = new Set<Element>();
    eachRule((rule, els) => {
      const d = DECLS(rule);
      if (d.some((x) => x.prop === "max-width" && Number.parseInt(x.value) >= 760)) for (const el of els) wide.add(el);
    });
    const needsEdge = new Set<Rule>();
    eachRule((rule, els, where) => {
      const inScope = els.filter(scope);
      if (!inScope.length || inScope.length !== els.length) return;
      const decls = DECLS(rule);
      const column = decls.some((d) => d.prop === "flex-direction" && /column/.test(d.value));
      const narrow = decls.some((d) => d.prop === "max-width");
      for (const d of decls) {
        if (d.prop === "text-align" && d.value === "center" && !els.every(isSmall)) {
          setDecl("layout", where, d, "left");
          if (els.some((e) => (/^(SECTION|HEADER)$/.test(e.tagName) || e === hero) && !contained(e) && [...e.children].some((c) => /^(H1|H2|P)$/.test(c.tagName)))) needsEdge.add(rule);
        }
        if (d.prop === "align-items" && d.value === "center" && column && !els.every(isSmall)) setDecl("layout", where, d, "flex-start");
        if (d.prop === "justify-content" && d.value === "center" && !column && els.every((e) => e.childElementCount > 0 && [...e.children].every((c) => /^(A|BUTTON)$/.test(c.tagName)))) setDecl("layout", where, d, "flex-start");
        if (d.prop === "margin" && /auto/.test(d.value) && narrow && els.every(isText)) setDecl("layout", where, d, d.value.replace(/\bauto\b/g, "0"));
      }
    });
    for (const rule of needsEdge) {
      rule.append({ prop: "padding-left", value: edge }, { prop: "padding-right", value: edge });
      log("layout", rule.selector, "text without a shared edge", `padding-inline: ${edge}`);
    }
  };

  /* ---- 7. details ---- */

  const details = () => {
    const badge = heroBadge(doc);
    if (badge && (heavy || findEmoji(badge.textContent ?? "").length || /introducing|new|powered|now|#1|trusted|loved/i.test(badge.textContent ?? ""))) {
      const text = squash(badge.textContent ?? "");
      log("details", describe(badge), text, "");
      badge.remove();
      asks.push(`Removed the badge “${text}”. If it is real news, bring it back as a plain text link`);
    }
    eachRule((rule, els, where) => {
      const decls = DECLS(rule);
      const square = decls.find((d) => d.prop === "width")?.value === decls.find((d) => d.prop === "height")?.value && decls.some((d) => d.prop === "width");
      for (const d of decls) {
        if (d.prop !== "border-radius" || square || !els.length) continue;
        const px = Number(/^([\d.]+)(px|rem)$/.exec(d.value)?.[1] ?? 0) * (/rem$/.test(d.value) ? 16 : 1);
        const small = els.every(isSmall);
        if (small && px > 12 && els.some((e) => squash(e.textContent ?? "").length > 2 || e.tagName === "INPUT")) setDecl("details", where, d, "8px");
        else if (!small && px > 16 && px < 900 && heavy) setDecl("details", where, d, "14px");
      }
    });
    eachUtility("details", (base, _v, el) => {
      const label = squash(el.textContent ?? "").length > 2 || el.tagName === "INPUT";
      const square = [...el.classList].some((k) => /^(w|size)-\d/.test(k));
      if (base === "rounded-full" && isSmall(el) && label && !square) return "rounded-lg";
      if (/^rounded-(2xl|3xl|\[[2-9]\d+px\])$/.test(base) && heavy) return isSmall(el) ? "rounded-lg" : "rounded-xl";
      return;
    });
  };

  /* ---- 8. motion ---- */

  const motion = () => {
    eachRule((rule, _els, where) => {
      const hover = /:hover|:focus/.test(rule.selector);
      for (const d of DECLS(rule)) {
        if (/^animation/.test(d.prop) && /infinite/.test(d.value) && !/spin|load/i.test(d.value)) setDecl("motion", where, d, null);
        if (/^transition(-property)?$/.test(d.prop) && /\ball\b/.test(d.value)) setDecl("motion", where, d, d.prop === "transition" ? `color 150ms ${EASE}, background-color 150ms ${EASE}, border-color 150ms ${EASE}` : "color, background-color, border-color");
        if (hover && d.prop === "transform" && /scale|translate|rotate/.test(d.value)) setDecl("motion", where, d, null);
      }
      if (!rule.nodes.length && rule.parent) rule.remove();
    });
    for (const { root } of sheets) {
      const css = root.toString();
      root.walkAtRules(/keyframes$/, (at) => {
        const uses = css.match(new RegExp(`animation(?:-name)?:[^;}]*\\b${at.params.replace(/[^\w-]/g, "")}\\b`, "g"));
        if (uses && !root.toString().match(new RegExp(`animation(?:-name)?:[^;}]*\\b${at.params.replace(/[^\w-]/g, "")}\\b`))) at.remove();
      });
    }
    eachUtility("motion", (base, variants) => {
      if (/^animate-(pulse|bounce|ping|\[.*infinite)/.test(base)) return null;
      if (base === "transition-all") return "transition-colors";
      if (variants.some((v) => /hover$/.test(v)) && /^-?(scale|translate|rotate)-/.test(base)) return null;
      return;
    });
  };

  const run: Record<Pass, () => void> = { spacing, color, icons, copy, type, layout, details, motion };
  // The badge is judged by its original look, so it goes before other passes rewrite it.
  if (options.passes.has("details")) details();
  for (const pass of ["spacing", "color", "icons", "copy", "type", "layout", "motion"] as Pass[]) if (options.passes.has(pass)) run[pass]();

  for (const { el, root } of inline) {
    const style = (root.first ? DECLS(root.first as Rule) : []).map((d) => `${d.prop}: ${d.value}`).join("; ");
    if (style) el.setAttribute("style", style);
    else el.removeAttribute("style");
  }

  if (usesTokens || (heavy && options.passes.has("type"))) {
    const typed = heavy && options.passes.has("type");
    const lines = Object.entries(TOKEN_CSS).map(([k, v]) => `  ${v}: ${tokens[k as Token]};`);
    if (typed) lines.push(`  --u-sans: "${world.sans}", system-ui, sans-serif;`, `  --u-display: "${world.display}", ${world.display === "Newsreader" ? "Georgia, serif" : "system-ui, sans-serif"};`);
    const css = [
      typed ? `@import url("https://fonts.googleapis.com/css2?family=${world.fontQuery}&display=swap");` : "",
      `:root {\n${lines.join("\n")}\n}`,
      typed ? `body, button, input, select, textarea { font-family: var(--u-sans); }\nh1, h2 { font-family: var(--u-display); letter-spacing: -0.015em; text-wrap: balance; }` : "",
      typed && !tailwind ? "h1, h2, h3, h4 { font-weight: 500; }" : "",
    ].filter(Boolean).join("\n\n");
    const el = doc.createElement("style");
    el.setAttribute("data-unslop", "tokens");
    el.textContent = `\n${css}\n`;
    doc.head.prepend(el);
    sheets.unshift({ root: postcss.parse(css), el });
  }
  // Prepending keeps `@import` first in its own sheet; the page's rules still win over these defaults.
  for (const { root, el } of sheets) el.textContent = `\n${root.toString().trim()}\n`;

  const letters = pageLetters(doc);
  const rtl = letters.match(/[\u0590-\u06FF]/g)?.length ?? 0;
  if (rtl > letters.length * 0.2 && !doc.querySelector("[dir=rtl]")) asks.push("This page has right to left text but is not set right to left. Add dir=\"rtl\" and lang to the html tag, and have a reader of the language check the wording, which was left alone");
  if (heavy) {
    asks.push(`Add one memorable visual from your product, such as a real screen. The page stays quiet to make room for it`);
    asks.push(`Consider a signature detail. For this direction: ${world.signature.charAt(0).toLowerCase()}${world.signature.slice(1)}`);
  }
  return { changes, asks: [...new Set(asks)] };
}

const pageLetters = (doc: Document) => textNodes(doc).map((n) => n.data).join("").replace(/[^\p{L}]/gu, "");

const isDarkRole = (role: string) => /^night/.test(role) || role === "accent";

function averageOf(value: string): Color | null {
  const colors = findColors(value).map(readColor).filter((c): c is Color => !!c && c.a > 0.02);
  if (!colors.length) return null;
  const solid = colors.filter((c) => c.a > 0.6);
  const use = solid.length ? solid : colors;
  const strongest = [...use].sort((x, y) => y.c - x.c)[0];
  return { ...strongest, l: use.reduce((s, c) => s + c.l, 0) / use.length };
}

function hslChannels(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  const h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return `${Math.round(h * 60)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
}

function cleanEmoji(value: string): string {
  const next = value.replace(/\s*(?:\p{Extended_Pictographic}|\p{Regional_Indicator}{2})(?:\uFE0F|\u200D\p{Extended_Pictographic}|[\u{1F3FB}-\u{1F3FF}])*/gu, (m) => (findEmoji(m).length ? "" : m));
  return /^\s/.test(value) ? next : next.trimStart();
}

function lowerTitle(value: string, names: Set<string>, continues: boolean): string {
  let first = !continues;
  return value.replace(/[A-Za-z][\w'’-]*/g, (word) => {
    const keep = names.has(word) || /[a-z][A-Z]|\d/.test(word) || /^[A-Z]{2,4}s?$/.test(word);
    const out = keep || first ? word : word.toLowerCase();
    first = false;
    return out;
  });
}

export function textNodes(doc: Document, root: Node = doc.body): Text[] {
  const out: Text[] = [];
  const walker = doc.createTreeWalker(root, 4 /* SHOW_TEXT */);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (node.data.trim() && !node.parentElement?.closest("script, style, svg, code, pre, noscript, textarea")) out.push(node);
  }
  return out;
}
