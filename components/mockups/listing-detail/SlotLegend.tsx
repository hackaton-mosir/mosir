const ITEMS = [
  { label: "Wolne", className: "bg-slot-free/25 border border-slot-free/50" },
  { label: "Zajęte", className: "bg-muted" },
  { label: "Szkoła", className: "bg-slot-school/20" },
  { label: "Za późno", className: "border border-dashed border-border" },
] as const;

export function SlotLegend() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Legenda">
      {ITEMS.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          <span className={`size-3 rounded-sm ${item.className}`} aria-hidden /> {item.label}
        </li>
      ))}
    </ul>
  );
}
