import { type TextAudit, DASH, auditText, uniformRuns } from "./audit";
import { type Block, langOf, sentencesOf } from "./model";
import { RULES, type Rule } from "./rules";

export interface TextResult { blocks: Block[]; audit: TextAudit; asks: string[] }

const upper = (s: string) => s.replace(/^(["“'(]*)(\p{Ll})/u, (_, q: string, c: string) => q + c.toUpperCase());
const startsSentence = (before: string) => /(?:^|[.!?…]["'”’)]*\s+)["“'(]*$/.test(before);

/** Swaps one phrase and repairs only what the swap touched: the capital, the article before it and double spaces. */
function applyRule(text: string, rule: Rule): string {
  if (rule.to === undefined) return text;
  let out = "";
  let at = 0;
  for (const m of text.matchAll(rule.re)) {
    const groups = m.slice(1);
    let next = typeof rule.to === "string" ? rule.to : rule.to(...groups);
    out += text.slice(at, m.index);
    at = m.index + m[0].length;
    if (rule.lang === "en") {
      const following = next || text.slice(at);
      out = out.replace(/\b(a)n?( )$/i, (_, a: string, gap: string) => (/^(?:[aeio]|u(?!ni|se|sua|ser))/i.test(following) ? `${a}n${gap}` : a + gap));
      if (startsSentence(out)) {
        if (next) next = upper(next);
        else {
          const rest = /^(["“'(]*)(\p{Ll})/u.exec(text.slice(at));
          if (rest) {
            next = rest[1] + rest[2].toUpperCase();
            at += rest[0].length;
          }
        }
      }
    }
    out += next;
  }
  return out + text.slice(at);
}

function undash(text: string, lang: "en" | "ar"): string {
  const comma = lang === "ar" ? "، " : ", ";
  return sentencesOf([{ kind: "p", text }]).map((s) => {
    const count = s.text.match(DASH)?.length ?? 0;
    if (!count) return s.text;
    return s.text.replace(DASH, (_m, index: number) => {
      const rest = s.text.slice(index).replace(/^\s*[—–-]\s*/, "");
      // A lone dash before a full clause is really a full stop.
      return count === 1 && /^(?:it|this|that|they|we|you|he|she|these|those)(?:['’]\w+| \w+)/i.test(rest) ? ". \u0000" : comma;
    }).replace(/\u0000(\p{Ll})/gu, (_, c: string) => c.toUpperCase()).replace(/\u0000/g, "");
  }).join(" ");
}

const EN_JOIN = /^(?:It|They|This|These|That|We|You|He|She|Its|Their|Our)\b/;
const AR_JOIN = /^(?:هو|هي|هم|هذا|هذه|ذلك|تلك|كما|يمكن|تساعد|يساعد|توفر|يوفر|تسمح|يسمح)(?=\s)/;

/** Breaks an even rhythm by joining some neighbours and splitting overlong sentences at a clause. */
function vary(text: string): string {
  let sentences = sentencesOf([{ kind: "p", text }]);
  const joined = new Set<number>();
  for (const run of uniformRuns(sentences)) {
    let last = -3;
    for (const i of run.slice(0, -1)) {
      const [a, b] = [sentences[i], sentences[i + 1]];
      if (i - last < 3 || a.words.length + b.words.length > 34 || !/[^.]\.$/.test(a.text)) continue;
      if (!(b.lang === "ar" ? AR_JOIN : EN_JOIN).test(b.text)) continue;
      joined.add(i);
      last = i;
    }
  }
  if (joined.size) {
    let out = "";
    sentences.forEach((s, i) => {
      const next = joined.has(i) ? s.text.slice(0, -1) + (s.lang === "ar" ? "، و" : ", and ") : `${s.text} `;
      out += joined.has(i - 1) && s.lang === "en" ? next.replace(/^\p{Lu}/u, (c) => c.toLowerCase()) : next;
    });
    text = out.trim();
    sentences = sentencesOf([{ kind: "p", text }]);
  }
  return sentences.map((s) => {
    if (s.words.length < 30) return s.text;
    const cuts = s.lang === "ar" ? [...s.text.matchAll(/(؛\s+|،\s+)(?=(?:كما|وهذا|وهذه|ولذلك|لذلك)\s)/g)] : [...s.text.matchAll(/(?:;\s+|,\s+and\s+)(?=(?:it|they|this|these|we|you|he|she)\s+(?!and\b))/gi)];
    const middle = cuts.sort((p, q) => Math.abs(p.index - s.text.length / 2) - Math.abs(q.index - s.text.length / 2))[0];
    if (!middle || middle.index < s.text.length * 0.25 || middle.index > s.text.length * 0.75) return s.text;
    const rest = s.text.slice(middle.index + middle[0].length);
    return `${s.text.slice(0, middle.index)}. ${s.lang === "ar" ? rest : upper(rest)}`;
  }).join(" ");
}

export function improveText(blocks: Block[]): TextResult {
  const before = auditText(blocks);
  const even = before.findings.some((f) => f.sign === "uniform");
  const dashes = before.findings.some((f) => f.sign === "dash");
  const next = blocks.map(({ kind, text }): Block => {
    if (/^h/.test(kind)) return { kind, text };
    let out = text;
    // Patterns are written in one script each, so running both sets is safe in mixed paragraphs.
    for (const rule of RULES) out = applyRule(out, rule);
    if (dashes) out = undash(out, langOf(out));
    if (even && kind === "p") out = vary(out);
    if (out !== text) out = out.replace(/[ \t]{2,}/g, " ").replace(/ +([,.;:!?،؛؟])/g, "$1").trim();
    return { kind, text: out };
  });

  const audit = auditText(next);
  const asks: string[] = [];
  const quote = (i: number) => {
    const s = audit.sentences[i].text;
    return `“${s.length > 90 ? `${s.slice(0, 88).replace(/\s+\S*$/, "")}…` : s}”`;
  };
  for (const f of audit.findings) {
    const phrases = [...new Set(f.hits.map((h) => h.what))].slice(0, 4).map((w) => `“${w}”`).join(", ");
    if (f.sign === "vague") asks.push(`Name the source, or cut the claim: ${phrases}`);
    else if (f.sign === "repeat") asks.push(`These phrases come up three times or more: ${phrases}`);
    else if (f.sign === "opening") asks.push(`${f.hits.length} sentences start the same way: ${phrases}`);
    else if (f.sign === "triplet") asks.push(`${f.hits.length} sentences list three things. Cut some lists to the items that matter`);
    else if (f.sign === "uniform") asks.push(`${f.hits.length} sentences in a row are still about the same length. Shorten one near ${quote(f.hits[0].sentence)}`);
    else if (f.sign !== "dash") asks.push(`Reword in your own terms: ${phrases}`);
  }
  if (before.verdict !== "none") asks.push("Add one detail only you know, such as a number, a name or an example. No rule can supply that");
  return { blocks: next, audit, asks };
}

export interface Piece { text: string; kind: "same" | "gone" | "new" }

/** Word-level difference between two versions of a block. */
export function diffWords(a: string, b: string): Piece[] {
  const split = (s: string) => s.match(/\s+|[^\s]+/g) ?? [];
  const [x, y] = [split(a), split(b)];
  if (a === b) return a ? [{ text: a, kind: "same" }] : [];
  if (x.length * y.length > 4_000_000) return [{ text: a, kind: "gone" }, { text: b, kind: "new" }];
  const w = y.length + 1;
  const table = new Uint16Array((x.length + 1) * w);
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) table[i * w + j] = x[i] === y[j] ? table[(i + 1) * w + j + 1] + 1 : Math.max(table[(i + 1) * w + j], table[i * w + j + 1]);
  const out: Piece[] = [];
  const push = (text: string, kind: Piece["kind"]) => {
    const last = out.at(-1);
    if (last?.kind === kind) last.text += text;
    else out.push({ text, kind });
  };
  let [i, j] = [0, 0];
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && x[i] === y[j]) {
      push(x[i++], "same");
      j++;
    } else if (j >= y.length || (i < x.length && table[(i + 1) * w + j] >= table[i * w + j + 1])) push(x[i++], "gone");
    else push(y[j++], "new");
  }
  return out;
}
