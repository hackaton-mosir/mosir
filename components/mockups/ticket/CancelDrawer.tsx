"use client";

import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerFooter, DrawerHeader, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer";
import { formatPrice } from "@/lib/format";
import { CTA_CLASS, CTA_SECONDARY_CLASS } from "../ui";

interface CancelDrawerProps {
  readonly label: string;
  readonly what: string;
  readonly refund: number;
  readonly onConfirm?: () => void;
  readonly triggerClassName?: string;
}

/** Anulowanie z kwotą zwrotu przed potwierdzeniem — w dolnym arkuszu. */
export function CancelDrawer({ label, what, refund, triggerClassName, onConfirm }: CancelDrawerProps) {
  return (
    <Drawer>
      <DrawerTrigger asChild>
        <Button variant="ghost" className={triggerClassName ?? `${CTA_SECONDARY_CLASS} text-state-conflict`}>{label}</Button>
      </DrawerTrigger>
      <DrawerContent>
        <DrawerHeader className="text-left">
          <DrawerTitle className="mk-heading text-2xl">Anulować {what}?</DrawerTitle>
          <DrawerDescription className="text-base">
            Zwrócimy <strong className="text-foreground">{formatPrice(refund)}</strong> na kartę w ciągu 3 dni roboczych.
            PIN przestanie działać od razu.
          </DrawerDescription>
        </DrawerHeader>
        <DrawerFooter>
          <DrawerClose asChild>
            <Button variant="destructive" className={CTA_CLASS} onClick={() => { onConfirm?.(); toast.success(`Anulowano. Zwrot ${formatPrice(refund)} zlecony.`); }}>
              Anuluj i zwróć {formatPrice(refund)}
            </Button>
          </DrawerClose>
          <DrawerClose asChild>
            <Button variant="ghost" className={CTA_SECONDARY_CLASS}>Zostawiam rezerwację</Button>
          </DrawerClose>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}
