import { z } from "zod";
import { Iso, Slug, WithServerNow } from "./common";

export const EventSeverity = z.enum(["info", "success", "warning", "error"]);
export type EventSeverity = z.infer<typeof EventSeverity>;

/** Wpis dziennika do wyświetlenia. Tekst po polsku składa serwer (`describeEvent`). */
export const FeedItem = z.object({
  id: z.string(),
  at: Iso,
  type: z.string(),
  severity: EventSeverity,
  text: z.string(),
});
export type FeedItem = z.infer<typeof FeedItem>;

const BookingRef = z.object({ shortCode: z.string(), start: Iso, end: Iso });

export const AlertType = z.enum(["BRUTE_FORCE", "LOW_BATTERY", "OFFLINE"]);
export type AlertType = z.infer<typeof AlertType>;

// GET /api/v1/dispatch/overview
export const DispatchOverview = WithServerNow.extend({
  facilities: z.array(
    z.object({
      slug: Slug,
      name: z.string(),
      light: z.enum(["on", "off"]).nullable(),
      current: BookingRef.optional(),
      next: BookingRef.optional(),
      devices: z.array(
        z.object({
          id: z.uuid(),
          name: z.string(),
          online: z.boolean(),
          locked: z.boolean().optional(),
          batteryPct: z.int().min(0).max(100).optional(),
        }),
      ),
    }),
  ),
  alerts: z.array(
    z.object({
      id: z.uuid(),
      type: AlertType,
      severity: z.enum(["warning", "error"]),
      facilitySlug: Slug,
      deviceName: z.string(),
      openedAt: Iso,
      status: z.enum(["open", "acknowledged"]),
    }),
  ),
  intercomCalls: z.array(z.object({ id: z.string(), facilitySlug: Slug, at: Iso })),
});
export type DispatchOverview = z.infer<typeof DispatchOverview>;

// GET /api/v1/dispatch/feed?since=<ISO>
//   klient wysyła since = ostatnie at − 30 s i odrzuca duplikaty po id
export const FeedQuery = z.strictObject({ since: Iso.optional(), facility: Slug.optional() });
export type FeedQuery = z.infer<typeof FeedQuery>;

export const FeedResponse = WithServerNow.extend({ events: z.array(FeedItem) });
export type FeedResponse = z.infer<typeof FeedResponse>;

// POST /api/v1/dispatch/devices/[id]/unlock { reason } → 204
export const RemoteUnlockRequest = z.strictObject({ reason: z.string().trim().min(3).max(200) });
export type RemoteUnlockRequest = z.infer<typeof RemoteUnlockRequest>;
