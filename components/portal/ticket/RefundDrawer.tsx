"use client";

import { Button } from "@/components/ui/button";
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerFooter, DrawerHeader, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer";
import { CTA_CLASS, CTA_SECONDARY_CLASS } from "@/components/portal/ui";
import { formatPrice } from "@/lib/format";

/** Presentational until a server refund quote and cancellation mutation are available. */
export function RefundDrawer({ refundGrosze, conflict = false }: { readonly refundGrosze: number; readonly conflict?: boolean }) {
  const amount = formatPrice(refundGrosze / 100);
  return <Drawer autoFocus>
    <DrawerTrigger asChild>
      <Button variant="ghost" className={`${CTA_SECONDARY_CLASS} text-state-conflict`}>
        {conflict ? `Zwróć pieniądze · ${amount}` : "Anuluj"}
      </Button>
    </DrawerTrigger>
    <DrawerContent className="mx-auto w-full max-w-3xl overflow-y-auto motion-reduce:animate-none">
      <DrawerHeader className="gap-3 text-left">
        <DrawerTitle className="mk-heading text-2xl">{conflict ? "Zwrot za zmianę przez szkołę" : "Anulować rezerwację?"}</DrawerTitle>
        <DrawerDescription className="text-base">
          {conflict ? <>Kwota pełnego zwrotu: <strong className="text-foreground">{amount}</strong>.</> :
            <>Przewidywany zwrot: <strong className="text-foreground">{amount}</strong>. Podgląd zasad demo: od 24 h przed terminem 100%, od 2 h 50%, później 0%. Ostateczna kwota wymaga wyceny operatora.</>}
          {" "}Anulowanie i zwroty nie są jeszcze obsługiwane w tej wersji portalu.
          Rezerwacja pozostanie bez zmian.
        </DrawerDescription>
      </DrawerHeader>
      <DrawerFooter className="pb-[max(1rem,env(safe-area-inset-bottom))]">
        <Button disabled className={`${CTA_CLASS} h-auto min-h-14 whitespace-normal`} aria-describedby="refund-unavailable">
          {conflict ? `Potwierdź zwrot · ${amount}` : `Anuluj i zwróć · ${amount}`}
        </Button>
        <p id="refund-unavailable" className="text-center text-sm text-muted-foreground">Ta akcja będzie dostępna po podłączeniu obsługi zwrotów.</p>
        <DrawerClose asChild><Button variant="outline" className={`${CTA_SECONDARY_CLASS} border-input`}>Zostawiam rezerwację</Button></DrawerClose>
      </DrawerFooter>
    </DrawerContent>
  </Drawer>;
}
