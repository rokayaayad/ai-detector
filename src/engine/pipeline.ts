import { auditSource } from "./audit";
import { type Direction, type World, suggestDirection } from "./direction";
import { type Change, improveSource, tokensFor } from "./improve";
import { exportCode, exportPage, previewHtml } from "./preview";
import { type Audit, PASSES, type Pass } from "./signs";
import { parseSource } from "./source";
import { fixContrast } from "./verify";

export interface CodeInput {
  html: string;
  css: string;
}

export interface CodeReport {
  audit: Audit;
  preview: string;
  direction: Direction;
  ranked: World[];
  notes: string[];
}

export interface CodeResult {
  audit: Audit;
  preview: string;
  code: string;
  page: string;
  changes: Change[];
  asks: string[];
}

export async function analyzeCode(input: CodeInput): Promise<CodeReport> {
  const source = parseSource(input.html, input.css);
  if (!source.doc.body.children.length && !source.doc.body.textContent?.trim()) throw new Error("There is nothing to audit in that code. Paste some HTML, or CSS with at least one class or element rule.");
  const audit = auditSource(source);
  const { direction, ranked } = suggestDirection(source);
  return { audit, preview: await previewHtml(source), direction, ranked, notes: source.notes };
}

export async function improveCode(input: CodeInput, direction: Direction, passes: Set<Pass>, verdict: Audit["verdict"]): Promise<CodeResult> {
  const source = parseSource(input.html, input.css);
  const { changes, asks } = improveSource(source, direction, { passes, verdict });
  if (passes.has("color")) {
    const fixed = await fixContrast(source, tokensFor(direction));
    if (fixed) changes.push({ pass: "color", where: `${fixed} text element${fixed > 1 ? "s" : ""}`, from: "too faint on the new surface", to: "contrast of 4.5 to 1 or more" });
  }
  const order = PASSES.map((p) => p.id);
  changes.sort((a, b) => order.indexOf(a.pass) - order.indexOf(b.pass));
  return { audit: auditSource(source), preview: await previewHtml(source), code: exportCode(source), page: await exportPage(source), changes, asks };
}
