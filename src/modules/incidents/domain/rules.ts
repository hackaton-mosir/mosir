import { DomainError } from "@/src/core/errors";

export const MAX_PHOTO_BYTES = 3 * 1024 * 1024;
export function inAccessWindow(now: Date, start: Date, end: Date): boolean {
  return +now >= +start - 10 * 60_000 && +now < +end + 5 * 60_000;
}
export function photoType(bytes: Uint8Array): "image/jpeg" | "image/png" | "image/webp" {
  if (bytes.length > MAX_PHOTO_BYTES) throw new DomainError("photo_too_large");
  const starts = (signature: number[]) => signature.every((v, i) => bytes[i] === v);
  if (starts([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (bytes.length >= 12 && starts([0x52, 0x49, 0x46, 0x46]) &&
      [0x57, 0x45, 0x42, 0x50].every((v, i) => bytes[i + 8] === v)) return "image/webp";
  throw new DomainError("invalid_photo");
}
export type PreviousCandidate = { id: string; facilityId: string; startsAt: Date; endsAt: Date; reservationStatus: string; status: string };
/** Adjacent intervals do not overlap: an occurrence ending exactly at start is eligible. */
export function previousOccurrence<T extends PreviousCandidate>(candidates: T[], facilityId: string, start: Date): T | null {
  return candidates.filter(item => item.facilityId === facilityId && item.endsAt <= start &&
    ["confirmed", "completed"].includes(item.reservationStatus) && ["active", "completed"].includes(item.status))
    .sort((a, b) => +b.endsAt - +a.endsAt || +b.startsAt - +a.startsAt || a.id.localeCompare(b.id))[0] ?? null;
}
