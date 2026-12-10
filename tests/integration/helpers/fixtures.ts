import type { DbExecutor } from "@/src/core/db";
import { newId } from "@/src/core/ids";
import { school, facility, resource } from "@/src/db/schema";
export async function createFacility(database: DbExecutor) {
  const schoolId = newId(), facilityId = newId(), resourceId = newId();
  await database.insert(school).values({ id: schoolId, slug: schoolId, name: "School", address: "Lublin" });
  await database.insert(facility).values({ id: facilityId, schoolId, slug: facilityId, name: "Orlik", type: "orlik", address: "Lublin" });
  await database.insert(resource).values({ id: resourceId, facilityId, name: "boisko" });
  return { schoolId, facilityId, resourceId };
}
