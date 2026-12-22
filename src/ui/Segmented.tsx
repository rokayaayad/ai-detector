import { useId } from "react";

interface Props<T extends string> {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: [T, string][];
}

export function Segmented<T extends string>({ label, value, onChange, options }: Props<T>) {
  const name = useId();
  return (
    <fieldset className="inline-flex rounded-[10px] bg-raised p-1">
      <legend className="sr-only">{label}</legend>
      {options.map(([id, text]) => (
        <label key={id} className="rounded-md px-2 py-1 sm:px-3 text-sm font-medium whitespace-nowrap text-ink-2 transition-colors hover:text-ink has-checked:bg-sheet has-checked:text-ink has-focus-visible:outline-2 has-focus-visible:outline-ink">
          <input type="radio" name={name} value={id} checked={value === id} onChange={() => onChange(id)} className="sr-only" />
          {text}
        </label>
      ))}
    </fieldset>
  );
}
