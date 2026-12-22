import { Check, Copy, Download } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { TEXT_VERDICTS, auditText } from "../text/audit";
import { toPlainText, writeDocx } from "../text/docx";
import { type TextResult, diffWords, improveText } from "../text/improve";
import { type Block, langOf } from "../text/model";
import { TEXT_SIGNS, type TextGroup, type TextSign } from "../text/rules";
import { Findings } from "./Findings";
import { Ruler } from "./Ruler";
import { ScoreHeader } from "./ScoreHeader";

const GROUPS: TextGroup[] = ["Phrasing", "Transitions", "Structure", "Substance"];
const STYLE: Record<Block["kind"], string> = {
  h1: "text-2xl leading-8 font-medium",
  h2: "text-xl leading-7 font-medium",
  h3: "text-lg leading-7 font-medium",
  p: "",
  bullet: "ps-5 relative before:absolute before:start-1 before:content-['•']",
  number: "ps-6 relative before:absolute before:start-0 before:content-[attr(data-n)]",
};

/** One sheet of text. Each block takes the direction of its own language. */
function Sheet({ label, blocks, children }: { label: string; blocks: Block[]; children: (index: number) => ReactNode }) {
  const numbers: number[] = [];
  blocks.forEach((b, i) => { numbers[i] = b.kind === "number" ? (numbers[i - 1] ?? 0) + 1 : 0; });
  return (
    <div tabIndex={0} role="group" aria-label={label} className="max-h-[720px] overflow-y-auto rounded-xl border border-line bg-sheet p-5 sm:p-8">
      <div className="mx-auto grid max-w-[68ch] grid-cols-1 gap-4">
        {blocks.map((b, i) => {
          const lang = langOf(b.text);
          return <div key={i} data-n={b.kind === "number" ? `${numbers[i]}.` : undefined} lang={lang} dir={lang === "ar" ? "rtl" : "ltr"} className={`min-w-0 break-words ${b.kind.startsWith("h") ? "" : lang === "ar" ? "text-[17px] leading-8" : "text-base leading-7"} ${STYLE[b.kind]}`}>{children(i)}</div>;
        })}
      </div>
    </div>
  );
}

interface Props { name: string; blocks: Block[]; notes: string[]; onReset: () => void }

export function TextReport({ name, blocks, notes, onReset }: Props) {
  const audit = useMemo(() => auditText(blocks), [blocks]);
  const [selected, setSelected] = useState<TextSign | null>(null);
  const [result, setResult] = useState<TextResult | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);

  const flagged = useMemo(() => {
    const map = new Map<number, TextSign[]>();
    for (const f of audit.findings) if (!selected || f.sign === selected) for (const h of f.hits) map.set(h.sentence, [...(map.get(h.sentence) ?? []), f.sign]);
    return map;
  }, [audit, selected]);

  const marked = (index: number) => {
    const { text } = blocks[index];
    const out: ReactNode[] = [];
    let at = 0;
    audit.sentences.forEach((s, i) => {
      if (s.block !== index) return;
      out.push(text.slice(at, s.start));
      const signs = flagged.get(i);
      out.push(signs ? <mark key={i} title={signs.map((x) => TEXT_SIGNS[x].name).join(", ")} className="bg-pencil/10 text-ink underline decoration-pencil decoration-[1.5px] underline-offset-4">{s.text}</mark> : s.text);
      at = s.end;
    });
    out.push(text.slice(at));
    return out;
  };

  const all = new Set(audit.findings.flatMap((f) => f.hits.map((h) => h.sentence))).size;
  const count = audit.sentences.length;
  return (
    <main className="pt-6 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p dir="auto" className="min-w-0 truncate font-mono text-sm text-ink-2">{name}</p>
        <button type="button" onClick={onReset} className="button button-quiet">Analyze another</button>
      </div>
      <ScoreHeader title="AI Score" score={audit.score} verdict={audit.verdict} copy={TEXT_VERDICTS} headingRef={heading} />
      <ul className="mt-6 grid max-w-[80ch] grid-cols-1 gap-1 text-sm text-ink-2">
        <li>{audit.words.toLocaleString("en")} {audit.words === 1 ? "word" : "words"}, {all} of {count} {count === 1 ? "sentence" : "sentences"} marked</li>
        {audit.words < 80 && <li>This is a short text, so treat the score as a rough hint.</li>}
        {notes.map((n) => <li key={n}>{n}</li>)}
      </ul>

      <div className="mt-10 grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Sheet label="Your text with flagged sentences marked" blocks={blocks}>{marked}</Sheet>
        <section className="lg:max-h-[720px] lg:overflow-y-auto lg:pr-2">
          <h2 className="mb-4 text-lg font-medium">Findings</h2>
          <Findings
            order={GROUPS}
            items={audit.findings.map(({ sign, hits }) => ({ id: sign, ...TEXT_SIGNS[sign], hits: hits.map((h) => ({ where: h.what, what: audit.sentences[h.sentence].text })) }))}
            selected={selected}
            onSelect={setSelected}
          />
        </section>
      </div>

      {audit.findings.length > 0 && (
        <button type="button" onClick={() => setResult(improveText(blocks))} className="button button-primary mt-8 h-11 px-5">Generate improved version</button>
      )}
      {result && <Improved name={name} blocks={blocks} before={audit.score} result={result} />}
    </main>
  );
}

function Improved({ name, blocks, before, result }: { name: string; blocks: Block[]; before: number; result: TextResult }) {
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
  const [failed, setFailed] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const diffs = useMemo(() => blocks.map((b, i) => diffWords(b.text, result.blocks[i].text)), [blocks, result]);
  const kept = result.blocks.filter((b) => b.text);

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [result]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(toPlainText(kept));
      setCopied("yes");
    } catch {
      setCopied("failed");
    }
    setTimeout(() => setCopied(null), 2500);
  };
  const download = async () => {
    try {
      const url = URL.createObjectURL(await writeDocx(kept));
      const a = document.createElement("a");
      a.href = url;
      a.download = /\.docx$/i.test(name) ? name.replace(/\.docx$/i, "-improved.docx") : "improved-text.docx";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  };

  return (
    <section aria-labelledby="improved" className="mt-16">
      <div className="grid grid-cols-1 items-end gap-x-12 gap-y-4 lg:grid-cols-2">
        <h2 id="improved" ref={heading} tabIndex={-1} className="scroll-mt-6 text-[28px] leading-9 font-medium outline-none">Before and after</h2>
        <Ruler marks={[{ value: before, label: "Before", muted: true }, { value: result.audit.score, label: "After" }]} />
      </div>
      <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-2">Removed words are struck through. New words are underlined</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={copy} className="button button-quiet">
            {copied === "yes" ? <Check size={16} strokeWidth={1.5} aria-hidden="true" /> : <Copy size={16} strokeWidth={1.5} aria-hidden="true" />}
            <span aria-live="polite">{copied === "yes" ? "Copied" : copied === "failed" ? "Copy was blocked" : "Copy text"}</span>
          </button>
          <button type="button" onClick={download} className="button button-primary"><Download size={16} strokeWidth={1.5} aria-hidden="true" />Download .docx</button>
        </div>
      </div>
      {failed && <p role="alert" className="mt-3 text-sm text-pencil">The Word file could not be created. Copy the text instead</p>}
      <div className="mt-4 grid grid-cols-1 items-start gap-4 md:grid-cols-2">
        {(["Before", "After"] as const).map((side) => (
          <figure key={side} className="min-w-0">
            <figcaption className="mb-2 text-sm font-medium text-ink-2">{side}</figcaption>
            <Sheet label={side} blocks={side === "Before" ? blocks : result.blocks}>
              {(i) => diffs[i].filter((p) => p.kind !== (side === "Before" ? "new" : "gone")).map((p, n) =>
                p.kind === "same" || !p.text.trim() ? p.text
                  : p.kind === "gone" ? <del key={n} className="text-pencil decoration-1">{p.text}</del>
                  : <ins key={n} className="underline decoration-ink-3 decoration-[1.5px] underline-offset-4">{p.text}</ins>)}
            </Sheet>
          </figure>
        ))}
      </div>
      {result.asks.length > 0 && (
        <section className="mt-12 max-w-[80ch]">
          <h3 className="text-lg font-medium">Left for you</h3>
          <ul className="mt-3">{result.asks.map((a) => <li key={a} dir="auto" className="border-t border-line py-3 text-left">{a}</li>)}</ul>
        </section>
      )}
    </section>
  );
}
