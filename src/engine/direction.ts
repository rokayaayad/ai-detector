import { findColors, isChromatic, isPurple, isSemantic, readColor } from "./color";
import { cleanText, learnNames } from "./copy";
import type { Source } from "./source";

export interface Tokens {
  page: string; card: string; raised: string; line: string; ink: string; ink2: string; ink3: string;
  night: string; nightCard: string; nightRaised: string; nightLine: string; onNight: string; onNight2: string; onNight3: string;
  accent: string; accentInk: string; accentOnNight: string;
}

export interface World {
  id: string;
  name: string;
  character: string;
  world: string;
  signature: string;
  neutral: "stone" | "zinc" | "slate" | "neutral";
  accentFamily: string;
  sans: string;
  display: string;
  fontQuery: string;
  tokens: Tokens;
  words: RegExp;
}

const RAMPS = {
  graphite: { page: "#fafafa", card: "#ffffff", raised: "#f1f1f2", line: "#17171717", ink: "#171717", ink2: "#525252", ink3: "#6b6b6b", night: "#141415", nightCard: "#1b1b1d", nightRaised: "#252527", nightLine: "#ededed1a", onNight: "#ededed", onNight2: "#a9a9ae", onNight3: "#8f8f95" },
  warm: { page: "#f7f4ee", card: "#fdfbf7", raised: "#efe9df", line: "#1f1b1617", ink: "#1f1b16", ink2: "#5e554a", ink3: "#706759", night: "#161513", nightCard: "#1f1d1a", nightRaised: "#2a2724", nightLine: "#efe9de1a", onNight: "#efe9de", onNight2: "#b3ac9f", onNight3: "#968f84" },
  ink: { page: "#f5f7fa", card: "#ffffff", raised: "#eceff4", line: "#11182717", ink: "#111827", ink2: "#4b5565", ink3: "#616b7d", night: "#0b0d14", nightCard: "#141822", nightRaised: "#1e2330", nightLine: "#eef0f51a", onNight: "#eef0f5", onNight2: "#a9afbe", onNight3: "#868ea2" },
};

const tokens = (ramp: keyof typeof RAMPS, accent: string, accentInk: string, accentOnNight: string): Tokens => ({ ...RAMPS[ramp], accent, accentInk, accentOnNight });

export const WORLDS: World[] = [
  {
    id: "ledger", name: "Ledger", character: "exact, sober, a little old-fashioned", world: "The accounts desk: ruled paper, stamped receipts, figures in columns",
    signature: "A double rule under every total", neutral: "stone", accentFamily: "emerald", sans: "Instrument Sans", display: "Newsreader", fontQuery: "Instrument+Sans:wght@400;500;600&family=Newsreader:opsz,wght@6..72,400;6..72,500",
    tokens: tokens("warm", "#1f6b4a", "#1f6b4a", "#7cc4a0"), words: /\b(invoic\w*|payments?|bank\w*|financ\w*|tax(?:es)?|account(?:ing|ant)s?|payroll|expenses?|revenue|billing|budget\w*|invest\w*|money)\b/gi,
  },
  {
    id: "workshop", name: "Workshop", character: "technical, direct, dry", world: "The terminal and the workbench: logs, diffs, labelled parts",
    signature: "Keycaps for every shortcut", neutral: "zinc", accentFamily: "orange", sans: "Geist", display: "Geist", fontQuery: "Geist:wght@400;500;600",
    tokens: tokens("graphite", "#b8430f", "#b8430f", "#f0935f"), words: /\b(code|coding|developers?|apis?|deploy\w*|git\w*|sdk|debug\w*|terminal|engineers?|repos?|infrastructure|kubernetes|databases?|pull requests?|open source)\b/gi,
  },
  {
    id: "control-room", name: "Control room", character: "calm, precise, watchful", world: "Night shift in a control room: dials, traces, one lamp on",
    signature: "A status dot that is only ever live", neutral: "slate", accentFamily: "sky", sans: "IBM Plex Sans", display: "IBM Plex Sans", fontQuery: "IBM+Plex+Sans:wght@400;500;600",
    tokens: tokens("ink", "#1a5f8f", "#1a5f8f", "#7fbbe3"), words: /\b(monitor\w*|analytics|dashboards?|metrics|insights?|data|reports?|uptime|alerts?|security|observab\w*|tracking|performance)\b/gi,
  },
  {
    id: "studio", name: "Studio", character: "warm, tactile, opinionated", world: "A print studio: proofs on the wall, ink on fingers",
    signature: "Crop marks on the featured image", neutral: "neutral", accentFamily: "red", sans: "Instrument Sans", display: "Bricolage Grotesque", fontQuery: "Instrument+Sans:wght@400;500;600&family=Bricolage+Grotesque:opsz,wght@12..96,400;12..96,500",
    tokens: tokens("graphite", "#b3261e", "#b3261e", "#f08a80"), words: /\b(design\w*|creative|portfolios?|brand\w*|photo\w*|videos?|images?|art\w*|content|social media|marketing|campaigns?|agency)\b/gi,
  },
  {
    id: "garden", name: "Garden", character: "gentle, steady, plain-spoken", world: "A kitchen garden in the morning: soil, leaves, handwritten labels",
    signature: "Progress drawn as a row of planted days", neutral: "stone", accentFamily: "lime", sans: "Figtree", display: "Figtree", fontQuery: "Figtree:wght@400;500;600",
    tokens: tokens("warm", "#4a6421", "#4a6421", "#aac77a"), words: /\b(health\w*|wellness|fitness|habits?|meditat\w*|sleep|food|recipes?|meals?|nutrition|therap\w*|patients?|clinics?|doctors?|garden\w*|coffee|restaurants?)\b/gi,
  },
  {
    id: "reading-room", name: "Reading room", character: "quiet, literate, patient", world: "A library table: margins, index cards, pencil notes",
    signature: "Notes set in the margin", neutral: "stone", accentFamily: "amber", sans: "Instrument Sans", display: "Newsreader", fontQuery: "Instrument+Sans:wght@400;500;600&family=Newsreader:opsz,wght@6..72,400;6..72,500",
    tokens: tokens("warm", "#8a4b12", "#8a4b12", "#dfa96a"), words: /\b(writ(?:e|ing|ers?)|notes?|documents?|docs|read\w*|books?|learn\w*|courses?|stud(?:y|ents?)|teach\w*|lessons?|blog\w*|articles?|research|knowledge)\b/gi,
  },
  {
    id: "depot", name: "Depot", character: "busy, clear, practical", world: "The loading bay: route sheets, parcel labels, floor markings",
    signature: "A route line joining each step", neutral: "zinc", accentFamily: "teal", sans: "IBM Plex Sans", display: "IBM Plex Sans", fontQuery: "IBM+Plex+Sans:wght@400;500;600",
    tokens: tokens("graphite", "#0f625c", "#0f625c", "#74c2ba"), words: /\b(teams?|tasks?|projects?|workflows?|productiv\w*|collaborat\w*|schedul\w*|calendar|meetings?|shipping|orders?|delivery|logistics|travel|shop\w*|stores?|customers?|crm|sales)\b/gi,
  },
];

export interface Direction {
  world: World;
  product: string;
  /** The page's own accent, kept when it has one that is not default purple. */
  brand: string | null;
}

export function pageText(doc: Document): string {
  const copy = doc.body.cloneNode(true) as Element;
  for (const el of copy.querySelectorAll("script, style, svg, noscript")) el.remove();
  return `${doc.title} ${doc.querySelector('meta[name="description"]')?.getAttribute("content") ?? ""} ${copy.textContent}`.replace(/\s+/g, " ");
}

export function rankWorlds(text: string): World[] {
  const count = new Map(WORLDS.map((w) => [w.id, new Set((text.match(w.words) ?? []).map((m) => m.toLowerCase())).size * 2 + (text.match(w.words) ?? []).length]));
  const fallback = WORLDS.find((w) => w.id === "depot")!;
  // Team and workflow words are on every SaaS page, so they win only when nothing else is there.
  const value = (w: World) => (count.get(w.id) ?? 0) * (w === fallback ? 0.5 : 1) + (w === fallback ? 0.1 : 0);
  return [...WORLDS].sort((a, b) => value(b) - value(a));
}

function brandColor(source: Source): string | null {
  const tally = new Map<string, number>();
  for (const { root } of source.sheets)
    root.walkDecls(/^(background(-color)?|color|border-color|--.*)$/, (d) => {
      if (/gradient/.test(d.value)) return;
      for (const token of findColors(d.value)) {
        const c = readColor(token);
        if (c && c.a > 0.9 && c.c > 0.08 && c.l > 0.3 && c.l < 0.8 && isChromatic(c) && !isPurple(c) && !isSemantic(c)) tally.set(c.hex, (tally.get(c.hex) ?? 0) + 1);
      }
    });
  return [...tally].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

export function describeProduct(doc: Document): string {
  const candidates = [doc.querySelector('meta[name="description"]')?.getAttribute("content"), doc.querySelector("h1 ~ p, h1 + * p")?.textContent, doc.querySelector("h1")?.textContent, doc.title];
  for (const raw of candidates) {
    const text = cleanText((raw ?? "").replace(/\s+/g, " ").trim(), { names: learnNames(doc), role: "body" });
    if (text.length > 12) return text.length > 170 ? `${text.slice(0, 167).replace(/\s+\S*$/, "")}…` : text;
  }
  return "The page does not say what it does, so the direction comes from its wording alone";
}

export function suggestDirection(source: Source): { direction: Direction; ranked: World[] } {
  const ranked = rankWorlds(pageText(source.doc));
  return { direction: { world: ranked[0], product: describeProduct(source.doc), brand: brandColor(source) }, ranked };
}
