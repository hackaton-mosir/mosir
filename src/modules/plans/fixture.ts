/** Small complete source used to exercise the loader through its public API. */
export const validPlan = `dsl: 1
facility:
  slug: orlik-test
  name: Orlik testowy
  type: orlik
  school: sp-31
  address: Husarska 7
resources:
  - { name: boisko }
calendar:
  granularity: 15m
  school:
    - { days: [1, 2, 3, 4, 5], from: "08:00", to: "15:00" }
    - settings.blokady
  operator: settings.godziny
  maintenance: settings.serwis
  school_days_off: settings.wolne
booking:
  slot: 60m
  types: [single]
  hold: settings.hold
pricing: { table: settings.cennik }
settings:
  godziny:
    type: weekly_schedule
    owner: operator
    label: Godziny
    default: [{ days: [1, 2, 3, 4, 5, 6, 7], from: "16:00", to: "22:00" }]
  blokady: { type: date_blocks, owner: school, label: Blokady, default: [] }
  serwis: { type: date_blocks, owner: operator, label: Serwis, default: [] }
  wolne: { type: date_list, owner: school, label: Wolne, default: [] }
  cennik:
    type: price_table
    owner: operator
    label: Cennik
    default: [{ days: [1, 2, 3, 4, 5, 6, 7], from: "16:00", to: "22:00", price_per_hour: 12000 }]
  hold: { type: duration, owner: operator, label: Płatność, default: 15 }
devices:
  zamek: { driver: sim, kind: lock }
access_points:
  brama: { device: zamek }
paths:
  default: { points: [brama], label: ["Wejdź przez bramę."] }
access:
  path: default
`;
