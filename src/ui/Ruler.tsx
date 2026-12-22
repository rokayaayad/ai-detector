interface Mark { value: number; label: string; muted?: boolean }

/** The score as a measurement. Ticks every 2, longer every 10, zones named under the scale. */
export function Ruler({ marks }: { marks: Mark[] }) {
  return (
    <div role="img" aria-label={marks.map((m) => `${m.label} ${m.value}%`).join(", ")} className="select-none pt-8">
      <div className="relative h-7">
        <div className="absolute inset-x-0 bottom-0 h-px bg-ink-3" />
        {Array.from({ length: 51 }, (_, i) => (
          <span key={i} className={`absolute bottom-0 w-px ${i % 5 === 0 ? "h-3.5 bg-ink-2" : "h-1.5 bg-ink-3/60"}`} style={{ left: `${i * 2}%` }} />
        ))}
        {marks.map((m) => (
          <span key={m.label} className={`absolute -top-1 bottom-0 w-0.5 -translate-x-1/2 transition-[left] duration-500 ${m.muted ? "bg-ink-3" : "bg-pencil"}`} style={{ left: `${m.value}%` }}>
            <span className={`absolute bottom-full mb-1 font-mono text-xs whitespace-nowrap ${m.muted ? "text-ink-2" : "text-pencil"} ${m.value > 85 ? "right-0" : m.value < 15 ? "left-0" : "left-1/2 -translate-x-1/2"}`}>{m.label} {m.value}%</span>
          </span>
        ))}
      </div>
      <div className="relative mt-2 h-4 font-mono text-xs text-ink-3">
        <span className="absolute left-0">None</span>
        <span className="absolute" style={{ left: "12%" }}>Light</span>
        <span className="absolute" style={{ left: "45%" }}>Heavy</span>
        <span className="absolute right-0">100</span>
      </div>
    </div>
  );
}
