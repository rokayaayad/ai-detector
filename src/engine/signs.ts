export type Pass = "spacing" | "color" | "icons" | "copy" | "type" | "layout" | "details" | "motion";

export const PASSES: { id: Pass; name: string }[] = [
  { id: "spacing", name: "Spacing" },
  { id: "color", name: "Color" },
  { id: "icons", name: "Icons" },
  { id: "copy", name: "Copy" },
  { id: "type", name: "Type" },
  { id: "layout", name: "Layout" },
  { id: "details", name: "Details" },
  { id: "motion", name: "Motion" },
];

interface Sign {
  pass: Pass;
  /** Points when the sign is all over the page. One hit counts for about half. */
  weight: number;
  name: string;
  fix: string;
}

/** Condensed from unslop's signs.md. Weights are this app's own. */
export const SIGNS = {
  "purple-gradient": { pass: "color", weight: 24, name: "Purple gradient", fix: "One flat surface, with the accent kept for actions" },
  "hue-gradient": { pass: "color", weight: 10, name: "Hue to hue gradient", fix: "One flat color" },
  "gradient-text": { pass: "color", weight: 11, name: "Gradient text", fix: "Solid text color" },
  "purple-accent": { pass: "color", weight: 9, name: "Default purple accent", fix: "An accent taken from what the product does" },
  glow: { pass: "color", weight: 9, name: "Colored glow", fix: "Hairline borders and surface steps for depth" },
  blob: { pass: "color", weight: 9, name: "Blurred color blob", fix: "Plain background" },
  glass: { pass: "color", weight: 5, name: "Glass card", fix: "Plain raised surface" },
  "emoji-icon": { pass: "icons", weight: 14, name: "Emoji as icon", fix: "One line icon set, or nothing" },
  "emoji-text": { pass: "icons", weight: 9, name: "Emoji in text", fix: "Text without decoration" },
  hype: { pass: "copy", weight: 13, name: "Hype wording", fix: "Say what it does in plain words" },
  "generic-headline": { pass: "copy", weight: 9, name: "Headline fits any product", fix: "Name what it does and for whom" },
  claim: { pass: "copy", weight: 8, name: "Claim without a source", fix: "Cite it or remove it" },
  exclaim: { pass: "copy", weight: 5, name: "Exclamation marks", fix: "Plain statement" },
  greeting: { pass: "copy", weight: 5, name: "Greeting as headline", fix: "Title the page by its content" },
  mock: { pass: "copy", weight: 4, name: "Placeholder data", fix: "Real or plausible data" },
  "heavy-type": { pass: "type", weight: 6, name: "Extra bold headings", fix: "Weight 500, with hierarchy from size" },
  "tracked-caps": { pass: "type", weight: 6, name: "Uppercase tracked labels", fix: "Sentence case, normal spacing" },
  "title-case": { pass: "type", weight: 3, name: "Title Case Headings", fix: "Sentence case" },
  "off-grid": { pass: "spacing", weight: 8, name: "Off-grid spacing", fix: "Steps of 4px" },
  "uneven-siblings": { pass: "spacing", weight: 7, name: "Uneven sibling spacing", fix: "Same thing, same padding" },
  "spacing-sprawl": { pass: "spacing", weight: 5, name: "Too many spacing values", fix: "A short scale used everywhere" },
  centered: { pass: "layout", weight: 5, name: "Everything centered", fix: "Left aligned text on one edge" },
  "button-pile": { pass: "layout", weight: 4, name: "Too many hero actions", fix: "One primary, at most one secondary" },
  "hero-badge": { pass: "details", weight: 6, name: "Pill badge above headline", fix: "Remove it" },
  "card-trio": { pass: "layout", weight: 7, name: "Identical feature cards", fix: "Fewer features with concrete copy" },
  pills: { pass: "details", weight: 5, name: "Pill shaped everything", fix: "Radius by size, 8 to 16px" },
  loops: { pass: "motion", weight: 6, name: "Looping animation", fix: "Static unless something is live" },
  "hover-lift": { pass: "motion", weight: 4, name: "Scale or lift on hover", fix: "A quick color change" },
  "transition-all": { pass: "motion", weight: 2, name: "transition: all", fix: "Name the properties" },
} as const satisfies Record<string, Sign>;

export type SignId = keyof typeof SIGNS;

export interface Hit {
  where: string;
  what: string;
  /** Stamp ids of the elements this hit covers, for the redline overlay. */
  ids: string[];
  /** Region in screenshot pixels, when there is no DOM. */
  box?: { x: number; y: number; w: number; h: number };
}

export interface Finding {
  sign: SignId;
  hits: Hit[];
  points: number;
}

export type Verdict = "none" | "light" | "heavy";

export interface Audit {
  score: number;
  verdict: Verdict;
  findings: Finding[];
}

export function score(hits: Map<SignId, Hit[]>): Audit {
  const findings: Finding[] = [];
  let total = 0;
  for (const [sign, list] of hits) {
    if (!list.length) continue;
    const points = SIGNS[sign].weight * (1 - 0.5 ** list.length);
    total += points;
    findings.push({ sign, hits: list, points });
  }
  findings.sort((a, b) => b.points - a.points);
  // Saturating curve. The divisor is set so busy hand-made sites (PyPI, Node.js) stay in the light band.
  const value = Math.round(100 * (1 - Math.exp(-total / 60)));
  return { score: value, verdict: value < 12 ? "none" : value < 45 ? "light" : "heavy", findings };
}

export const VERDICTS: Record<Verdict, { name: string; line: string }> = {
  none: { name: "No real slop", line: "This reads as a deliberate design. Leave it alone, or take the small fixes below." },
  light: { name: "Light slop", line: "Mostly designed, with a few signs left. The rewrite keeps your palette and layout and fixes only these." },
  heavy: { name: "Heavy slop", line: "Signs across several layers. The rewrite sets a new direction and works through every pass." },
};
