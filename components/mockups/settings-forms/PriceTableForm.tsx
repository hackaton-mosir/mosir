"use client";

import { useState } from "react";

import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { validatePrice, validateTimeRange } from "@/lib/mock/settings";
import { FieldError } from "./FieldError";

interface PriceRow {
  readonly id: string;
  readonly days: string;
  readonly from: string;
  readonly to: string;
  readonly price: string;
}

const INITIAL: readonly PriceRow[] = [
  { id: "p1", days: "pn–pt", from: "15:30", to: "17:00", price: "80" },
  { id: "p2", days: "pn–pt", from: "17:00", to: "22:00", price: "120" },
  { id: "p3", days: "sb–nd", from: "08:00", to: "20:00", price: "" },
];

/** price_table — wiersze: dni, godziny, cena. Puste pole pokazuje błąd przy polu. */
export function PriceTableForm() {
  const [rows, setRows] = useState(INITIAL);
  const update = (id: string, patch: Partial<PriceRow>) => setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Dni</TableHead>
          <TableHead>Godziny</TableHead>
          <TableHead className="text-right">Cena / h</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r) => {
          const rangeError = validateTimeRange(r);
          const priceError = validatePrice(r.price);
          return (
            <TableRow key={r.id} className="align-top">
              <TableCell className="pt-4 font-medium">{r.days}</TableCell>
              <TableCell className="tabular-nums">
                <div className="flex flex-wrap items-center gap-1">
                  <Input aria-label={`Cennik ${r.id} od`} value={r.from} onChange={(event) => update(r.id, { from: event.target.value })} aria-invalid={!!rangeError} className="h-11 w-13 px-1 text-center" />
                  <Input aria-label={`Cennik ${r.id} do`} value={r.to} onChange={(event) => update(r.id, { to: event.target.value })} aria-invalid={!!rangeError} className="h-11 w-13 px-1 text-center" />
                </div>
                {rangeError && <FieldError id={`${r.id}-range`}>{rangeError}</FieldError>}
              </TableCell>
              <TableCell className="text-right whitespace-normal">
                <span className="inline-flex items-center gap-1">
                  <Input
                    aria-label={`Cena ${r.days} ${r.from}–${r.to}`}
                    inputMode="numeric"
                    value={r.price}
                    onChange={(e) => update(r.id, { price: e.target.value })}
                    aria-invalid={!!priceError}
                    aria-describedby={priceError ? `${r.id}-price` : undefined}
                    className="h-11 w-16 text-right"
                  />
                  zł
                </span>
                {priceError && <FieldError id={`${r.id}-price`}>{priceError}</FieldError>}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
