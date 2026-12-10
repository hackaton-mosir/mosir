import { sql, type SQL } from "drizzle-orm";
import { timestamp, uuid } from "drizzle-orm/pg-core";

// Konwencje: uuid generowany w aplikacji, kwoty w groszach (integer),
// czasy jako timestamptz, statusy jako text z CHECK (łatwiej migrować niż enumy).

export const id = () => uuid("id").primaryKey();
export const tstz = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
/** Czas techniczny (zegar bazy), nie biznesowy. */
export const createdAt = () => tstz("created_at").notNull().defaultNow();

/** `CHECK (col IN ('a', 'b'))` dla statusów trzymanych jako text. */
export function oneOf(column: SQL | { name: string }, values: readonly string[]): SQL {
  const col = "name" in column ? sql.identifier(column.name) : column;
  return sql`${col} IN (${sql.join(
    values.map((v) => sql.raw(`'${v.replace(/'/g, "''")}'`)),
    sql`, `,
  )})`;
}
