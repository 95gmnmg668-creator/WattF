export function Choice<T>({ name, options, value, pick }: { name: string; options: { value: T; label: string }[]; value: T; pick: (value: T) => void }) {
  return (
    <div className="choice" role="group" aria-label={name}>
      {options.map((o) => <button key={o.label} type="button" aria-pressed={o.value === value} onClick={() => pick(o.value)}>{o.label}</button>)}
    </div>
  );
}
