/** Instrukcja wejścia jako numerowane kroki. */
export function EntrySteps({ steps }: { steps: readonly string[] }) {
  return (
    <section aria-labelledby="wejscie" className="flex flex-col gap-3">
      <h2 id="wejscie" className="mk-heading text-lg">Jak wejść</h2>
      <ol className="flex flex-col gap-0">
        {steps.map((step, i) => (
          <li key={step} className="relative flex gap-3 pb-4 last:pb-0">
            {i < steps.length - 1 && <span className="absolute top-9 bottom-0 left-[17px] w-0.5 bg-border" aria-hidden />}
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">{i + 1}</span>
            <span className="pt-1.5">{step}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
