import { dateBlocksSchema } from "./registry";
import type { DateBlock, DateBlockInput } from "./types";

/** Only school administrators edit settings, including legacy operator-owned DSL extras. */
export function canEdit(role: "operator" | "school_admin"): boolean {
  return role === "school_admin";
}

/** Preserve known ids on edit; replace client-invented ids with server-generated ones. */
export function assignBlockIds(value: DateBlockInput[], previous: DateBlock[], newId: () => string): DateBlock[] {
  const parsed = dateBlocksSchema.parse(value);
  const known = new Set(previous.map((block) => block.id));
  const assigned = new Set<string>();
  return parsed.map((block) => {
    const id = block.id && known.has(block.id) ? block.id : newId();
    if (!id || assigned.has(id) || (!block.id || !known.has(block.id)) && known.has(id)) {
      throw new Error("Generator musi zwracać nowe, unikalne identyfikatory blokad");
    }
    assigned.add(id);
    return { ...block, id };
  });
}
