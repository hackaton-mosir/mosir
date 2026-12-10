import { vi } from "vitest";

// Route handlers are called directly, outside the Next.js runtime that backs next/cache.
vi.mock("server-only", () => ({}));
vi.mock("next/cache", async (importOriginal) => ({
  ...await importOriginal<typeof import("next/cache")>(),
  cacheLife: vi.fn(), cacheTag: vi.fn(), revalidateTag: vi.fn(),
}));
