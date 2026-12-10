import { beforeEach, expect, test, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { setupTestDb, truncateAll } from "./helpers/db";
import { seedDemoStructure, demoNow } from "./helpers/demo";
import { engineClock } from "@/src/db/schema";
import { bootstrap } from "@/src/composition";
import { loadCatalog } from "@/src/server/catalog";
import { getListing, searchListings } from "@/src/server/portal";

const db = setupTestDb();
beforeEach(async () => {
  bootstrap(); await truncateAll(db); await seedDemoStructure(db);
  await db.insert(engineClock).values({ id: 1, offsetMs: +demoNow - Date.now() });
});

test("loadCatalog returns every published facility with its school name and latest setting values", async () => {
  const catalog = await loadCatalog(db);

  expect(catalog.map((entry) => entry.record.slug)).toEqual(["basen-rury", "orlik-husarska", "orlik-krasnicka", "sala-husarska", "sala-rury"]);
  const salaRury = catalog.find((entry) => entry.record.slug === "sala-rury")!;
  expect(salaRury.schoolName).toBeTruthy();
  expect(salaRury.settings[salaRury.record.model.pricing.settingKey]).toEqual(expect.any(Array));
});

test("portal listings built from a supplied catalog match listings that load it themselves", async () => {
  const catalog = await loadCatalog(db);

  expect(await searchListings({}, catalog)).toEqual(await searchListings({}));
  expect(await getListing("orlik-husarska", catalog)).toEqual(await getListing("orlik-husarska"));
});

test("portal listings take static facility data from the supplied catalog", async () => {
  const catalog = (await loadCatalog(db)).map((entry) => ({ ...entry, schoolName: "Szkoła z katalogu" }));

  const listing = await getListing("orlik-husarska", catalog);
  const search = await searchListings({}, catalog);

  expect(listing?.school.name).toBe("Szkoła z katalogu");
  expect(search.listings.every((item) => item.school.name === "Szkoła z katalogu")).toBe(true);
  expect(await getListing("nie-istnieje", catalog)).toBeNull();
});
