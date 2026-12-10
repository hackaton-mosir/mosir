import { cn } from "@/lib/utils";

export interface MapPin {
  readonly x: number; // 0–100
  readonly y: number; // 0–100
  readonly label: string;
  readonly active?: boolean;
}

interface MockMapProps {
  readonly pins?: readonly MapPin[];
  readonly showUser?: boolean;
  readonly className?: string;
  readonly title?: string;
}

/** Poglądowa mapa; znaczniki zachowują czytelny rozmiar na każdym ekranie. */
export function MockMap({ pins = [], showUser = false, className, title = "Mapa okolicy" }: MockMapProps) {
  return (
    <div role="img" aria-label={title} className={cn("relative size-full overflow-hidden", className)}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden className="block size-full">
        <rect width="100" height="100" fill="var(--mk-map-land)" />
        <path d="M-5 78 C 20 70, 30 88, 55 80 S 90 70, 105 76 L105 92 L-5 96 Z" fill="var(--mk-map-water)" />
        <path d="M8 10 h22 v18 h-22z M68 58 h20 v14 h-20z" fill="var(--mk-map-park)" />
        <g stroke="var(--mk-map-road)" strokeLinecap="round" fill="none">
          <path d="M-5 40 L105 34" strokeWidth="4.5" />
          <path d="M44 -5 L52 105" strokeWidth="4.5" />
          <path d="M-5 62 L60 56 L105 60" strokeWidth="2.6" />
          <path d="M18 -5 L26 70" strokeWidth="2.2" />
          <path d="M78 -5 L72 100" strokeWidth="2.2" />
          <path d="M30 18 L95 14" strokeWidth="1.6" />
          <path d="M5 50 L40 48" strokeWidth="1.6" />
        </g>
      </svg>
      {showUser && <span className="absolute top-1/2 left-1/2 size-4 -translate-1/2 rounded-full border-4 border-background bg-primary ring-8 ring-primary/15" />}
      {pins.map((pin) => (
        <svg key={pin.label} viewBox="-5 -12 10 13" aria-hidden className="absolute h-9 w-7 -translate-x-1/2 -translate-y-full" style={{ left: `${pin.x}%`, top: `${pin.y}%` }}>
          <title>{pin.label}</title>
          <path
            d="M0 0 C -4 -5, -4.5 -9, 0 -11 C 4.5 -9, 4 -5, 0 0 Z"
            fill={pin.active ? "var(--primary)" : "var(--foreground)"}
            stroke="var(--background)"
            strokeWidth="0.8"
          />
          <circle cy="-7.4" r="1.6" fill="var(--background)" />
        </svg>
      ))}
    </div>
  );
}
