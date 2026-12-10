import { DomainError } from "@/src/core/errors";
import type { Ctx } from "@/src/core/ctx";
import { checkIn, reportDamage, damageHistory, staffPhoto, customerPhoto, MAX_PHOTO_BYTES } from "@/src/modules/incidents";
import { getFacilityBySlug } from "@/src/modules/plans";
import { clientIp, rateLimit } from "./http";
import { staffFacility } from "./panel";
import type { Session } from "./session";

/** Bound the actual stream, including requests without Content-Length, before multipart parsing. */
async function uploadForm(req: Request): Promise<FormData> {
  const limit = MAX_PHOTO_BYTES + 64 * 1024;
  if (Number(req.headers.get("content-length")) > limit) throw new DomainError("photo_too_large");
  if (!req.headers.get("content-type")?.startsWith("multipart/form-data;") || !req.body) throw new DomainError("validation_failed");
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) { await reader.cancel(); throw new DomainError("photo_too_large"); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try { return await new Response(bytes, { headers: { "content-type": req.headers.get("content-type")! } }).formData(); }
  catch { throw new DomainError("validation_failed"); }
}
export async function uploadDamage(ctx: Ctx, req: Request, token: string, occurrenceId: string) {
  rateLimit(`damage:${clientIp(req)}`, 6, 60_000);
  const form = await uploadForm(req);
  const photo = form.get("photo"), description = form.get("description");
  if (!(photo instanceof File)) throw new DomainError("invalid_photo");
  if (photo.size > MAX_PHOTO_BYTES) throw new DomainError("photo_too_large");
  if (typeof description !== "string") throw new DomainError("validation_failed");
  return reportDamage(ctx, token, occurrenceId, description, Buffer.from(await photo.arrayBuffer()));
}
export async function confirmCondition(ctx: Ctx, req: Request, token: string, occurrenceId: string) {
  rateLimit(`check-in:${clientIp(req)}`, 12, 60_000);
  await checkIn(ctx, token, occurrenceId);
  return new Response(null, { status: 204 });
}
export async function facilityDamageHistory(ctx: Ctx, slug: string, session: Session | null) {
  const facility = await getFacilityBySlug(ctx.tx, slug);
  if (!facility) throw new DomainError("not_found");
  await staffFacility(ctx, facility.id, session);
  return damageHistory(ctx, facility.id, session?.role === "operator");
}
function photoResponse(photo: { bytes: Buffer; type: string }): Response {
  return new Response(new Uint8Array(photo.bytes), { headers: {
    "content-type": photo.type, "x-content-type-options": "nosniff",
    "content-disposition": "inline; filename=szkoda", "referrer-policy": "no-referrer",
  } });
}
export async function staffDamagePhoto(ctx: Ctx, reportId: string, session: Session | null) {
  const photo = await staffPhoto(ctx, reportId);
  await staffFacility(ctx, photo.facilityId, session);
  return photoResponse(photo);
}
export async function customerDamagePhoto(ctx: Ctx, token: string, reportId: string) {
  return photoResponse(await customerPhoto(ctx, token, reportId));
}
