import { isInDstWindow, timeToMinutes } from "@/src/core/time";
import type { ParsedPlan } from "./schema";
import type { Path, Report } from "./source";
import type { FacilityModel, SettingDeclaration, SettingType } from "./types";

export function compilePlan(plan: ParsedPlan, report: Report, settingKeys: readonly string[] = []): FacilityModel {
  const settings: Record<string, SettingDeclaration> = Object.fromEntries(Object.entries(plan.settings).map(([key, declaration]) => [key, {
    key, type: declaration.type, owner: declaration.owner, label: declaration.label, help: declaration.help,
    limits: { ...declaration.limits, ...(declaration.min === undefined ? {} : { min: declaration.min }),
      ...(declaration.max === undefined ? {} : { max: declaration.max }) }, default: declaration.default,
  } as SettingDeclaration]));
  function bind(ref: string | undefined, type: SettingType, path: Path): string | undefined {
    if (!ref) {
      const candidates = Object.keys(settings).filter((key) => settings[key].type === type);
      if (candidates.length === 1) return candidates[0];
      report(candidates.length ? "ambiguous_binding" : "missing_setting", path,
        candidates.length ? `Wskaż jedno ustawienie typu ${type}` : `Brak ustawienia typu ${type}`);
      return;
    }
    const key = ref.replace(/^settings\./, "");
    if (!Object.hasOwn(settings, key) && !settingKeys.includes(key)) {
      report("unknown_reference", path, `Ustawienie \`${ref}\` nie istnieje`);
    } else if (Object.hasOwn(settings, key) && settings[key].type !== type) {
      report("invalid_value", path, `Ustawienie \`${ref}\` musi mieć typ ${type}`);
    }
    return key;
  }
  const granularity = plan.calendar.granularity;
  const aligned = (n: number, path: Path) => {
    if (n % granularity) report("not_aligned", path, `Wartość ${n} min nie jest wielokrotnością ${granularity} min`);
  };
  aligned(plan.booking.slot, ["booking", "slot"]);
  const checkHours = (rule: { from: string; to: string }, path: Path) => {
    for (const side of ["from", "to"] as const) {
      const t = rule[side];
      aligned(timeToMinutes(t), [...path, side]);
      if (isInDstWindow(t)) report("not_allowed_dst_window", [...path, side], "Godziny w oknie zmiany czasu 02:00–03:00 są niedozwolone");
    }
    if (timeToMinutes(rule.from) <= 120 && timeToMinutes(rule.to) >= 180) {
      report("not_allowed_dst_window", path, "Przedział obejmuje okno zmiany czasu 02:00–03:00");
    }
  };
  plan.calendar.school.forEach((value, i) => {
    if (typeof value !== "string") checkHours(value, ["calendar", "school", i]);
  });
  for (const [key, declaration] of Object.entries(settings)) {
    if (declaration.type !== "weekly_schedule" || !Array.isArray(declaration.default)) continue;
    declaration.default.forEach((rule, i) => {
      if (rule && typeof rule === "object" && typeof rule.from === "string" && typeof rule.to === "string"
        && /^(?:[012]\d):[0-5]\d$/.test(rule.from) && /^(?:[012]\d):[0-5]\d$/.test(rule.to)) {
        checkHours(rule, ["settings", key, "default", i]);
      }
    });
  }
  const deviceEntries = Object.entries(plan.devices);
  deviceEntries.forEach(([name, device]) => {
    if (device.driver !== "sim") report("unknown_driver", ["devices", name, "driver"], `Sterownik \`${device.driver}\` nie jest zainstalowany`);
  });
  Object.entries(plan.access_points).forEach(([name, point]) => {
    const device = Object.hasOwn(plan.devices, point.device) ? plan.devices[point.device] : undefined;
    if (!device) report("unknown_reference", ["access_points", name, "device"], `Urządzenie \`${point.device}\` nie istnieje`);
    else if (device.kind !== "lock") report("no_credential_strategy", ["access_points", name, "device"], `Punkt \`${name}\` nie obsługuje PIN-u`);
  });
  const paths = Object.entries(plan.paths).map(([name, value]) => {
    const points = Array.isArray(value) ? value : value.points;
    points.forEach((point, i) => {
      if (!Object.hasOwn(plan.access_points, point)) report("unknown_reference", ["paths", name, ...(Array.isArray(value) ? [] : ["points"]), i], `Punkt \`${point}\` nie istnieje`);
    });
    return { name, points, label: Array.isArray(value) ? [] : value.label };
  });
  if (!Object.hasOwn(plan.paths, plan.access.path)) report("unknown_reference", ["access", "path"], `Ścieżka \`${plan.access.path}\` nie istnieje`);
  const resourceNames = plan.resources.map((resource) => resource.name);
  if (new Set(resourceNames).size !== resourceNames.length) report("invalid_value", ["resources"], "Nazwy zasobów muszą być unikalne");
  const operatorHoursSettingKey = bind(plan.calendar.operator, "weekly_schedule", ["calendar", "operator"]) ?? "";
  const schoolSettingKeys = plan.calendar.school.flatMap((value, i) => typeof value === "string"
    ? [bind(value, "date_blocks", ["calendar", "school", i]) ?? ""] : []);
  const maintenanceSettingKey = plan.calendar.maintenance ? bind(plan.calendar.maintenance, "date_blocks", ["calendar", "maintenance"]) : undefined;
  const schoolDaysOffSettingKey = plan.calendar.school_days_off ? bind(plan.calendar.school_days_off, "date_list", ["calendar", "school_days_off"]) : undefined;
  const pricingKey = bind(plan.pricing.table, "price_table", ["pricing", "table"]) ?? "";
  const holdSettingKey = typeof plan.booking.hold === "string" ? bind(plan.booking.hold, "duration", ["booking", "hold"]) : undefined;
  const holdMinutes = typeof plan.booking.hold === "number" ? plan.booking.hold : settings[holdSettingKey ?? ""]?.default;
  if (typeof holdMinutes !== "number" || !Number.isInteger(holdMinutes) || holdMinutes <= 0) {
    report("invalid_value", ["booking", "hold"], "Czas na płatność musi być dodatnią liczbą minut");
  }
  return {
    ...plan.facility, urlSlug: plan.facility.urlSlug ?? plan.facility.slug, timezone: plan.calendar.timezone,
    resources: plan.resources.map((r) => ({ name: r.name, capacityLabel: r.capacity_label })),
    booking: { slotMinutes: plan.booking.slot, granularityMinutes: granularity, maxSlots: plan.booking.max_slots,
      leadMinutes: plan.booking.lead_time, horizonDays: plan.booking.horizon / 1440,
      holdMinutes: typeof holdMinutes === "number" ? holdMinutes : 15, holdSettingKey,
      cancelUntilHours: plan.booking.cancel_until / 60, maxActiveHoldsPerEmail: plan.booking.max_active_holds_per_email,
      types: plan.booking.types, recurring: { horizonDays: plan.booking.recurring.horizon / 1440, minOccurrences: plan.booking.recurring.min_occurrences } },
    calendar: { schoolWeekly: plan.calendar.school.filter((r): r is Exclude<typeof r, string> => typeof r !== "string"),
      schoolSettingKeys, operatorHoursSettingKey, maintenanceSettingKey, schoolDaysOffSettingKey },
    pricing: { settingKey: pricingKey, currency: plan.pricing.currency },
    access: { path: plan.access.path, points: Object.entries(plan.access_points).map(([name, point], i) => ({ name, device: point.device, position: point.position ?? i })),
      paths, devices: deviceEntries.map(([name, device]) => ({ ...device, name, driver: "sim" })),
      valid: { beforeMinutes: plan.access.valid.before_minutes, afterMinutes: plan.access.valid.after_minutes } }, settings,
  };
}
