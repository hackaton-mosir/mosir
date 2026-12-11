import { endPassageJob } from "./app/simulator";
import { onHeld, onConfirmed, onReservationClosed, onCancelled, onOccurrencesRemoved, onOccurrenceAdded, onDeviceOnline } from "./app/grants";
import { reconcileDevice, windowEnded, remoteUnlockJob } from "./app/jobs";
export * from "./app/queries";
export * from "./app/simulator";
export { issueServiceCode, serviceAccessPoints } from "./app/service-codes";
export * from "./driver";
export { createSimDriver } from "./drivers/sim";
export { onHeld, onConfirmed, onReservationClosed, onOccurrencesRemoved, onOccurrenceAdded, onDeviceOnline } from "./app/grants";
export const accessModule = {
  name: "access",
  events: { "reservation.held": onHeld, "reservation.confirmed": onConfirmed, "reservation.expired": onReservationClosed, "reservation.cancelled": onCancelled, "reservation.conflicted": onOccurrencesRemoved, "occurrence.rebooked": onOccurrenceAdded, "device.online": onDeviceOnline },
  jobs: { "access.end_passage": endPassageJob, "access.reconcile_device": reconcileDevice, "access.window_ended": windowEnded, "access.remote_unlock": remoteUnlockJob },
};
