import { warsaw } from "./clock";
import type { Lock } from "./types";

export const LOCKS: readonly Lock[] = [
  {
    id: "lock-brama",
    name: "Brama — ul. Husarska",
    facilityId: "orlik-husarska",
    online: true,
    state: "locked",
    codes: [
      { pin: "4821", from: warsaw("2026-12-15", "18:50"), to: warsaw("2026-12-15", "20:05"), label: "Rezerwacja k7Q2" },
      { pin: "9034", from: warsaw("2026-12-15", "20:50"), to: warsaw("2026-12-15", "22:05"), label: "Rezerwacja p2L8" },
    ],
  },
  {
    id: "lock-zaplecze",
    name: "Zaplecze — szatnie",
    facilityId: "orlik-husarska",
    online: true,
    state: "locked",
    codes: [
      { pin: "4821", from: warsaw("2026-12-15", "18:50"), to: warsaw("2026-12-15", "20:05"), label: "Rezerwacja k7Q2" },
    ],
  },
  {
    id: "lock-sala",
    name: "Wejście boczne — sala SP 31",
    facilityId: "sala-husarska",
    online: false,
    state: "locked",
    codes: [],
  },
] as const;
