import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import type { Listing } from "@/lib/portal/types";

export function RulesAccordion({ listing }: { readonly listing: Listing }) {
  const { facility } = listing;
  const rules = [
    { id: "wejscie", title: "Wejście i PIN", body: `Po opłaceniu rezerwacji zobaczysz PIN i instrukcję wejścia. Kod działa od ${listing.accessBeforeMinutes} minut przed startem do ${listing.accessAfterMinutes} minut po końcu, wyłącznie na ścieżce dostępu do tego obiektu.` },
    { id: "anulowanie", title: "Anulowanie i zwroty", body: `Anulowanie z pełnym zwrotem jest możliwe do ${listing.cancelUntilHours} h przed terminem. Później anulowanie jest niedostępne. Gdy szkoła zajmie termin, wybierasz przeniesienie bez dopłaty albo pełny zwrot za ten termin.` },
    { id: "zasady", title: "Zasady korzystania", body: facility.type === "basen" ? "Na basenie przestrzegaj poleceń ratownika. Obowiązuje strój kąpielowy i klapki w zapleczu sanitarnym." : facility.type === "orlik" ? "Obuwie sportowe, bez korków metalowych. Po grze zostaw porządek i zamknij bramę." : "Używaj czystego obuwia sportowego z podeszwą niebrudzącą parkietu. Po zajęciach odłóż sprzęt i zostaw porządek." },
  ];
  return (
    <section aria-labelledby="regulamin" className="scroll-mt-20">
      <h2 id="regulamin" className="mk-heading scroll-mt-20 text-xl">Regulamin obiektu</h2>
      <Accordion type="single" collapsible defaultValue="wejscie" className="[&_*]:motion-reduce:animate-none [&_*]:motion-reduce:transition-none">
        {rules.map((rule) => (
          <AccordionItem key={rule.id} value={rule.id}>
            <AccordionTrigger className="min-h-12 items-center text-base">{rule.title}</AccordionTrigger>
            <AccordionContent className="h-auto! text-sm leading-relaxed text-muted-foreground">{rule.body}</AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </section>
  );
}
