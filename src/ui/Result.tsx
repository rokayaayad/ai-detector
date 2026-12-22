import { Check, Copy, Download } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { CodeResult } from "../engine/pipeline";
import { PASSES } from "../engine/signs";
import { Compare } from "./Compare";
import { Ruler } from "./Ruler";

interface Props {
  result: CodeResult;
  beforeScore: number;
  before: { html?: string; image?: { url: string; width: number; height: number } };
}

export function Result({ result, beforeScore, before }: Props) {
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [result]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(result.code);
      setCopied("yes");
    } catch {
      setCopied("failed");
    }
    setTimeout(() => setCopied(null), 2500);
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([result.page], { type: "text/html" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "improved.html";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const groups = PASSES.map((p) => ({ ...p, items: result.changes.filter((c) => c.pass === p.id) })).filter((g) => g.items.length);

  return (
    <section aria-labelledby="result" className="mt-16">
      <div className="grid grid-cols-1 items-end gap-x-12 gap-y-4 lg:grid-cols-2">
        <h2 id="result" ref={heading} tabIndex={-1} className="scroll-mt-6 text-[28px] leading-9 font-medium outline-none">Before and after</h2>
        <Ruler marks={[{ value: beforeScore, label: "Before", muted: true }, { value: result.audit.score, label: "After" }]} />
      </div>
      <div className="mt-8"><Compare before={before} after={result.preview} /></div>

      <div className="mt-12 grid grid-cols-1 gap-12 lg:grid-cols-2">
        <section>
          <h3 className="text-lg font-medium">What changed</h3>
          {groups.length ? (
            <div className="mt-3">
              {groups.map((g) => (
                <details key={g.id} className="group border-t border-line">
                  <summary className="flex h-11 items-center justify-between font-medium hover:text-pencil">{g.name}<span className="font-mono text-xs font-normal text-ink-3 tabular-nums">{g.items.length}</span></summary>
                  <ul className="grid max-h-96 gap-3 overflow-y-auto pb-4 font-mono text-xs">
                    {g.items.slice(0, 80).map((c, i) => (
                      <li key={i} className="min-w-0 break-words">
                        <span className="block text-ink-3">{c.where}</span>
                        <del className="block text-pencil decoration-1">{c.from.slice(0, 180)}</del>
                        <span className="block text-ink">{c.to.slice(0, 180)}</span>
                      </li>
                    ))}
                    {g.items.length > 80 && <li className="text-ink-3">and {g.items.length - 80} more</li>}
                  </ul>
                </details>
              ))}
            </div>
          ) : <p className="mt-3 text-ink-2">Nothing needed to change</p>}
        </section>
        <section>
          <h3 className="text-lg font-medium">Left for you</h3>
          {result.asks.length ? (
            <ul className="mt-3">{result.asks.map((a) => <li key={a} className="border-t border-line py-3">{a}</li>)}</ul>
          ) : <p className="mt-3 text-ink-2">Nothing is waiting on you</p>}
        </section>
      </div>

      <section className="mt-12">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-medium">Improved code</h3>
          <div className="flex gap-2">
            <button type="button" onClick={copy} className="button button-quiet">
              {copied === "yes" ? <Check size={16} strokeWidth={1.5} aria-hidden="true" /> : <Copy size={16} strokeWidth={1.5} aria-hidden="true" />}
              <span aria-live="polite">{copied === "yes" ? "Copied" : copied === "failed" ? "Copy was blocked" : "Copy code"}</span>
            </button>
            <button type="button" onClick={download} className="button button-quiet"><Download size={16} strokeWidth={1.5} aria-hidden="true" />Download page</button>
          </div>
        </div>
        <pre tabIndex={0} aria-label="Improved code" className="mt-4 max-h-[480px] overflow-auto rounded-xl border border-line bg-sheet p-4 font-mono text-[13px] leading-5">{result.code.slice(0, 200_000)}</pre>
      </section>
    </section>
  );
}
