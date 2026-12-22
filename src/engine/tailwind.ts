import { compile } from "tailwindcss";
import preflight from "tailwindcss/preflight.css?raw";
import theme from "tailwindcss/theme.css?raw";

export interface Utility {
  raw: string;
  variants: string[];
  base: string;
}

/** Splits `md:hover:bg-white/10` into variants and base without breaking on colons inside brackets. */
export function parseUtility(raw: string): Utility {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of raw) {
    if (ch === "[" || ch === "(") depth++;
    if (ch === "]" || ch === ")") depth--;
    if (ch === ":" && depth === 0) {
      parts.push(current);
      current = "";
    } else current += ch;
  }
  return { raw, variants: parts, base: current.replace(/^!|!$/g, "") };
}

const COMMON = /^(?:-?[mp][trblxyse]?-(?:\d|\[|auto|px)|gap-|space-[xy]-|text-(?:xs|sm|base|lg|\dxl|xl|center|white|\w+-\d{2,3})|bg-(?:white|black|\w+-\d{2,3}|gradient|linear)|font-(?:bold|semibold|medium|extrabold|black)|rounded(?:-|$)|(?:max-|min-)?[wh]-|grid-cols-|items-|justify-|flex-col|shadow(?:-|$)|border-\w+-\d{2,3}|from-|to-|via-)/;

export function usesTailwind(doc: Document): boolean {
  let hits = 0;
  for (const el of doc.querySelectorAll("[class]")) {
    for (const token of el.classList) if (COMMON.test(parseUtility(token).base)) hits++;
    if (hits >= 6) return true;
  }
  // A small snippet can be Tailwind with only a handful of utilities.
  return hits >= 2 && !doc.querySelector("style");
}

export const classesOf = (root: ParentNode) => {
  const found = new Set<string>();
  for (const el of root.querySelectorAll("[class]")) for (const token of el.classList) found.add(token);
  return [...found];
};

/** Tailwind v3 drew borders in gray-200 by default and v4 uses the text color. Pages expect v3. */
const BORDER_COMPAT = "*, ::before, ::after { border-color: #e5e7eb; }";

/** Compiles the utilities a page uses to plain CSS, in the browser, with no CDN script. */
export async function compileUtilities(candidates: string[], withPreflight: boolean): Promise<string> {
  if (!candidates.length) return "";
  const source = `${theme}\n${withPreflight ? `${preflight}\n${BORDER_COMPAT}` : ""}\n@tailwind utilities;`;
  const compiler = await compile(source, {
    loadStylesheet: async (id: string, base: string) => ({ path: id, base, content: "" }),
  });
  return compiler.build(candidates);
}
