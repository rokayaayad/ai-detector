import { converter, formatHex, parse, wcagContrast } from "culori";

const toOklch = converter("oklch");

export interface Color {
  l: number;
  c: number;
  h: number;
  a: number;
  hex: string;
}

export function readColor(input: string): Color | null {
  // Compiled Tailwind v3 writes `rgb(168 85 247 / var(--tw-bg-opacity, 1))`, which no parser accepts.
  const value = input.trim().replace(/\s*\/\s*var\([^()]*\)/, "");
  if (!value || /^(currentcolor|inherit|initial|unset|none|auto)$/i.test(value)) return null;
  const parsed = parse(value);
  if (!parsed) return null;
  const lch = toOklch(parsed);
  return { l: lch.l ?? 0, c: lch.c ?? 0, h: ((lch.h ?? 0) + 360) % 360, a: lch.alpha ?? 1, hex: formatHex(parsed) ?? "#000000" };
}

const COLOR_TOKEN = /#[0-9a-f]{3,8}\b|(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\((?:[^()]|\([^()]*\))*\)|\b(?:white|black|purple|violet|indigo|magenta|fuchsia|blueviolet|darkviolet|mediumpurple|rebeccapurple|orchid|pink|hotpink|deeppink|blue|royalblue|dodgerblue|cyan|aqua|teal|red|crimson|orange|gold|yellow|green|lime|gr[ae]y|silver|whitesmoke|lavender|navy|midnightblue|transparent)\b/gi;

export const findColors = (value: string): string[] => value.match(COLOR_TOKEN) ?? [];
export const replaceColors = (value: string, fn: (token: string) => string): string => value.replace(COLOR_TOKEN, fn);

export const isChromatic = (c: Color) => c.c > 0.045;
/** Indigo through fuchsia: the band generated pages reach for by default. */
export const isPurple = (c: Color) => c.h >= 270 && c.h <= 335 && c.c > 0.05;
export const isSemantic = (c: Color) => c.c > 0.09 && ((c.h >= 18 && c.h <= 32) || (c.h >= 135 && c.h <= 168));

export const hueGap = (a: Color, b: Color) => {
  const d = Math.abs(a.h - b.h) % 360;
  return d > 180 ? 360 - d : d;
};

export type GradientKind = "purple" | "hue" | "wash" | "tone" | null;

export function gradientKind(value: string): GradientKind {
  if (!/gradient\(/i.test(value)) return null;
  const all = findColors(value).map(readColor).filter((c): c is Color => !!c);
  const vivid = all.filter((c) => c.a > 0.02 && isChromatic(c));
  if (/radial-gradient/i.test(value) && vivid.length && all.some((c) => c.a < 0.05)) return "wash";
  if (vivid.length < 2) return "tone";
  if (vivid.some(isPurple)) return "purple";
  const spread = Math.max(...vivid.flatMap((a) => vivid.map((b) => hueGap(a, b))));
  return spread > 28 ? "hue" : "tone";
}

export const contrast = (a: string, b: string) => wcagContrast(a, b);
