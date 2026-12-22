/** The copy pass: what generated text sounds like, and plain replacements that add no new facts. */

const EMOJI_SRC = "(?:\\p{Extended_Pictographic}|\\p{Regional_Indicator}{2})(?:\\uFE0F|\\u200D\\p{Extended_Pictographic}|[\\u{1F3FB}-\\u{1F3FF}])*";
// Typographic marks that Unicode counts as pictographs but that people use as text.
const TEXT_MARKS = /^[©®™↔↕▪▫▶◀♀♂♠♣♥♦☎✔✖➡⬅⬆⬇]$/u;

export const findEmoji = (text: string): string[] => (text.match(new RegExp(EMOJI_SRC, "gu")) ?? []).filter((e) => !TEXT_MARKS.test(e));
export const stripEmoji = (text: string): string => text.replace(new RegExp(EMOJI_SRC, "gu"), (e) => (TEXT_MARKS.test(e) ? e : ""));

const HYPE: [RegExp, string][] = [
  [/\bAI[- ]powered magic\b/gi, "AI"],
  [/\s*\bwith (?:the )?magic\b/gi, ""],
  [/\btransform (?=(?:your|the way)\b)/gi, "improve "],
  [/\btransforming (?=(?:your|the way)\b)/gi, "improving "],
  [/\bin today['’]s (?:fast-paced|digital|ever-changing) (?:world|landscape|age),?\s*/gi, ""],
  [/\b(?:harness|unleash|unlock) the (?:full )?(?:power|potential) of\b/gi, "use"],
  [/\btake (your|our|their) ([\w -]{2,40}?) to the next level\b/gi, "improve $1 $2"],
  [/\bsupercharged\b/gi, "faster"],
  [/\bsupercharging\b/gi, "speeding up"],
  [/\bsupercharges?\b/gi, "speed up"],
  [/\brevolutioni[sz]ing\b/gi, "changing"],
  [/\brevolutioni[sz]es\b/gi, "changes"],
  [/\brevolutioni[sz]e\b/gi, "change"],
  [/\bunlocks\b/gi, "opens up"],
  [/\bunlock(?:ing)?\b(?! (?:the )?(?:door|phone|screen|device|account))/gi, "get"],
  [/\bunleash(?:es|ing)?\b/gi, "use"],
  [/\belevates\b/gi, "improves"],
  [/\belevate\b/gi, "improve"],
  [/\bempowers\b/gi, "helps"],
  [/\bempower(?:ing)?\b/gi, "help"],
  [/\bleverag(?:e|ing)\b/gi, "use"],
  [/\bstreamlines\b/gi, "simplifies"],
  [/\bstreamline\b/gi, "simplify"],
  [/\bblazing(?:ly)?[- ]fast\b/gi, "fast"],
  [/\blightning[- ]fast\b/gi, "fast"],
  [/\b(?:10|100)x (?=(?:your|our|their)\b)/gi, "improve "],
  [/[,]?\s*\b(?:seamlessly|effortlessly|magically)\b/gi, ""],
  [/\b(?:seamless|effortless|cutting-edge|state-of-the-art|game-changing|next-gen(?:eration)?|revolutionary|world-class|best-in-class|AI-powered|AI-driven|groundbreaking|magical|unparalleled|robust)\b,?(?:\s+and\b(?=\s+\w+\s+\w))?\s*/gi, ""],
];

const HYPE_WORDS = /\b(?:supercharg\w+|seamless(?:ly)?|unlock(?:s|ing)?|unleash\w*|revolutioni[sz]\w+|revolutionary|game-chang\w+|cutting-edge|state-of-the-art|next-gen(?:eration)?|AI-powered|AI-driven|effortless(?:ly)?|elevate[sd]?|empower\w*|harness the power|to the next level|blazing(?:ly)?[- ]fast|lightning[- ]fast|world-class|best-in-class|groundbreaking|magical(?:ly)?|AI[- ]powered magic|transform(?:ing)? (?:your|the way)|unparalleled|leverag\w+|streamlin\w+|robust|in today['’]s (?:fast-paced|digital))\b/gi;

export const findHype = (text: string): string[] => [...new Set((text.match(HYPE_WORDS) ?? []).map((w) => w.toLowerCase()))];

const CLAIM = /\b(?:(?:loved|trusted|used|chosen) by (?:over |more than )?[\d,.]+\s*[km]?\+?[\w ]*|join (?:over |more than )?[\d,.]+\s*[km]?\+?\s+[\w ]+|(?:10|100|\d{1,2})x (?:faster|better|more|cheaper)|#1 [\w ]+)/i;
export const findClaim = (text: string): string | null => CLAIM.exec(text)?.[0].trim() ?? null;

const GREETING = /^(?:welcome(?: back)?|hello|hi|hey|good (?:morning|afternoon|evening))\b[^.]{0,30}$/i;
export const isGreeting = (text: string) => GREETING.test(stripEmoji(text).replace(/[!.]/g, "").trim());

/** A headline made only of words that fit any product. */
const GENERIC_HEADLINE = /\b(?:your (?:workflow|business|productivity|life|potential|team|brand|work|ideas?|projects?|growth|experience|data|(?:\w+ )?journey)|the future of|smarter|the way you work|like never before|next level|with (?:the power of )?AI|build (?:faster|better)|all[- ]in[- ]one)\b/i;
export const isGenericHeadline = (text: string) => GENERIC_HEADLINE.test(text) || findHype(text).length > 0;

const MOCK = /\$?123,456(?:\.\d+)?|\[(?:X|number|name|company|insert[^\]]*)\]|\blorem ipsum\b|\b(?:john|jane) doe\b|\bacme(?: (?:inc|corp))?\b/i;
export const findMock = (text: string): string | null => MOCK.exec(text)?.[0] ?? null;

const isTitleCase = (text: string) => {
  const words = text.split(/\s+/).filter((w) => /^[A-Za-z]/.test(w));
  const major = words.filter((w) => w.length > 3);
  return words.length >= 3 && major.length >= 2 && major.every((w) => /^[A-Z]/.test(w));
};

const ACTION = /^(?:get|start|learn|watch|talk|sign|log|try|book|view|read|contact|see|join|buy|shop|add|download|request|create|explore)(?: [\w-]+){1,3}$/i;
// A lone word in capitals may be a company name, so only plain interface words are lowered.
const UI_WORD = /^(?:navigation|menu|plans?|pricing|features?|overview|revenue|overdue|settings|testimonials|orders|customers|dashboard|reports?|status|activity|general|account|resources|company|product)$/i;

export interface CopyContext {
  /** Names to keep as written, learned from the page. */
  names: Set<string>;
  role: "heading" | "label" | "body";
}

export function sentenceCase(text: string, names: Set<string>): string {
  let first = true;
  return text.replace(/[A-Za-z][\w'’-]*/g, (word) => {
    const keep = names.has(word) || /[a-z][A-Z]|\d/.test(word) || (/^[A-Z]{2,4}s?$/.test(word) && text !== text.toUpperCase()) || word === "I" || /^I['’]/.test(word);
    const out = keep ? word : first ? word[0].toUpperCase() + word.slice(1).toLowerCase() : word.toLowerCase();
    first = false;
    return out;
  });
}

const tidy = (text: string) =>
  text
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([,.;:?])/g, "$1")
    .replace(/\b(a)n? (?=[aeiou])(?!(?:one|uni|use|eu))/gi, (_, a: string) => `${a}n `)
    .replace(/\b(a)n (?=[bcdfgjklmnpqrstvwxyz])/gi, "$1 ")
    .replace(/,\s*(?=[.?]|$)/g, "");

export function cleanText(input: string, ctx: CopyContext): string {
  const lead = /^\s*/.exec(input)![0];
  const tail = /\s*$/.exec(input)![0];
  const original = input.trim();
  if (!original) return input;

  let text = stripEmoji(original).trim();
  const titled = isTitleCase(text);
  const startedUpper = /^[^a-z]*[A-Z]/.test(text);
  for (const [pattern, to] of HYPE) text = text.replace(pattern, to);
  text = text.replace(/\s*!{2,}/g, ctx.role === "body" ? "." : "").replace(/!(?=\s|$)/g, ctx.role === "body" ? "." : "").replace(/\?\./g, "?");
  text = text.replace(/^(search)\b[\w ]*(?:\.{3}|…)$/i, "$1");
  text = text.replace(/^([+-]?\d[\d.,]*\s*%?|\d+ (?:less|more|fewer))\.$/, "$1");
  if (text !== original) text = tidy(text).trim();
  if (text !== original) text = text.replace(/([.?]\s+)([a-z])/g, (_, gap: string, ch: string) => gap + ch.toUpperCase());
  const shouting = /[A-Z]{4}/.test(text) && text === text.toUpperCase() && !ctx.names.has(text) && (UI_WORD.test(text) || (text.includes(" ") && text.split(" ").length <= 6));
  if (shouting) text = sentenceCase(text, ctx.names);
  if (ctx.role !== "body") {
    // Links and labels in title case are often names, so only headings and calls to action change.
    if (!shouting && (ctx.role === "heading" ? titled : ACTION.test(text))) text = sentenceCase(text, ctx.names);
    if (/^[^.?]+\.$/.test(text) && !/\b(?:inc|ltd|co|etc)\.$/i.test(text)) text = text.slice(0, -1);
  }
  if (startedUpper && text) text = text.replace(/^([^A-Za-z]*)([a-z])/, (_, pre: string, ch: string) => (/\d/.test(pre) ? pre + ch : pre + ch.toUpperCase()));
  // Only typographic residue left, such as a lone dash after an emoji.
  if (/^[\s·•|:–—-]*$/.test(text)) text = "";
  return text ? lead + text + tail : "";
}

/** Words capitalised mid-sentence in body text, or used as the product name, are treated as names. */
export function learnNames(doc: Document): Set<string> {
  const names = new Set(["AI", "API", "CSS", "HTML", "GitHub", "Slack", "Google", "Stripe", "Figma", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday", "January", "February", "March", "April", "June", "July", "August", "September", "October", "November", "December"]);
  const add = (text: string) => {
    for (const w of stripEmoji(text).match(/[A-Za-z][\w'’-]*/g) ?? []) if (/^[A-Z]/.test(w)) names.add(w);
  };
  const brand = doc.querySelector(".logo, .brand, [class*=logo], [class*=brand], nav a, nav span, nav div:not(:has(*))");
  const brandText = (brand?.textContent ?? "").trim();
  if (brandText && brandText.split(/\s+/).length <= 3) add(brandText);
  const title = /^([\w. ]{2,24}?)\s*[|–—:-]\s/.exec(doc.title)?.[1];
  if (title) add(title);
  for (const p of doc.querySelectorAll("p, li")) {
    const text = (p.textContent ?? "").trim();
    if (isTitleCase(text) || text === text.toUpperCase()) continue;
    for (const m of text.matchAll(/[a-z,;] ([A-Z][\w'’-]+)/g)) names.add(m[1]);
  }
  return names;
}
