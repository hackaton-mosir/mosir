/** Wire-safe payloads: UTC ISO timestamps; never email addresses or PINs. */
export type EventOccurrence = { id: string; start: string; end: string };
type PaymentEvent = { paymentId: string; reservationId: string; amount?: number };
type GrantEvent = { grantId: string; reservationId: string; reason?: string };
type CodeEvent = { deviceId: string; assignmentId: string; from: string; to: string };
type DeviceEvent = { deviceId: string };
type AlertEvent = { alertId: string; type: string; deviceId: string };
export interface EventMap {
  "settings.changed": { key: string; version: number; owner: "school" | "operator" };
  "calendar.conflict_detected": { occurrenceIds: string[]; blockKey: string; note: string };
  "reservation.held": { reservationId: string; type: "single" | "recurring"; occurrences: EventOccurrence[]; holdExpiresAt: string; amount: number };
  "reservation.confirmed": { reservationId: string; occurrences: EventOccurrence[] };
  "reservation.expired": { reservationId: string; reason: "no_payment" | "school_block" };
  "reservation.payment_rejected": { reservationId: string; paymentId: string; reason: "late_payment" | "duplicate" };
  "reservation.cancelled": { reservationId: string; occurrenceIds: string[]; by: "customer" | "staff"; reason: string };
  "reservation.conflicted": { reservationId: string; occurrenceIds: string[] };
  "occurrence.rebooked": { reservationId: string; oldOccurrenceId: string; newOccurrence: EventOccurrence };
  "occurrence.ended": { reservationId: string; occurrenceId: string };
  "payment.created": PaymentEvent;
  "payment.succeeded": PaymentEvent;
  "payment.failed": PaymentEvent;
  "payment.expired": PaymentEvent;
  "payment.refunded": { refundId: string; paymentId: string; amount: number; reason: string };
  "access.granted": GrantEvent;
  "access.activated": GrantEvent;
  "access.revoked": GrantEvent;
  "access.service_code_issued": { grantId: string; accessPointId: string; deviceId: string; reason: string; operatorId: string; from: string; to: string };
  "access.code_installed": CodeEvent;
  "access.code_removed": CodeEvent;
  "credentials.accepted": { deviceId: string; grantId: string };
  "credentials.rejected": { deviceId: string; reason: string };
  "lock.opened": { deviceId: string; by: "credential" | "remote"; operatorId?: string; reason?: string };
  "device.online": DeviceEvent;
  "device.offline": DeviceEvent;
  "device.battery_reported": { deviceId: string; pct: number };
  "intercom.called": DeviceEvent;
  "alert.opened": AlertEvent;
  "alert.acknowledged": AlertEvent;
  "alert.resolved": AlertEvent;
  "light.switched": { on: boolean };
  "job.failed": { jobId: string; type: string; attempts: number; error: string };
  "dev.clock_changed": { from: string; to: string };
}
export type EventType = keyof EventMap;
export type EventPayload<K extends EventType> = EventMap[K];
export type EventOptions = { facilityId?: string; subjectId?: string };
export type EventEnvelope<K extends EventType = EventType> = EventOptions & {
  id: string; type: K; payload: EventPayload<K>; occurredAt: string; correlationId: string; causationId?: string;
};
