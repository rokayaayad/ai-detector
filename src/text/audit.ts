import type { Verdict } from "../engine/signs";
import { type Block, type Sentence, sentencesOf, wordsOf } from "./model";
import { RULES, TEXT_SIGNS, type TextSign } from "./rules";

export interface TextHit { sentence: number; what: string }
export interface TextFinding { sign: TextSign; hits: TextHit[]; points: number }
export interface TextAudit { score: number; verdict: Verdict; findings: TextFinding[]; sentences: Sentence[]; words: number }

const EN_STOP = new Set("a an the and or but of to in on at for with by from as is are was were be been it its this that these those they we you he she his her their our your i not no so if than then can will would could may has have had do does did which who what when where how there here into about over more most all some any each also".split(" "));
const AR_STOP = new Set("في من على إلى الى عن أن ان إن هذا هذه ذلك تلك التي الذي ما لا لم لن قد كان كانت هو هي كما أو او ثم بل حيث بين كل بعد قبل مع عند غير".split(" "));
const norm = (w: string) => w.toLowerCase().replace(/[\u064B-\u0652\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/’/g, "'");
const isStop = (w: string) => EN_STOP.has(w) || AR_STOP.has(w) || w.length < 3;

/** Neighbours whose lengths barely move: four within a paragraph, or eight across the text. */
export function uniformRuns(sentences: Sentence[], across = false): number[][] {
  const runs: number[][] = [];
  let run: number[] = [];
  const close = () => {
    if (run.length >= (across ? 8 : 4)) runs.push(run);
    run = [];
  };
  sentences.forEach((s, i) => {
    if (!across && run.length && sentences[run[0]].block !== s.block) close();
    const lengths = [...run.map((j) => sentences[j].words.length), s.words.length];
    const mean = lengths.reduce((a, b) => a + b, 0) / lengths.length;
    if (run.length && lengths.some((n) => Math.abs(n - mean) > Math.max(2, mean * 0.2))) close();
    if (s.words.length >= 5) run.push(i);
    else close();
  });
  close();
  return runs;
}

const TRIPLET = /[\p{L}\p{M}'’-]+(?: [\p{L}\p{M}'’-]+){0,3}, [\p{L}\p{M}'’-]+(?: [\p{L}\p{M}'’-]+){0,3}, and [\p{L}'’-]+/iu;
export const DASH = /(?<=[\p{L}\p{N}\p{M}"”)]) ?[—–] ?(?=[\p{L}"“(])| - (?=\p{L})/gu;

export function auditText(blocks: Block[]): TextAudit {
  const sentences = sentencesOf(blocks);
  const hits = new Map<TextSign, TextHit[]>();
  const add = (sign: TextSign, sentence: number, what: string) => {
    const list = hits.get(sign) ?? [];
    const last = list.find((h) => h.sentence === sentence);
    if (last) {
      if (!last.what.includes(what)) last.what += `, ${what}`;
    } else list.push({ sentence, what });
    hits.set(sign, list);
  };

  sentences.forEach((s, i) => {
    for (const rule of RULES) {
      if (rule.lang !== s.lang) continue;
      for (const m of s.text.matchAll(rule.re)) add(rule.sign, i, m[0].trim().replace(/[،,:]$/, "").slice(0, 70));
    }
  });

  const dashed = sentences.map((s, i) => ({ i, n: s.text.match(DASH)?.length ?? 0 })).filter((d) => d.n);
  if (dashed.length >= 2 && dashed.length / sentences.length > 0.15) for (const d of dashed) add("dash", d.i, `${d.n} ${d.n > 1 ? "dashes" : "dash"}`);

  for (const i of new Set([...uniformRuns(sentences), ...uniformRuns(sentences, true)].flat())) add("uniform", i, `${sentences[i].words.length} words`);

  const openings = new Map<string, number[]>();
  sentences.forEach((s, i) => {
    if (s.words.length > 3) {
      const key = s.words.slice(0, 2).map(norm).join(" ");
      openings.set(key, [...(openings.get(key) ?? []), i]);
    }
  });
  for (const [key, at] of openings) if (at.length >= 3 && at.length / sentences.length > 0.12) for (const i of at) add("opening", i, key);

  const phrases = new Map<string, Set<number>>();
  sentences.forEach((s, i) => {
    const words = s.words.map(norm);
    for (let n = 0; n + 3 <= words.length; n++) {
      const gram = words.slice(n, n + 3);
      if (gram.filter((w) => !isStop(w)).length < 2) continue;
      const key = gram.join(" ");
      phrases.set(key, (phrases.get(key) ?? new Set()).add(i));
    }
  });
  for (const [key, at] of phrases) if (at.size >= 3) for (const i of at) add("repeat", i, key);

  const triplets = sentences.flatMap((s, i) => (TRIPLET.test(s.text) ? [i] : []));
  if (triplets.length >= 3 && triplets.length / sentences.length > 0.25) for (const i of triplets) add("triplet", i, TRIPLET.exec(sentences[i].text)![0]);

  // Points per sentence, so a long report is not punished for its length. Short texts are
  // measured as if they had six sentences, because one phrase in one line proves little.
  const size = Math.max(6, sentences.length);
  const findings = [...hits].map(([sign, list]) => ({ sign, hits: list, points: (TEXT_SIGNS[sign].weight * list.length) / size })).sort((a, b) => b.points - a.points);
  const total = findings.reduce((sum, f) => sum + f.points, 0);
  const score = Math.round(100 * (1 - Math.exp(-total / 1.1)));
  return { score, verdict: score < 12 ? "none" : score < 45 ? "light" : "heavy", findings, sentences, words: blocks.reduce((n, b) => n + wordsOf(b.text).length, 0) };
}

export const TEXT_VERDICTS: Record<Verdict, { name: string; line: string }> = {
  none: { name: "Few AI patterns", line: "The phrasing varies and says things directly. Little needs to change." },
  light: { name: "Some AI patterns", line: "A few habits of generated text show up. The rewrite touches only the marked sentences." },
  heavy: { name: "Strong AI patterns", line: "Stock phrases and even rhythm run through the text. Most of them can be fixed without changing what it says." },
};
