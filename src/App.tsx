import { useEffect, useMemo, useRef, useState } from "react";
import type { Direction, World } from "./engine/direction";
import { type CodeInput, type CodeResult, analyzeCode, improveCode } from "./engine/pipeline";
import { type Audit, PASSES, type Pass, SIGNS, type SignId, VERDICTS } from "./engine/signs";
import landing from "./samples/landing.html?raw";
import plain from "./samples/plain.html?raw";
import { DirectionPanel } from "./ui/DirectionPanel";
import { Findings } from "./ui/Findings";
import { Frame, type Redline } from "./ui/Frame";
import { InputPanel, type Request } from "./ui/InputPanel";
import { Result } from "./ui/Result";
import { ScoreHeader } from "./ui/ScoreHeader";
import { TextReport } from "./ui/TextReport";
import type { Block } from "./text/model";

interface Report {
  name: string;
  audit: Audit;
  before: { html?: string; image?: { url: string; width: number; height: number } };
  input: CodeInput;
  direction: Direction;
  ranked: World[];
  notes: string[];
}

interface TextInput { name: string; blocks: Block[]; notes: string[] }

const ALL_PASSES = new Set<Pass>(PASSES.map((p) => p.id));

/** By default the clearest findings each get one box. A selected finding shows everywhere it occurs. */
function redlinesFor(audit: Audit, selected: SignId | null): Redline[] {
  if (selected) {
    const finding = audit.findings.find((f) => f.sign === selected);
    return (finding?.hits ?? []).slice(0, 14).map((h, i) => ({ key: `${selected}-${i}`, label: SIGNS[selected].name, ids: h.ids, box: h.box }));
  }
  const used = new Set<string>();
  const out: Redline[] = [];
  for (const f of audit.findings) {
    const hit = f.hits.find((h) => (h.box && !used.has(JSON.stringify(h.box))) || h.ids.some((id) => id !== "0" && !used.has(id)));
    if (!hit) continue;
    const id = hit.ids.find((x) => x !== "0" && !used.has(x));
    used.add(id ?? JSON.stringify(hit.box));
    out.push({ key: f.sign, label: SIGNS[f.sign].name, ids: id ? [id] : [], box: hit.box });
    if (out.length === 6) break;
  }
  return out;
}

export function App() {
  const [report, setReport] = useState<Report | null>(null);
  const [text, setText] = useState<TextInput | null>(null);
  const [result, setResult] = useState<CodeResult | null>(null);
  const [passes, setPasses] = useState(ALL_PASSES);
  const [selected, setSelected] = useState<SignId | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = useRef(0);
  const heading = useRef<HTMLHeadingElement>(null);

  const image = report?.before.image?.url;
  useEffect(() => () => void (image && URL.revokeObjectURL(image)), [image]);

  async function work(label: string, job: (current: () => boolean) => Promise<void>) {
    const id = ++run.current;
    const current = () => run.current === id;
    setBusy(label);
    setError(null);
    try {
      await job(current);
    } catch (e) {
      if (current()) setError(e instanceof Error ? e.message : "Something went wrong. Try again");
    } finally {
      if (current()) setBusy(null);
    }
  }

  const show = (next: Report) => {
    setReport(next);
    setResult(null);
    setSelected(null);
    setPasses(ALL_PASSES);
    window.scrollTo(0, 0);
    requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }));
  };

  const analyzeText = (request: Extract<Request, { kind: "text" }>) =>
    work(request.file ? "Reading the document" : "Analyzing", async (current) => {
      let next: TextInput;
      if (request.file) {
        const { readDocx } = await import("./text/docx");
        next = { name: request.file.name, ...(await readDocx(request.file)) };
      } else {
        const { parseText } = await import("./text/model");
        next = { name: request.name ?? "Pasted text", blocks: parseText(request.text), notes: [] };
        if (!next.blocks.length) throw new Error("There are no words in that text yet.");
      }
      if (!current()) return;
      setText(next);
      window.scrollTo(0, 0);
    });

  const analyze = (request: Request) => {
    if (request.kind === "text") return analyzeText(request);
    return analyzePage(request);
  };

  const analyzePage = (request: Exclude<Request, { kind: "text" }>) =>
    work(request.kind === "url" ? "Reading the page" : request.kind === "shot" ? "Reading the image" : "Auditing", async (current) => {
      if (request.kind === "shot") {
        const { analyzeShot } = await import("./screenshot/analyze");
        const shot = await analyzeShot(request.file, (p) => current() && setBusy(`Reading the text, ${Math.round(p * 100)}%`));
        if (current()) show({ name: request.file.name || "Pasted image", audit: shot.audit, before: { image: shot.image }, input: { html: shot.html, css: "" }, direction: shot.direction, ranked: shot.ranked, notes: shot.notes });
        return;
      }
      let input: CodeInput = { html: "", css: "" };
      let name = "Pasted code";
      let notes: string[] = [];
      if (request.kind === "url") {
        const response = await fetch("/api/snapshot", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: request.url }) }).catch(() => null);
        const data = await response?.json().catch(() => null);
        if (!response || !data) throw new Error("Addresses need the app's own server, and it did not answer. Paste the page's code instead");
        if (!response.ok) throw new Error(data.error);
        input = { html: data.html, css: "" };
        name = data.url;
        notes = data.notes;
        if (current()) setBusy("Auditing");
      } else input = { html: request.html, css: request.css };
      const code = await analyzeCode(input);
      if (current()) show({ name, audit: code.audit, before: { html: code.preview }, input, direction: code.direction, ranked: code.ranked, notes: [...notes, ...code.notes] });
    });

  const sample = (which: "landing" | "plain") =>
    work("Auditing", async (current) => {
      const input = { html: which === "landing" ? landing : plain, css: "" };
      const code = await analyzeCode(input);
      if (current()) show({ name: which === "landing" ? "Sample: Tailwind landing page" : "Sample: plain CSS page", audit: code.audit, before: { html: code.preview }, input, direction: code.direction, ranked: code.ranked, notes: code.notes });
    });

  const generate = () =>
    report && work("Generating", async (current) => {
      const next = report.before.image
        ? await improveCode(report.input, report.direction, ALL_PASSES, "heavy")
        : await improveCode(report.input, report.direction, passes, report.audit.verdict);
      if (current()) setResult(next);
    });

  const reset = () => {
    run.current++;
    setBusy(null);
    setError(null);
    setReport(null);
    setText(null);
    setResult(null);
  };

  const redlines = useMemo(() => (report ? redlinesFor(report.audit, selected) : []), [report, selected]);

  return (
    <div className="mx-auto max-w-[1320px] px-4 sm:px-8">
      <header className="flex h-16 items-center justify-between gap-4 text-sm">
        <button type="button" onClick={reset} className="text-[15px] font-medium">AI Slop Detector & Improver</button>
        <a href="https://github.com/heydamir/unslop" className="text-ink-2 underline decoration-ink-3 underline-offset-4 hover:text-ink">Method<span className="max-sm:hidden">: unslop by Damir Sokolovsky</span></a>
      </header>

      {text ? (
        <TextReport key={text.name} {...text} onReset={reset} />
      ) : !report ? (
        <main className="grid grid-cols-1 items-start gap-x-16 gap-y-12 pt-8 pb-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:pt-16">
          <div>
            <h1 className="text-[36px] leading-[1.08] font-medium tracking-[-0.02em] sm:text-[48px]">Find what makes a page or text look generated</h1>
            <p className="mt-4 mb-8 max-w-[44ch] text-lg leading-7 text-ink-2">Get a slop score with every sign marked in place, then a cleaned-up version to compare.</p>
            <InputPanel busy={busy} error={error} onAnalyze={analyze} onSample={sample} />
          </div>
          <Example />
        </main>
      ) : (
        <main className="pt-6 pb-24">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="min-w-0 truncate font-mono text-sm text-ink-2">{report.name}</p>
            <button type="button" onClick={reset} className="button button-quiet">Audit another page</button>
          </div>

          <ScoreHeader title="AI Slop Score" score={report.audit.score} verdict={report.audit.verdict} copy={VERDICTS} headingRef={heading} />
          {report.notes.length > 0 && <ul className="mt-6 grid grid-cols-1 max-w-[80ch] gap-1 text-sm text-ink-2">{report.notes.map((n) => <li key={n}>{n}</li>)}</ul>}

          <div className="mt-10 grid grid-cols-1 items-start gap-x-8 gap-y-8 lg:grid-cols-[minmax(0,1fr)_340px]">
            <div tabIndex={0} role="group" aria-label="Audited page with findings marked" className="max-h-[720px] overflow-x-hidden overflow-y-auto rounded-xl border border-line bg-white">
              <Frame title="Audited page" {...report.before} redlines={redlines} />
            </div>
            <section className="lg:max-h-[720px] lg:overflow-y-auto lg:pr-2">
              <h2 className="mb-4 text-lg font-medium">Audit</h2>
              <Findings order={PASSES.map((p) => p.name)} items={report.audit.findings.map(({ sign, hits }) => ({ id: sign, hits, ...SIGNS[sign], group: PASSES.find((p) => p.id === SIGNS[sign].pass)!.name }))} selected={selected} onSelect={setSelected} />
            </section>
          </div>

          {report.input.html || report.input.css ? (
            <section className="mt-16">
              <h2 className="mb-6 text-[28px] leading-9 font-medium">Direction</h2>
              <DirectionPanel
                direction={report.direction}
                ranked={report.ranked}
                verdict={report.audit.verdict}
                passes={passes}
                rebuild={!!report.before.image}
                busy={!!busy}
                onWorld={(world) => setReport({ ...report, direction: { ...report.direction, world, brand: null } })}
                onPasses={setPasses}
                onGenerate={generate}
              />
              {error && <p role="alert" className="mt-4 text-pencil">{error}</p>}
            </section>
          ) : null}

          {result && <Result result={result} beforeScore={report.audit.score} before={report.before} />}
        </main>
      )}

      <footer className="flex flex-wrap gap-x-6 gap-y-1 border-t border-line py-6 text-sm text-ink-3">
        <span>The score counts known habits of generated design and writing. It does not prove who made a page or wrote a text</span>
      </footer>
    </div>
  );
}

/** A real audit of the sample page, so the first screen shows what the tool does. */
function Example() {
  const [example, setExample] = useState<{ html: string; redlines: Redline[]; score: number } | null>(null);
  useEffect(() => {
    let live = true;
    void analyzeCode({ html: landing, css: "" }).then((r) => live && setExample({ html: r.preview, redlines: redlinesFor(r.audit, null), score: r.audit.score }));
    return () => void (live = false);
  }, []);
  return (
    <figure className="max-lg:hidden">
      <div className="h-[600px] overflow-hidden rounded-xl border border-line bg-white">
        {example && <Frame title="Example of an audited page" html={example.html} redlines={example.redlines} layoutWidth={1100} />}
      </div>
      <figcaption className="mt-3 text-sm text-ink-2">{example ? `Our own sample page scores ${example.score}%` : "Auditing the sample page"}</figcaption>
    </figure>
  );
}
