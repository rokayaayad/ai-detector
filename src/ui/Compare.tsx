import { useCallback, useState } from "react";
import { Frame } from "./Frame";
import { Segmented } from "./Segmented";

interface Props {
  before: { html?: string; image?: { url: string; width: number; height: number } };
  after: string;
}

export function Compare({ before, after }: Props) {
  const [mode, setMode] = useState<"wipe" | "side">("side");
  const [screen, setScreen] = useState<"desktop" | "phone">("desktop");
  const [split, setSplit] = useState(50);
  const [heights, setHeights] = useState({ before: 0, after: 0 });
  const onBefore = useCallback((h: number) => setHeights((s) => ({ ...s, before: h })), []);
  const onAfter = useCallback((h: number) => setHeights((s) => ({ ...s, after: h })), []);
  const layoutWidth = screen === "phone" ? 390 : 1280;
  const height = Math.max(heights.before, heights.after, 320);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <Segmented label="Comparison" value={mode} onChange={setMode} options={[["side", "Side by side"], ["wipe", "Slider"]]} />
        {!before.image && <Segmented label="Screen size" value={screen} onChange={setScreen} options={[["desktop", "Desktop"], ["phone", "Phone"]]} />}
      </div>

      {mode === "wipe" ? (
        <div className={`mt-4 ${screen === "phone" ? "mx-auto max-w-[390px]" : ""}`}>
          <label className="block">
            <span className="flex justify-between text-sm font-medium text-ink-2"><span>Before</span><span>After</span></span>
            <input type="range" min={0} max={100} value={split} onChange={(e) => setSplit(Number(e.target.value))} aria-label="Move the line between before and after" className="mt-1 block h-6 w-full accent-pencil" />
          </label>
          <div tabIndex={0} role="group" aria-label="Before and after, overlaid" className="relative mt-1 max-h-[760px] overflow-x-hidden overflow-y-auto rounded-xl border border-line bg-white">
            <div className="relative" style={{ height }}>
              <div className="absolute inset-x-0 top-0"><Frame title="After" html={after} layoutWidth={layoutWidth} onSize={onAfter} /></div>
              <div className="absolute inset-0 bg-raised" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}>
                <Frame title="Before" {...before} layoutWidth={layoutWidth} onSize={onBefore} />
              </div>
              <div className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-pencil" style={{ left: `${split}%` }} />
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          {([["Before", before], ["After", { html: after }]] as const).map(([name, page]) => (
            <figure key={name} className={screen === "phone" ? "mx-auto w-full max-w-[390px]" : ""}>
              <figcaption className="mb-2 text-sm font-medium text-ink-2">{name}</figcaption>
              <div tabIndex={0} role="group" aria-label={name} className="max-h-[760px] overflow-y-auto rounded-xl border border-line bg-white">
                <Frame title={name} {...page} layoutWidth={layoutWidth} />
              </div>
            </figure>
          ))}
        </div>
      )}
    </div>
  );
}
