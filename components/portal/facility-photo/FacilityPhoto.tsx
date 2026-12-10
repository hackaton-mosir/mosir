import type { Facility } from "@/lib/portal/types";
import { cn } from "@/lib/utils";
import { FacilityTypeIcon } from "../icons/DisciplineIcon";

export interface FacilityPhotoProps {
  readonly facility: Facility;
  readonly width: number;
  readonly height: number;
  readonly className?: string;
  readonly index?: number;
}

/**
 * Placeholder zdjęcia obiektu: gradient w odcieniu obiektu + linie boiska + ikona.
 * Jawne width/height (brak przesunięć układu).
 */
export function FacilityPhoto({ facility, width, height, className, index = 0 }: FacilityPhotoProps) {
  const hue = (facility.photoHue + index * 18) % 360;
  return (
    <div
      role="img"
      aria-label={`Zdjęcie: ${facility.name}${index ? `, ujęcie ${index + 1}` : ""}`}
      style={{
        aspectRatio: `${width} / ${height}`,
        backgroundImage: `linear-gradient(135deg, oklch(0.62 0.13 ${hue}), oklch(0.38 0.1 ${hue + 25}))`,
      }}
      className={cn("relative w-full overflow-hidden", className)}
    >
      <svg viewBox="0 0 200 120" width={width} height={height} className="absolute inset-0 size-full opacity-30" aria-hidden>
        <rect x="14" y="12" width="172" height="96" fill="none" stroke="white" strokeWidth="2" />
        <line x1="100" y1="12" x2="100" y2="108" stroke="white" strokeWidth="2" />
        <circle cx="100" cy="60" r="16" fill="none" stroke="white" strokeWidth="2" />
        <rect x="14" y="38" width="22" height="44" fill="none" stroke="white" strokeWidth="2" />
        <rect x="164" y="38" width="22" height="44" fill="none" stroke="white" strokeWidth="2" />
      </svg>
      <FacilityTypeIcon type={facility.type} className="absolute right-3 bottom-3 size-7 text-white/85" />
    </div>
  );
}
