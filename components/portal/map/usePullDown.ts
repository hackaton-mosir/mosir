"use client";

import { useRef, type PointerEvent, type TouchEvent } from "react";

/** How far a finger/mouse must travel downwards before the map expands. */
export const PULL_THRESHOLD_PX = 56;

export interface PullDownHandlers {
  readonly onTouchStart: (event: TouchEvent) => void;
  readonly onTouchMove: (event: TouchEvent) => void;
  readonly onPointerDown: (event: PointerEvent) => void;
  readonly onPointerMove: (event: PointerEvent) => void;
  readonly onPointerUp: () => void;
}

/**
 * Detects a downward swipe. Touch uses passive touch events so the page keeps
 * scrolling normally upwards; a pull only counts while the page is at the top.
 * Mouse drags use pointer events (touch pointers are cancelled by native panning).
 */
export function usePullDown(onPull: () => void): PullDownHandlers {
  const startY = useRef<number | null>(null);
  const begin = (y: number) => { startY.current = window.scrollY <= 0 ? y : null; };
  const move = (y: number) => {
    if (startY.current === null || y - startY.current < PULL_THRESHOLD_PX) return;
    startY.current = null;
    onPull();
  };
  return {
    onTouchStart: (event) => begin(event.touches[0].clientY),
    onTouchMove: (event) => move(event.touches[0].clientY),
    onPointerDown: (event) => { if (event.pointerType === "mouse") begin(event.clientY); },
    onPointerMove: (event) => { if (event.pointerType === "mouse" && event.buttons === 1) move(event.clientY); },
    onPointerUp: () => { startY.current = null; },
  };
}
