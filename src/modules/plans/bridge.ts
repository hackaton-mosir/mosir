/**
 * Bridge from a compiled facility plan (DSL) plus the facility card from the CMS to the
 * runtime `FacilityModel`. Booking, calendar, access and pricing keep reading the same model;
 * rules, actions, links and webhooks travel along in `model.dsl`.
 */
import { BUILTIN_SCHEDULES, type DslModel } from "@/src/modules/dsl";
import type { CompiledFacilityModel, FacilityCard, FacilitySeed, SettingDeclaration } from "./types";

const WEEK = [1, 2, 3, 4, 5, 6, 7];
const LESSONS = [{ days: [1, 2, 3, 4, 5], from: "08:00", to: "15:00" }];

/** Settings every facility has. Keys are storage keys; the DSL names them lessons, school_events, … */
export function builtinSettings(): Record<string, SettingDeclaration> {
  const list: SettingDeclaration[] = [
    { key: "godziny_dostepnosci", type: "weekly_schedule", owner: "school", label: BUILTIN_SCHEDULES.opening_hours.label,
      help: "Rezerwacje są dostępne po lekcjach i w weekendy.", limits: {},
      default: [{ days: [1, 2, 3, 4, 5], from: "16:00", to: "22:00" }, { days: [6, 7], from: "08:00", to: "22:00" }] },
    { key: "blokady_szkoly", type: "date_blocks", owner: "school", label: BUILTIN_SCHEDULES.school_events.label,
      help: "Szkoła ma zawsze pierwszeństwo. Nakładające się rezerwacje wymagają przeniesienia.", limits: {}, default: [] },
    { key: "przerwy_serwisowe", type: "date_blocks", owner: "school", label: BUILTIN_SCHEDULES.maintenance.label,
      help: "Serwis, dni świąteczne i zamknięcia obiektu.", limits: {}, default: [] },
    { key: "dni_wolne_od_szkoly", type: "date_list", owner: "school", label: BUILTIN_SCHEDULES.days_off.label,
      help: "W tych dniach nie obowiązuje stała blokada szkolna 08:00–15:00.", limits: {}, default: [] },
    { key: "cennik", type: "price_table", owner: "school", label: "Cennik wynajmu",
      help: "Ceny za godzinę. Cena rezerwacji zależy od czasu jej trwania.", limits: {},
      default: [{ days: WEEK, from: "08:00", to: "22:00", price_per_hour: 10000 }] },
    { key: "czas_na_platnosc", type: "duration", owner: "school", label: "Czas na płatność",
      help: "Nieopłacona rezerwacja zwalnia termin po upływie tego czasu.", limits: { min: 5, max: 30 }, default: 15 },
    { key: "dlugosc_pinu", type: "number", owner: "school", label: "Długość PIN-u",
      help: "Zmiana dotyczy nowych rezerwacji. Wydane kody zachowują długość do końca swoich okien.", limits: { min: 4, max: 8 }, default: 6 },
  ];
  return Object.fromEntries(list.map((s) => [s.key, s]));
}

const human = (name: string) => {
  const text = name.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
};

export function toFacilityModel(dsl: DslModel, card: FacilityCard, seed: FacilitySeed = {}): CompiledFacilityModel {
  const [spaceName, space] = Object.entries(dsl.spaces)[0];
  const groups = Object.values(space.sell);
  const recurring = space.recurring || groups.some((g) => g.recurring);
  const types: ("single" | "recurring")[] = groups.length ? ["single", ...(recurring ? ["recurring" as const] : [])] : [];
  const maxSlots = Math.max(space.maxSlots, ...groups.map((g) => g.maxSlots ?? 0));

  const resources = space.parts === 1
    ? [{ name: spaceName, capacityLabel: space.label ?? (space.places ? `${space.places} miejsc` : human(spaceName)) }]
    : Array.from({ length: space.parts }, (_, i) => ({ name: `${spaceName}-${i + 1}`, capacityLabel: `${space.label ?? human(spaceName)}: część ${i + 1} z ${space.parts}${space.places ? `, ${space.places} miejsc` : ""}` }));

  const entry = space.devices.filter((name) => ["lock", "turnstile"].includes(dsl.devices[name].type));
  const kindOf = { lock: "lock", turnstile: "lock", light: "switch", intercom: "intercom" } as const;
  const devices = Object.entries(dsl.devices).flatMap(([name, d]) => {
    const kind = kindOf[d.type as keyof typeof kindOf];
    if (!kind) return [];
    const extra = seed.devices?.[name] ?? {};
    return [{ name, driver: "sim" as const, kind, ...(extra.battery !== undefined ? { battery: extra.battery } : {}), ...(extra.bring ? { bring: extra.bring } : {}) }];
  });
  const light = space.devices.find((name) => dsl.devices[name].type === "light");

  const settings = builtinSettings();
  for (const [name, schedule] of Object.entries(dsl.schedules)) {
    if (schedule.builtin || !schedule.settingKey) continue;
    settings[schedule.settingKey] = { key: schedule.settingKey, type: "date_blocks", owner: schedule.owner, label: schedule.label,
      help: `Grafik „${name}” z planu obiektu.`, limits: {}, default: [] };
  }
  for (const [name, field] of Object.entries(dsl.fields)) {
    const key = `pole_${name}`;
    const type = field.type === "duration" ? "duration" : "number";
    const unit = { number: "", money: " Wartość w złotych.", percent: " Wartość w procentach.", duration: " Wartość w minutach." }[field.type];
    settings[key] = { key, type, owner: field.owner, label: field.label, help: `Pole „${name}” z planu obiektu.${unit}`, limits: { min: 0 }, default: field.default } as SettingDeclaration;
  }
  for (const [key, value] of Object.entries(seed.settings ?? {})) {
    if (settings[key]) settings[key] = { ...settings[key], default: value } as SettingDeclaration;
  }

  // closed_during names only extra schedules (the compiler refuses built-ins), and each has its own setting.
  const closedKeys = space.closedDuring.map((name) => dsl.schedules[name].settingKey!);

  return {
    ...card,
    timezone: "Europe/Warsaw",
    resources,
    booking: {
      slotMinutes: space.slotMinutes, granularityMinutes: 15, maxSlots, leadMinutes: 30, horizonDays: 30,
      holdMinutes: 15, holdSettingKey: "czas_na_platnosc", cancelUntilHours: 24, maxActiveHoldsPerEmail: 3,
      types, recurring: { horizonDays: 180, minOccurrences: 2 },
    },
    calendar: {
      schoolWeekly: LESSONS, schoolSettingKeys: ["blokady_szkoly", ...closedKeys], maintenanceSettingKey: "przerwy_serwisowe",
      operatorHoursSettingKey: "godziny_dostepnosci", schoolDaysOffSettingKey: "dni_wolne_od_szkoly",
    },
    pricing: { settingKey: "cennik", currency: "PLN" },
    access: {
      path: "default",
      points: entry.map((name, position) => ({ name, device: name, position })),
      paths: [{ name: "default", points: entry, label: entry.map((name) => entryHint(name, dsl)) }],
      devices,
      valid: { beforeMinutes: 10, afterMinutes: 5 },
    },
    ...(light ? { lighting: { device: light } } : {}),
    settings,
    dsl,
  };
}

function entryHint(name: string, dsl: DslModel): string {
  const device = dsl.devices[name];
  if (device.accepts === "pin") return `${human(name)}: wpisz PIN z biletu.`;
  if (device.accepts === "qr") return `${human(name)}: przyłóż kod QR z biletu.`;
  return `${human(name)}: otwórz przyciskiem z wiadomości.`;
}
