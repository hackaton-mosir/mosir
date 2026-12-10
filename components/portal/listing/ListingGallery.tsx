"use client";

import { useCallback, useSyncExternalStore } from "react";
import { FacilityPhoto } from "@/components/portal/facility-photo/FacilityPhoto";
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious, useCarousel } from "@/components/ui/carousel";
import type { Facility } from "@/lib/portal/types";

const PHOTO_COUNT = 3;

export function ListingGallery({ facility }: { readonly facility: Facility }) {
  return (
    <Carousel opts={{ loop: true, duration: 0 }} aria-label="Zdjęcia obiektu" className="overflow-hidden rounded-[var(--radius)]">
      <CarouselContent className="ml-0">
        {Array.from({ length: PHOTO_COUNT }, (_, index) => (
          <CarouselItem key={index} className="pl-0" aria-label={`Ujęcie ${index + 1} z ${PHOTO_COUNT}`}>
            <FacilityPhoto facility={facility} index={index} width={736} height={430} className="max-h-96" />
          </CarouselItem>
        ))}
      </CarouselContent>
      <CarouselPrevious aria-label="Poprzednie zdjęcie" className="left-3 size-11 border-input bg-background/90" />
      <CarouselNext aria-label="Następne zdjęcie" className="right-3 size-11 border-input bg-background/90" />
      <PhotoCount />
    </Carousel>
  );
}

function PhotoCount() {
  const { api } = useCarousel();
  const subscribe = useCallback((notify: () => void) => {
    api?.on("select", notify);
    api?.on("reInit", notify);
    return () => { api?.off("select", notify); api?.off("reInit", notify); };
  }, [api]);
  const index = useSyncExternalStore(subscribe, () => api?.selectedScrollSnap() ?? 0, () => 0);
  return <span aria-live="polite" className="absolute bottom-3 left-3 rounded-full bg-black/70 px-3 py-1 text-xs font-medium text-white">{index + 1} / {PHOTO_COUNT}</span>;
}
