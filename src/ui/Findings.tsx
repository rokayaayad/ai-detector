import { type Finding, PASSES, SIGNS, type SignId } from "../engine/signs";

interface Props {
  findings: Finding[];
  selected: SignId | null;
  onSelect: (sign: SignId | null) => void;
}

export function Findings({ findings, selected, onSelect }: Props) {
  const groups = PASSES.map((p) => ({ ...p, items: findings.filter((f) => SIGNS[f.sign].pass === p.id) })).filter((g) => g.items.length);
  if (!groups.length) return <p className="text-ink-2">No signs found</p>;
  return (
    <div className="grid grid-cols-1 gap-6">
      {groups.map((group) => (
        <section key={group.id}>
          <h3 className="mb-1 text-sm text-ink-3">{group.name}</h3>
          <ul>
            {group.items.map(({ sign, hits }) => {
              const open = selected === sign;
              return (
                <li key={sign} className="border-t border-line">
                  <button type="button" aria-expanded={open} onClick={() => onSelect(open ? null : sign)} className="flex min-h-10 w-full items-center justify-between gap-3 text-left font-medium transition-colors hover:text-pencil aria-expanded:text-pencil">
                    {SIGNS[sign].name}
                    <span className="font-mono text-xs font-normal text-ink-3 tabular-nums">{hits.length}</span>
                  </button>
                  {open && (
                    <div className="pb-3 text-sm text-ink-2">
                      <p>Fix: {SIGNS[sign].fix.charAt(0).toLowerCase() + SIGNS[sign].fix.slice(1)}</p>
                      <ul className="mt-2 grid grid-cols-1 gap-2">
                        {hits.slice(0, 5).map((h, i) => (
                          <li key={i} className="min-w-0">
                            <span className="block truncate font-mono text-xs text-ink">{h.where}</span>
                            <span className="block truncate font-mono text-xs text-ink-3" title={h.what}>{h.what}</span>
                          </li>
                        ))}
                      </ul>
                      {hits.length > 5 && <p className="mt-2 text-ink-3">and {hits.length - 5} more</p>}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
