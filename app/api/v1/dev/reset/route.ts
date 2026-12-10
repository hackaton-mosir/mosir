import { route } from "@/src/server/http";
import { resetDemo } from "@/src/server/dev";
import { ResetRequestSchema } from "@/src/server/dev-contracts";
import { revalidateCatalog } from "@/src/server/catalog-cache";

const reset = route({ auth: "dev", body: ResetRequestSchema, transaction: false, handler: () => resetDemo() });

// Reset reseeds plans and settings; the cached catalog must not outlive it.
export const POST: typeof reset = async (...args) => {
  const response = await reset(...args);
  if (response.ok) revalidateCatalog();
  return response;
};
