export interface FindingItem<T extends string> { id: T; group: string; name: string; fix: string; hits: { where: string; what: string }[] }

interface Props<T extends string> {
  /** Group headings, in the order to show them. */
  order: string[];
  items: FindingItem<T>[];
  selected: T | null;
  onSelect: (id: T | null) => void;
}

export function Findings<T extends string>({ order, items, selected, onSelect }: Props<T>) {
  const groups = order.map((name) => ({ name, items: items.filter((f) => f.group === name) })).filter((g) => g.items.length);
  if (!groups.length) return <p className="text-ink-2">No signs found</p>;
  return (
    <div className="grid grid-cols-1 gap-6">
      {groups.map((group) => (
        <section key={group.name}>
          <h3 className="mb-1 text-sm text-ink-3">{group.name}</h3>
          <ul>
            {group.items.map(({ id, name, fix, hits }) => {
              const open = selected === id;
              return (
                <li key={id} className="border-t border-line">
                  <button type="button" aria-expanded={open} onClick={() => onSelect(open ? null : id)} className="flex min-h-10 w-full items-center justify-between gap-3 text-left font-medium transition-colors hover:text-pencil aria-expanded:text-pencil">
                    {name}
                    <span className="font-mono text-xs font-normal text-ink-3 tabular-nums">{hits.length}</span>
                  </button>
                  {open && (
                    <div className="pb-3 text-sm text-ink-2">
                      <p>Fix: {fix.charAt(0).toLowerCase() + fix.slice(1)}</p>
                      <ul className="mt-2 grid grid-cols-1 gap-2">
                        {hits.slice(0, 5).map((h, i) => (
                          <li key={i} className="min-w-0">
                            <span dir="auto" className="block truncate font-mono text-xs text-ink">{h.where}</span>
                            <span dir="auto" className="block truncate font-mono text-xs text-ink-3" title={h.what}>{h.what}</span>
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
