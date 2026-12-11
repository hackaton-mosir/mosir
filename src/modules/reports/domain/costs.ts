/** Założenia demonstracyjne, nie księgowość MOSiR. Kwoty w groszach za pełny
 * miesiąc i jeden obiekt (nie zasób); bez proporcjonowania do dni otwarcia.
 * Utrzymanie obejmuje energię i serwis (dla basenu także obsługę ratowniczą).
 * Udział centrum zdalnego: 1000 zł/obiekt/miesiąc. Prowizja: 1,5% przychodu,
 * zaokrąglana do grosza osobno dla każdego obiektu. Nie obejmuje inwestycji.
 */
export const demoMonthlyCosts = {
  orlik: { dispatcherGrosze: 100_000, maintenanceEnergyGrosze: 180_000, batteriesGrosze: 2_000 },
  sala: { dispatcherGrosze: 100_000, maintenanceEnergyGrosze: 250_000, batteriesGrosze: 3_000 },
  basen: { dispatcherGrosze: 100_000, maintenanceEnergyGrosze: 1_500_000, batteriesGrosze: 10_000 },
} as const;
export const DEMO_PAYMENT_FEE_BASIS_POINTS = 150;
export type CostMetrics = {
  operatingCostGrosze: number; costPerSellableHourGrosze: number | null;
  costPerBookedHourGrosze: number | null; resultGrosze: number;
};
export function costMetrics(operatingCostGrosze: number, revenueGrosze: number, sellableHours: number, bookedHours: number): CostMetrics {
  return { operatingCostGrosze, resultGrosze: revenueGrosze - operatingCostGrosze,
    costPerSellableHourGrosze: sellableHours > 0 ? operatingCostGrosze / sellableHours : null,
    costPerBookedHourGrosze: bookedHours > 0 ? operatingCostGrosze / bookedHours : null };
}
export function monthlyOperatingCost(type: keyof typeof demoMonthlyCosts, revenueGrosze: number): number {
  const assumptions = demoMonthlyCosts[type];
  return assumptions.dispatcherGrosze + assumptions.maintenanceEnergyGrosze + assumptions.batteriesGrosze +
    Math.round(revenueGrosze * DEMO_PAYMENT_FEE_BASIS_POINTS / 10_000);
}
