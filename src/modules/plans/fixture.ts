import type { FacilityCard } from "./types";

/** Facility card a test plan is compiled for (in production it comes from the CMS). */
export const testCard: FacilityCard = {
  slug: "orlik-test", urlSlug: "orlik-test", name: "Orlik testowy", type: "orlik", school: "sp-31",
  address: "Husarska 7", description: "", amenities: [], disciplines: [], photoHue: 0,
};

/** Small complete plan used to exercise the loader through its public API. */
export const validPlan = `spaces:
  boisko:
    label: Całe boisko
    slot: 60m
    devices: [brama, swiatlo]
    sell:
      residents: {}

devices:
  brama:   { type: lock, driver: sim, accepts: pin }
  swiatlo: { type: light, driver: sim }
`;
