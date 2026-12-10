import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";

const RULES = [
  { id: "wejscie", title: "Wejście i PIN", body: "PIN działa od 10 minut przed startem do 5 minut po końcu. Wpisujesz go na bramie i przy drzwiach zaplecza." },
  { id: "anulowanie", title: "Anulowanie i zwroty", body: "Do 24 h przed terminem zwracamy 100%. Później 50%. Gdy szkoła zabierze termin — zawsze 100% albo inny termin." },
  { id: "zasady", title: "Zasady korzystania", body: "Obuwie sportowe, bez korków metalowych. Po grze zostaw porządek i zamknij bramę." },
] as const;

export function RulesAccordion() {
  return (
    <section aria-labelledby="regulamin" className="px-4 pt-6">
      <h2 id="regulamin" className="mk-heading text-xl">Regulamin</h2>
      <Accordion type="single" collapsible defaultValue="wejscie">
        {RULES.map((r) => (
          <AccordionItem key={r.id} value={r.id}>
            <AccordionTrigger className="min-h-12 items-center text-base">{r.title}</AccordionTrigger>
            <AccordionContent className="text-muted-foreground">{r.body}</AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </section>
  );
}
