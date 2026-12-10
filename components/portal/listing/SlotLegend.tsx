const ITEMS = [
  { label: "Wolne", className: "border border-slot-free/50 bg-slot-free/20" },
  { label: "Wybrane", className: "bg-primary" },
  { label: "Zajęte", className: "bg-slot-taken" },
  { label: "Szkoła", className: "border border-slot-school/50 bg-slot-school/20" },
  { label: "Przerwa techniczna", className: "bg-muted" },
  { label: "Zamknięte", className: "bg-muted" },
  { label: "Za późno", className: "border border-dashed border-border" },
] as const;

export function SlotLegend() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground" aria-label="Legenda godzin">
      {ITEMS.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          <span className={`size-3 rounded-sm ${item.className}`} aria-hidden />{item.label}
        </li>
      ))}
    </ul>
  );
}
