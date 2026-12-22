import { LoaderCircle } from "lucide-react";
import type { Direction, World } from "../engine/direction";
import { PASSES, type Pass, type Verdict } from "../engine/signs";

interface Props {
  direction: Direction;
  ranked: World[];
  verdict: Verdict;
  passes: Set<Pass>;
  /** A screenshot has no code to fix pass by pass, so it is rebuilt whole. */
  rebuild: boolean;
  busy: boolean;
  onWorld: (world: World) => void;
  onPasses: (passes: Set<Pass>) => void;
  onGenerate: () => void;
}

export function DirectionPanel({ direction, ranked, verdict, passes, rebuild, busy, onWorld, onPasses, onGenerate }: Props) {
  const { world } = direction;
  const restyle = verdict === "heavy" || rebuild;
  const rows: [string, string][] = restyle
    ? [["Product", direction.product], ["Character", world.character], ["World", world.world], ["Type", world.sans === world.display ? world.sans : `${world.display} for headlines, ${world.sans} for the rest`]]
    : [["Product", direction.product], ["Approach", "Keep the palette, type and layout, and fix only what the audit found"]];
  return (
    <div className="grid grid-cols-1 gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <dl className="grid content-start">
        {rows.map(([term, text]) => (
          <div key={term} className="grid grid-cols-[96px_1fr] gap-4 border-t border-line py-3">
            <dt className="text-ink-3">{term}</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
      <div>
        {restyle && (
          <fieldset>
            <legend className="font-medium">World</legend>
            <p className="mt-1 text-sm text-ink-2">Picked from the words on the page. Change it if it missed</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {ranked.map((w) => (
                <label key={w.id} className="flex h-9 items-center gap-2 rounded-lg border border-line bg-sheet px-3 text-sm transition-colors hover:bg-raised has-checked:border-ink has-focus-visible:outline-2">
                  <input type="radio" name="world" checked={w.id === world.id} onChange={() => onWorld(w)} className="sr-only" />
                  <span aria-hidden="true" className="flex">
                    {[w.tokens.page, w.tokens.night, w.tokens.accent].map((c) => <span key={c} className="size-3 border border-line" style={{ background: c }} />)}
                  </span>
                  {w.name}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {!rebuild && (
          <fieldset className={restyle ? "mt-6" : ""}>
            <legend className="font-medium">Passes</legend>
            <div className="mt-3 grid grid-cols-2 gap-x-4 sm:grid-cols-4">
              {PASSES.map((p) => (
                <label key={p.id} className="flex h-9 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={passes.has(p.id)}
                    onChange={(e) => {
                      const next = new Set(passes);
                      if (e.target.checked) next.add(p.id);
                      else next.delete(p.id);
                      onPasses(next);
                    }}
                    className="size-4 accent-ink"
                  />
                  {p.name}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <button type="button" onClick={onGenerate} disabled={busy || (!rebuild && !passes.size)} className="button button-primary mt-6 h-11 px-5">
          {busy && <LoaderCircle size={18} strokeWidth={1.5} className="animate-spin" aria-hidden="true" />}
          {busy ? "Generating" : "Generate improved version"}
        </button>
      </div>
    </div>
  );
}
