import { retainEventLog } from "./event-retention";
export { ensureEventLogRetention, retainEventLog } from "./event-retention";
import { onDeviceTampered, onCredentialsRejected, onBatteryReported, onDeviceOffline, onDeviceOnline, checkOffline, onDamageReported } from "./alerts";
import { evaluateFacilityLights, onReservationChanged } from "./lights";
export { ackAlert, resolveAlert, checkOffline, onDeviceTampered, onCredentialsRejected, onBatteryReported, onDeviceOffline, onDeviceOnline } from "./alerts";
export { onScheduleChanged, onReservationChanged, evaluateFacilityLights } from "./lights";
export { overview, feed } from "./queries";
export { describeEvent } from "./domain/events";
export { setScheduleProvider, setReservationFacilityProvider, setCurrentAndNextProvider, setServiceAccessPointsProvider } from "./ports";
export type { ScheduleProvider, ReservationFacilityProvider, CurrentAndNextProvider, CurrentAndNext } from "./ports";
export const dispatchModule = {
  name: "dispatch",
  events: {
    "incident.damage_reported": onDamageReported,
    "credentials.rejected": onCredentialsRejected,
    "device.tampered": onDeviceTampered,
    "device.battery_reported": onBatteryReported,
    "device.offline": onDeviceOffline,
    "device.online": onDeviceOnline,
    "reservation.confirmed": onReservationChanged,
    "reservation.cancelled": onReservationChanged,
    "reservation.conflicted": onReservationChanged,
    "occurrence.rebooked": onReservationChanged,
  },
  jobs: { "dispatch.retain_event_log": retainEventLog, "dispatch.evaluate_lights": evaluateFacilityLights, "dispatch.check_offline": checkOffline },
};
export { listServiceTasks, takeServiceTask, completeServiceTask, cancelServiceTask } from "./service-tasks";
