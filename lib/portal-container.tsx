"use client";

import { createContext, useContext } from "react";

/**
 * Element, do którego portalują się Drawer/Sheet/Popover.
 * Domyślnie `undefined` → document.body. Makiety podają ekran telefonu,
 * żeby dolne arkusze otwierały się w ramce, a nie na całym oknie.
 */
const PortalContainerContext = createContext<HTMLElement | null>(null);

export const PortalContainerProvider = PortalContainerContext.Provider;

export function usePortalContainer(): HTMLElement | undefined {
  return useContext(PortalContainerContext) ?? undefined;
}
