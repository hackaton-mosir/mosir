import { describe, expect, it } from "vitest";
import { inAccessWindow, MAX_PHOTO_BYTES, photoType, previousOccurrence, type PreviousCandidate } from "./rules";

const start = new Date("2026-12-15T18:00:00Z"), end = new Date("2026-12-15T19:00:00Z");
describe("S5 access window [start-10min, end+5min)", () => {
  it.each([
    ["2026-12-15T17:49:59.999Z", false], ["2026-12-15T17:50:00Z", true],
    ["2026-12-15T18:00:00Z", true], ["2026-12-15T19:00:00Z", true],
    ["2026-12-15T19:04:59.999Z", true], ["2026-12-15T19:05:00Z", false],
  ])("%s → %s", (at, allowed) => expect(inAccessWindow(new Date(at), start, end)).toBe(allowed));
});
const candidate = (id: string, from: string, to: string, extra: Partial<PreviousCandidate> = {}): PreviousCandidate => ({
  id, facilityId: "pitch", startsAt: new Date(`2026-12-15T${from}Z`), endsAt: new Date(`2026-12-15T${to}Z`),
  reservationStatus: "confirmed", status: "active", ...extra,
});
describe("previous reservation selection", () => {
  it("includes adjacent [start,end), excludes overlapping/current/future and other facilities", () => {
    const adjacent = candidate("adjacent", "17:00:00", "18:00:00");
    expect(previousOccurrence([
      candidate("old", "16:00:00", "17:00:00", { reservationStatus: "completed", status: "completed" }),
      candidate("current", "18:00:00", "19:00:00"), candidate("overlap", "17:00:00", "18:00:00.001"),
      candidate("other", "17:30:00", "18:00:00", { facilityId: "gym" }), adjacent,
    ], "pitch", start)).toEqual(adjacent);
  });
  it.each(["held", "expired", "cancelled"])("skips reservation status %s even with confirmed history", reservationStatus => {
    const old = candidate("old", "16:00:00", "17:00:00", { reservationStatus: "completed", status: "completed" });
    expect(previousOccurrence([candidate("skip", "17:00:00", "18:00:00", { reservationStatus }), old], "pitch", start)).toEqual(old);
  });
  it.each(["cancelled", "conflicted", "refunded", "rebooked"])("skips occurrence status %s", status => {
    expect(previousOccurrence([candidate("skip", "17:00:00", "18:00:00", { status })], "pitch", start)).toBeNull();
  });
  it("returns null for the first reservation", () => expect(previousOccurrence([], "pitch", start)).toBeNull());
});
describe("photo signature validation", () => {
  it.each([
    [[255, 216, 255, 0], "image/jpeg"], [[137, 80, 78, 71, 13, 10, 26, 10], "image/png"],
    [[82, 73, 70, 70, 0, 0, 0, 0, 87, 69, 66, 80], "image/webp"],
  ])("recognises magic bytes independently of file names and declared MIME", (bytes, type) => expect(photoType(new Uint8Array(bytes))).toBe(type));
  it("rejects SVG, GIF, empty and oversized files", () => {
    for (const bytes of [new Uint8Array(), new TextEncoder().encode("<svg/>"), new TextEncoder().encode("GIF89a")]) expect(() => photoType(bytes)).toThrow("Dodaj zdjęcie");
    expect(() => photoType(new Uint8Array(MAX_PHOTO_BYTES + 1))).toThrow("3 MB");
  });
  it("accepts exactly 3 MiB", () => {
    const bytes = new Uint8Array(MAX_PHOTO_BYTES); bytes.set([255, 216, 255]);
    expect(photoType(bytes)).toBe("image/jpeg");
  });
});
