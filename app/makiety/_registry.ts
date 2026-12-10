import type { ComponentType } from "react";

import { ListingScreen } from "@/components/mockups/screens/ListingScreen";
import { ResultsEmptyScreen, ResultsScreen } from "@/components/mockups/screens/ResultsScreen";
import { SummaryScreen, SummaryTakenScreen } from "@/components/mockups/screens/SummaryScreens";
import { GatewayScreen, HoldScreen } from "@/components/mockups/screens/PaymentScreens";
import { TicketScreen, SeriesTicketScreen } from "@/components/mockups/screens/TicketScreens";
import { ExpiredScreen, ConflictScreen } from "@/components/mockups/screens/StateScreens";
import { MyReservationsScreen } from "@/components/mockups/screens/MyReservationsScreen";
import { SeriesScreen } from "@/components/mockups/screens/SeriesScreen";
import { PanelDashboardScreen } from "@/components/mockups/screens/PanelDashboardScreen";
import { PanelSettingsScreen } from "@/components/mockups/screens/PanelSettingsScreen";
import { PanelReservationsScreen } from "@/components/mockups/screens/PanelReservationsScreen";
import { SimulatorScreen } from "@/components/mockups/screens/SimulatorScreen";
import { StartScreen } from "@/components/mockups/screens/StartScreen";
import { SCREEN_SLUGS, type ScreenProps, type ScreenSlug } from "@/components/mockups/variant";

export type ScreenGroup = "Portal — S1" | "Portal — stany" | "Portal — seria" | "Panel CMS" | "Dev";

export interface ScreenEntry {
  readonly slug: ScreenSlug;
  readonly title: string;
  readonly route: string;
  readonly group: ScreenGroup;
  readonly Component: ComponentType<ScreenProps>;
}

export const SCREENS: readonly ScreenEntry[] = [
  { slug: "start", title: "Start", route: "/", group: "Portal — S1", Component: StartScreen },
  { slug: "wyniki", title: "Wyniki", route: "/szukaj", group: "Portal — S1", Component: ResultsScreen },
  { slug: "ogloszenie", title: "Ogłoszenie", route: "/o/:slug", group: "Portal — S1", Component: ListingScreen },
  { slug: "podsumowanie", title: "Podsumowanie", route: "/o/:slug/rezerwuj", group: "Portal — S1", Component: SummaryScreen },
  { slug: "bramka", title: "Bramka testowa", route: "bramka", group: "Portal — S1", Component: GatewayScreen },
  { slug: "rezerwacja-hold", title: "Rezerwacja — hold", route: "/r/:token", group: "Portal — S1", Component: HoldScreen },
  { slug: "bilet", title: "Bilet z PIN-em", route: "/r/:token", group: "Portal — S1", Component: TicketScreen },
  { slug: "wyniki-puste", title: "Brak wyników", route: "/szukaj", group: "Portal — stany", Component: ResultsEmptyScreen },
  { slug: "podsumowanie-zajety", title: "Slot zajęty", route: "/o/:slug/rezerwuj", group: "Portal — stany", Component: SummaryTakenScreen },
  { slug: "rezerwacja-wygasla", title: "Rezerwacja wygasła", route: "/r/:token", group: "Portal — stany", Component: ExpiredScreen },
  { slug: "rezerwacja-konflikt", title: "Konflikt ze szkołą", route: "/r/:token", group: "Portal — stany", Component: ConflictScreen },
  { slug: "moje-rezerwacje", title: "Moje rezerwacje", route: "/moje-rezerwacje", group: "Portal — stany", Component: MyReservationsScreen },
  { slug: "seria", title: "Seria co tydzień", route: "/o/:slug", group: "Portal — seria", Component: SeriesScreen },
  { slug: "bilet-seria", title: "Bilet serii", route: "/r/:token", group: "Portal — seria", Component: SeriesTicketScreen },
  { slug: "panel-pulpit", title: "Pulpit", route: "/panel", group: "Panel CMS", Component: PanelDashboardScreen },
  { slug: "panel-ustawienia", title: "Ustawienia obiektu", route: "/panel/obiekty/:id/ustawienia", group: "Panel CMS", Component: PanelSettingsScreen },
  { slug: "panel-rezerwacje", title: "Rezerwacje obiektu", route: "/panel/obiekty/:id/rezerwacje", group: "Panel CMS", Component: PanelReservationsScreen },
  { slug: "symulator", title: "Symulator urządzeń", route: "/symulator", group: "Dev", Component: SimulatorScreen },
];

export const SCREEN_GROUPS: readonly ScreenGroup[] = ["Portal — S1", "Portal — stany", "Portal — seria", "Panel CMS", "Dev"];

export function getScreen(slug: string): ScreenEntry | undefined {
  return SCREENS.find((s) => s.slug === slug);
}

// Każdy slug z listy ma wpis w rejestrze.
const missing = SCREEN_SLUGS.filter((slug) => !getScreen(slug));
if (missing.length > 0) throw new Error(`Brak ekranów w rejestrze: ${missing.join(", ")}`);
