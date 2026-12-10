/**
 * What exists in the facility DSL: device kinds, built-in objects, their methods, properties
 * and events. The validator, the editor dictionary and the runtime all read this one table.
 */

/** How a method argument is written: an expression, a text template, or a message name. */
export type ParamKind = "expr" | "text" | "message";
export type Param = { kind: ParamKind; required?: boolean };
export type MethodSpec = {
  params: Record<string, Param>;
  /** Allowed inside `booking.requested` / `booking.pricing` (no side effects outside the decision). */
  decision?: boolean;
  /** Can be given to a customer as a link (`@button`, `@link`, `@qr`) or used in `who: customer` actions. */
  customer?: boolean;
  label: string;
};

export const DEVICE_KINDS = {
  lock: {
    label: "zamek", methods: {
      open: { params: {}, customer: true, label: "otwórz" },
      lock: { params: {}, label: "zamknij" },
      hold_open: { params: {}, label: "trzymaj otwarte" },
    }, props: ["is_open"], events: ["opened", "failed"],
  },
  turnstile: {
    label: "kołowrót", methods: {
      pass: { params: {}, customer: true, label: "przepuść jedną osobę" },
      lock: { params: {}, label: "zablokuj" },
      hold_open: { params: {}, label: "trzymaj otwarte" },
    }, props: [], events: ["passed", "failed"],
  },
  light: {
    label: "światło", methods: {
      on: { params: { level: { kind: "expr" } }, label: "włącz" },
      off: { params: {}, label: "wyłącz" },
    }, props: ["is_on"], events: ["failed"],
  },
  locker: {
    label: "szafki", methods: {
      open: { params: {}, customer: true, label: "otwórz szafkę klienta" },
      release: { params: {}, label: "zwolnij szafkę" },
    }, props: [], events: ["opened", "failed"],
  },
  intercom: {
    label: "domofon", methods: { call: { params: { to: { kind: "text" } }, label: "zadzwoń" } },
    props: [], events: ["rang", "failed"],
  },
  sensor: { label: "czujnik", methods: {}, props: ["value"], events: ["reading", "failed"] },
} as const satisfies Record<string, { label: string; methods: Record<string, MethodSpec>; props: readonly string[]; events: readonly string[] }>;
export type DeviceKind = keyof typeof DEVICE_KINDS;

/** Drivers installed as plugins. Until real ones exist, each is backed by the simulator. */
export const DRIVERS: Record<string, { label: string; kinds: DeviceKind[]; accepts: ("pin" | "qr")[] }> = {
  sim: { label: "Symulator", kinds: ["lock", "turnstile", "light", "locker", "intercom", "sensor"], accepts: ["pin", "qr"] },
  ttlock: { label: "TTLock", kinds: ["lock"], accepts: ["pin"] },
  nuki: { label: "Nuki", kinds: ["lock"], accepts: ["pin"] },
  shelly: { label: "Shelly", kinds: ["light", "lock"], accepts: [] },
  "relay-http": { label: "Przekaźnik HTTP", kinds: ["light", "lock"], accepts: [] },
  gunnebo: { label: "Gunnebo", kinds: ["turnstile"], accepts: ["qr", "pin"] },
  metra: { label: "Metra", kinds: ["locker"], accepts: [] },
  "2n": { label: "2N", kinds: ["intercom", "lock"], accepts: ["pin"] },
};

export const PAYMENTS: Record<string, string> = {
  mock: "Testowa bramka", przelewy24: "Przelewy24", payu: "PayU",
  invoice: "Faktura", on_site: "Na miejscu", free: "Bezpłatnie",
};

export const SPACE = {
  methods: {
    block: { params: { for: { kind: "expr" }, from: { kind: "expr" }, until: { kind: "expr" }, reason: { kind: "text", required: true } }, label: "zablokuj termin" },
    unblock: { params: {}, label: "zdejmij blokady z planu" },
  } satisfies Record<string, MethodSpec>,
  props: ["is_booked", "next_booking_in"],
};
export const SCHEDULE = { props: ["active", "covers_booking", "next_start"], events: ["started", "ended"] };

const BOOKING_METHODS = {
  cancel: { params: { refund: { kind: "expr" }, reason: { kind: "text" } }, customer: true, label: "odwołaj" },
  move: { params: { to: { kind: "expr" } }, customer: true, label: "przenieś" },
  extend: { params: { by: { kind: "expr", required: true } }, customer: true, label: "przedłuż" },
  approve: { params: {}, label: "zaakceptuj" },
  reject: { params: { reason: { kind: "text", required: true } }, decision: true, label: "odrzuć" },
} satisfies Record<string, MethodSpec>;

/** Built-in objects. `context` says in which triggers the name exists (see `contextOf`). */
export const BUILTINS = {
  booking: {
    methods: BOOKING_METHODS,
    props: ["start", "end", "date", "week", "weekday", "starts_in", "part", "price", "recurring", "status", "cancel_reason", "answers", "note", "space"],
    events: ["requested", "pricing", "confirmed", "started", "ended", "cancelled", "no_show"],
  },
  bookings: { methods: {}, props: ["where"], events: [] },
  customer: {
    methods: { notify: { params: { message: { kind: "message" }, text: { kind: "text" } }, label: "wyślij wiadomość" } } satisfies Record<string, MethodSpec>,
    props: ["name", "email", "group", "no_shows"], events: [],
  },
  ticket: {
    methods: { resend: { params: {}, label: "wyślij bilet ponownie" }, revoke: { params: {}, label: "unieważnij bilet" } } satisfies Record<string, MethodSpec>,
    props: ["code", "valid_from", "valid_to"], events: [],
  },
  admin: { methods: { notify: { params: { text: { kind: "text", required: true } }, label: "powiadom" } } satisfies Record<string, MethodSpec>, props: [], events: [] },
  dispatcher: {
    methods: {
      notify: { params: { text: { kind: "text", required: true } }, label: "powiadom" },
      alert: { params: { text: { kind: "text", required: true } }, label: "alert" },
    } satisfies Record<string, MethodSpec>, props: [], events: [],
  },
  facility: { methods: {}, props: ["name", "address"], events: [] },
  now: { methods: {}, props: [], events: [] },
  today: { methods: {}, props: [], events: [] },
  sunset: { methods: {}, props: [], events: [] },
  price: { methods: {}, props: [], events: [] },
  input: { methods: {}, props: ["*"], events: [] },
  event: { methods: {}, props: ["*"], events: [] },
  secrets: { methods: {}, props: ["*"], events: [] },
} as const;
export type Builtin = keyof typeof BUILTINS;

/** Methods available on `bookings.where(…)`: everything a booking can do, applied to each match. */
export const QUERY = {
  filters: ["space", "part", "customer", "group", "status", "date", "from", "to", "week"],
  props: ["count", "any", "first"],
  methods: { cancel: BOOKING_METHODS.cancel, move: BOOKING_METHODS.move, approve: BOOKING_METHODS.approve } satisfies Record<string, MethodSpec>,
};

export const WEBHOOK = { send: { params: {}, label: "wyślij" } satisfies MethodSpec };
export const ACTION = { run: { params: {}, label: "uruchom" } satisfies MethodSpec };

/** Calendars every facility has; values live in the CMS. Keys are the storage keys of settings. */
export const BUILTIN_SCHEDULES = {
  lessons: { label: "Plan lekcji", owner: "school" },
  school_events: { label: "Zajęcia szkolne i wydarzenia", owner: "school", settingKey: "blokady_szkoly" },
  days_off: { label: "Dni bez lekcji", owner: "school", settingKey: "dni_wolne_od_szkoly" },
  opening_hours: { label: "Godziny otwarcia dla mieszkańców", owner: "operator", settingKey: "godziny_operatora" },
  maintenance: { label: "Przerwy operatora", owner: "operator", settingKey: "przerwy_serwisowe" },
} as const satisfies Record<string, { label: string; owner: "school" | "operator"; settingKey?: string }>;

export const FIELD_TYPES = ["number", "money", "percent", "duration"] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export const ASK_TYPES = ["number", "text", "toggle", "date", "datetime", "select"] as const;
export const WEBHOOK_FIELD_TYPES = ["text", "number", "money", "datetime", "date", "toggle"] as const;

export const SPACE_OPTIONS = ["label", "slot", "parts", "places", "only_parts", "recurring", "approval", "payment", "season", "open_during", "closed_during", "ask", "max_slots"] as const;
export const CUSTOMER_GROUPS = ["residents", "clubs", "organizers", "schools"] as const;

/** `set` targets and the triggers where they may be written. */
export const SETTABLE: Record<string, { triggers: string[]; label: string }> = {
  price: { triggers: ["booking.pricing"], label: "cena" },
  "ticket.code": { triggers: ["booking.requested", "booking.confirmed"], label: "kod biletu" },
  "ticket.valid_from": { triggers: ["booking.requested", "booking.confirmed"], label: "początek ważności biletu" },
  "ticket.valid_to": { triggers: ["booking.requested", "booking.confirmed"], label: "koniec ważności biletu" },
  "booking.note": { triggers: ["booking.*"], label: "notatka rezerwacji" },
};

export const DECISION_TRIGGERS = ["booking.requested", "booking.pricing"];

export const EMBEDS: Record<string, { args: ("target" | "value" | "text" | "name")[]; optional?: number; label: string }> = {
  link: { args: ["target"], label: "adres wykonujący metodę" },
  button: { args: ["text", "target"], label: "przycisk wykonujący metodę" },
  qr: { args: ["value"], label: "kod QR z wartości albo linku" },
  code: { args: ["value"], label: "duży kod PIN" },
  barcode: { args: ["value"], label: "kod kreskowy" },
  photo: { args: ["name"], label: "zdjęcie obiektu" },
  map: { args: [], label: "mapka z wejściem" },
  calendar: { args: [], label: "dodaj do kalendarza" },
  wallet: { args: [], label: "bilet do portfela" },
  dates: { args: [], label: "terminy serii" },
  divider: { args: [], label: "linia" },
};
export const FILTERS = ["date", "time", "money", "upper", "lower", "default"];
export const DEFAULT_MESSAGES = ["ticket", "reminder", "cancelled"];
