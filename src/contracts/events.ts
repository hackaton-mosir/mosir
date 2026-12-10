// Mapa zdarzeń domenowych (docs/plan-pracy.md sekcja 2.3) i typy zadań (2.5).
// Payload NIGDY nie zawiera e-maila ani PIN-u. Wspólne pola dokłada `ctx.emit`.

type OccRef = { id: string; start: string; end: string };

export type EventMap = {
  "settings.changed": { key: string; version: number; owner: "school" | "operator" };
  "calendar.conflict_detected": { occurrenceIds: string[]; blockKey: string; note: string };

  "reservation.held": {
    reservationId: string;
    type: "single" | "recurring";
    occurrences: OccRef[];
    holdExpiresAt: string;
    amount: number;
  };
  "reservation.confirmed": { reservationId: string; occurrences: OccRef[] };
  "reservation.expired": { reservationId: string; reason: "no_payment" | "school_block" };
  "reservation.payment_rejected": {
    reservationId: string;
    paymentId: string;
    reason: "late_payment" | "duplicate";
  };
  "reservation.cancelled": {
    reservationId: string;
    occurrenceIds: string[];
    by: "customer" | "staff";
    reason: string;
  };
  "reservation.conflicted": { reservationId: string; occurrenceIds: string[] };
  "occurrence.rebooked": { reservationId: string; oldOccurrenceId: string; newOccurrence: OccRef };
  "occurrence.ended": { reservationId: string; occurrenceId: string };

  "payment.created": { paymentId: string; reservationId: string; amount: number };
  "payment.succeeded": { paymentId: string; reservationId: string; amount: number };
  "payment.failed": { paymentId: string; reservationId: string };
  "payment.expired": { paymentId: string; reservationId: string };
  "payment.refunded": { refundId: string; paymentId: string; amount: number; reason: string };

  "access.granted": { grantId: string; reservationId: string };
  "access.activated": { grantId: string; reservationId: string };
  "access.revoked": { grantId: string; reservationId: string; reason?: string };
  "access.code_installed": { deviceId: string; assignmentId: string; from: string; to: string };
  "access.code_removed": { deviceId: string; assignmentId: string; from: string; to: string };
  "credentials.accepted": { deviceId: string; grantId: string };
  "credentials.rejected": {
    deviceId: string;
    reason: "unknown_code" | "outside_window" | "keypad_locked";
  };
  "lock.opened": {
    deviceId: string;
    by: "credential" | "remote";
    operatorId?: string;
    reason?: string;
  };
  "device.online": { deviceId: string };
  "device.offline": { deviceId: string };
  "device.battery_reported": { deviceId: string; pct: number };
  "intercom.called": { deviceId: string };

  "alert.opened": { alertId: string; type: AlertKind; deviceId: string };
  "alert.acknowledged": { alertId: string; type: AlertKind; deviceId: string };
  "alert.resolved": { alertId: string; type: AlertKind; deviceId: string };
  "light.switched": { on: boolean };

  "job.failed": { jobId: string; type: JobType; attempts: number; error: string };
  "dev.clock_changed": { from: string; to: string };
};

export type AlertKind = "BRUTE_FORCE" | "LOW_BATTERY" | "OFFLINE";

export type EventType = keyof EventMap;
export type EventPayload<K extends EventType> = EventMap[K];

/** Zdarzenie zapisane w event_log, tak jak widzą je handlery. */
export type DomainEvent<K extends EventType = EventType> = {
  id: string;
  type: K;
  payload: EventMap[K];
  occurredAt: Date;
  facilityId: string | null;
  subjectId: string | null;
  correlationId: string;
  causationId: string | null;
};

// ---------------------------------------------------------------------------
// Zadania (tabela job): budziki i outbox w jednym.

export type JobMap = {
  "booking.hold_expired": { reservationId: string };
  "booking.occurrence_ended": { occurrenceId: string };
  "booking.conflict_deadline": { occurrenceId: string };
  "notify.send": {
    kind: "ticket" | "expired" | "conflicted" | "cancelled" | "refunded" | "reminder";
    reservationId: string;
    occurrenceIds?: string[];
  };
  "payments.refund": { refundId: string };
  "payments.cancel_session": { paymentId: string };
  "access.reconcile_device": { deviceId: string };
  "access.window_ended": { assignmentIds: string[] };
  "calendar.extend_horizon": Record<string, never>;
  "dispatch.evaluate_lights": { facilityId: string };
  "dispatch.check_offline": Record<string, never>;
  "privacy.anonymize": Record<string, never>;
};

export type JobType = keyof JobMap;
export type JobPayload<K extends JobType> = JobMap[K];

export type NewJob<K extends JobType = JobType> = {
  type: K;
  payload: JobMap[K];
  /** Czas biznesowy. Outbox: `ctx.now`. Budzik: przyszłość. */
  runAt: Date;
  /** Istniejący pending z tym kluczem: nic się nie dzieje (ON CONFLICT DO NOTHING). */
  dedupeKey?: string;
};
