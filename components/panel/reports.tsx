"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { MonthlyReportResponseSchema, type MonthlyReport } from "@/src/contracts/api/panel";
import { useResource } from "./use-resource";
import { EmptyState, ErrorState, LoadingState, PageHeading } from "./shared";

const number = (value: number, digits = 1) => new Intl.NumberFormat("pl-PL", { maximumFractionDigits: digits }).format(value);
const money = (grosze: number) => new Intl.NumberFormat("pl-PL", { style: "currency", currency: "PLN" }).format(grosze / 100);
const signed = (value: number) => `${value > 0 ? "+" : ""}${number(value)}`;

function ReportData({ report }: { report: MonthlyReport }) {
  const { totals, baseline } = report;
  const kpis = [
    { label: "Zarezerwowane godziny", value: `${number(totals.bookedHours)} h`,
      detail: baseline ? `Przed pilotażem: ${number(baseline.bookedHours)} h` : "Brak wartości odniesienia" },
    { label: "Wykorzystanie godzin operatora", value: `${number(totals.utilisationPct)}%`,
      detail: `${number(totals.bookedHours)} z ${number(totals.sellableHours)} dostępnych godzin` },
    { label: "Przychód z rezerwacji", value: money(totals.revenueGrosze),
      detail: baseline ? `Przed pilotażem: ${money(baseline.revenueGrosze)}` : "Opłacone, zakończone terminy" },
    { label: "Incydenty", value: number(totals.incidentCount, 0),
      detail: baseline ? `Przed pilotażem: ${baseline.incidentCount}` : "Nowe alerty w wybranym miesiącu" },
  ];
  return (
    <>
      <div className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map(kpi => (
          <Card key={kpi.label} className="min-w-0 gap-3 p-5">
            <h2 className="text-sm font-medium text-muted-foreground">{kpi.label}</h2>
            <p className="mk-heading break-words text-3xl tabular-nums">{kpi.value}</p>
            <p className="text-xs text-muted-foreground">{kpi.detail}</p>
          </Card>
        ))}
      </div>
      {totals.bookedHours === 0 && <EmptyState>Brak zakończonych, opłaconych rezerwacji w tym miesiącu.</EmptyState>}
      <Card className="gap-5 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="mk-heading text-2xl">Wykorzystanie obiektów</h2>
            <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
              Udział zarezerwowanego czasu w dostępnych godzinach operatora, po odjęciu czasu szkoły i zamknięć.
              Raport obejmuje obiekty dostępne w sprzedaży; obiekty „wkrótce” są poza pilotażem.
            </p>
          </div>
          <div className="flex flex-wrap gap-4 text-xs" aria-label="Legenda wykresu">
            <span className="flex items-center gap-2"><span className="size-3 rounded-sm bg-primary" />Wybrany miesiąc</span>
            <span className="flex items-center gap-2"><span className="size-3 rounded-sm bg-muted-foreground/40" />Przed pilotażem</span>
          </div>
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          {report.facilities.map(facility => (
            <div key={facility.id} className="min-w-0 space-y-2">
              <div className="flex items-start justify-between gap-3 text-sm">
                <h3 className="font-semibold">{facility.name}</h3>
                <span className="shrink-0 tabular-nums">{number(facility.utilisationPct)}%</span>
              </div>
              <svg role="img" aria-label={`${facility.name}: ${number(facility.utilisationPct)}%, przed pilotażem ${facility.baseline ? `${number(facility.baseline.utilisationPct)}%` : "brak danych"}`}
                viewBox="0 0 400 32" className="h-8 w-full" preserveAspectRatio="none">
                <rect width="400" height="12" rx="3" className="fill-muted" />
                <rect width={Math.min(100, facility.utilisationPct) * 4} height="12" rx="3" className="fill-primary" />
                <rect y="20" width="400" height="8" rx="3" className="fill-muted" />
                <rect y="20" width={Math.min(100, facility.baseline?.utilisationPct ?? 0) * 4} height="8" rx="3" className="fill-muted-foreground/40" />
              </svg>
              <p className="text-xs text-muted-foreground">{number(facility.bookedHours)} / {number(facility.sellableHours)} h · przed pilotażem: {facility.baseline ? `${number(facility.baseline.utilisationPct)}%` : "brak danych"}</p>
            </div>
          ))}
        </div>
        {baseline && (
          <p className="rounded-lg bg-secondary p-4 text-sm leading-relaxed">
            Wykorzystanie łącznie: <strong>{number(totals.utilisationPct)}%</strong> wobec {number(baseline.utilisationPct)}% przed pilotażem.
            {report.utilisationChangePp !== null && <> Zmiana: <strong>{signed(report.utilisationChangePp)} p.p.</strong></>}
            {report.bookedHoursChangePct !== null && <> Liczba zarezerwowanych godzin: <strong>{signed(report.bookedHoursChangePct)}%</strong>.</>}
          </p>
        )}
      </Card>
      <Card className="min-w-0 gap-4 p-5 sm:p-6">
        <h2 className="mk-heading text-2xl">Wyniki według obiektu</h2>
        <p className="text-sm text-muted-foreground">Założenia demonstracyjne: miesięcznie na obiekt 1000 zł udziału centrum zdalnego; energia i serwis: Orlik 1800 zł, sala 2500 zł, basen 15 000 zł (z obsługą ratowniczą); baterie: odpowiednio 20, 30 i 100 zł. Prowizja płatności: 1,5% przychodu. Pełny miesiąc, bez nakładów inwestycyjnych. Wynik = przychód − koszt. Koszt godziny = koszt / dostępne lub zarezerwowane godziny; „—” oznacza brak godzin. Incydenty obejmują także alerty już rozwiązane. Na małym ekranie przesuń tabelę w bok.</p>
        <Table>
          <TableHeader><TableRow>
            <TableHead>Obiekt</TableHead><TableHead className="text-right">Godziny</TableHead>
            <TableHead className="text-right">Dostępne h</TableHead><TableHead className="text-right">Wykorzystanie</TableHead>
            <TableHead className="text-right">Przychód</TableHead><TableHead className="text-right">Koszt miesięczny</TableHead>
            <TableHead className="text-right">Koszt godziny udostępnionej</TableHead>
            <TableHead className="text-right">Koszt godziny wykorzystanej</TableHead>
            <TableHead className="text-right">Wynik</TableHead><TableHead className="text-right">Próby włamania</TableHead>
            <TableHead className="text-right">Niska bateria</TableHead><TableHead className="text-right">Offline</TableHead><TableHead className="text-right">Naruszenie zamka</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {[...report.facilities, { id: "total", name: "Razem", ...totals }].map(row => (
              <TableRow key={row.id} className={row.id === "total" ? "bg-muted/50 font-semibold" : ""}>
                <TableCell className="max-w-48 whitespace-normal">{row.name}</TableCell>
                <TableCell className="text-right tabular-nums">{number(row.bookedHours)}</TableCell>
                <TableCell className="text-right tabular-nums">{number(row.sellableHours)}</TableCell>
                <TableCell className="text-right tabular-nums">{number(row.utilisationPct)}%</TableCell>
                <TableCell className="text-right tabular-nums">{money(row.revenueGrosze)}</TableCell>
                <TableCell className="text-right tabular-nums">{money(row.operatingCostGrosze)}</TableCell>
                <TableCell className="text-right tabular-nums">{row.costPerSellableHourGrosze === null ? "—" : money(row.costPerSellableHourGrosze)}</TableCell>
                <TableCell className="text-right tabular-nums">{row.costPerBookedHourGrosze === null ? "—" : money(row.costPerBookedHourGrosze)}</TableCell>
                <TableCell className="text-right tabular-nums">{money(row.resultGrosze)}</TableCell>
                <TableCell className="text-right tabular-nums">{row.incidents.BRUTE_FORCE}</TableCell>
                <TableCell className="text-right tabular-nums">{row.incidents.LOW_BATTERY}</TableCell>
                <TableCell className="text-right tabular-nums">{row.incidents.OFFLINE}</TableCell>
                <TableCell className="text-right tabular-nums">{row.incidents.TAMPER}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
      <p className="max-w-4xl text-xs leading-relaxed text-muted-foreground">
        Dane demonstracyjne, strefa Europe/Warsaw. Przychód dotyczy opłaconych, zrealizowanych terminów w wybranym miesiącu,
        niezależnie od daty wpłaty. Dostępne godziny wynikają z opublikowanego planu i zapisanych ustawień kalendarza.
        Zmiana harmonogramu przelicza dostępność także w starszych raportach. „Przed pilotażem” to stałe, przykładowe wartości miesięczne, a nie pomiar miasta.
        Basen nie jest jeszcze w sprzedaży online, więc nie wchodzi do raportu ani do porównania.
      </p>
    </>
  );
}

export function ReportsScreen() {
  const [month, setMonth] = useState("2026-11");
  const [draft, setDraft] = useState(month);
  const { data, error, loading, refresh } = useResource(`/panel/reports?month=${encodeURIComponent(month)}`, MonthlyReportResponseSchema);
  const label = new Intl.DateTimeFormat("pl-PL", { month: "long", year: "numeric", timeZone: "Europe/Warsaw" }).format(new Date(`${month}-15T12:00:00Z`));
  return (
    <>
      <PageHeading eyebrow="Raport dla gminy · S9" title="Miesięczny raport pilotażu">
        <p className="max-w-2xl text-muted-foreground">Godziny, wykorzystanie, przychód i incydenty dla obiektów dostępnych na Twoim koncie.</p>
      </PageHeading>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <form className="flex flex-wrap items-end gap-3" onSubmit={event => { event.preventDefault(); if (/^20\d{2}-(0[1-9]|1[0-2])$/.test(draft)) setMonth(draft); }}>
          <div className="space-y-2">
            <label htmlFor="report-month" className="block text-sm font-semibold">Miesiąc raportu</label>
            <Input id="report-month" type="month" required min="2000-01" max="2099-12" value={draft} onChange={event => setDraft(event.target.value)} className="h-11 w-48" />
          </div>
          <Button type="submit" className="h-11">Pokaż raport</Button>
        </form>
        {data && error === undefined && !loading && <a className="inline-flex h-11 items-center gap-2 rounded-lg border px-4 text-sm font-semibold hover:bg-muted"
          href={`/api/v1/panel/reports?month=${month}&format=csv`} download>
          <Download className="size-4" aria-hidden />Pobierz CSV
        </a>}
      </div>
      <p className="text-sm font-semibold capitalize" aria-live="polite">{label}</p>
      {loading && <LoadingState />}
      {error !== undefined && <ErrorState error={error} retry={refresh} />}
      {data && error === undefined && <ReportData report={data} />}
    </>
  );
}
