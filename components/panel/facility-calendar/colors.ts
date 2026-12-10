/**
 * Calendar colours ("Kontrast": white = free, navy = taken, stripes = partly
 * taken; readable for colour-blind users and in print). They become CSS
 * variables (--cal-*) on the calendar wrapper; views only use the variables.
 */

import type { CSSProperties } from "react";
import type { Tone } from "./editor";

type ToneColors = { bg: string; fg: string; dot: string; text: string };
type Palette = {
  tones: Record<Tone, ToneColors>;
  lessons: { bg: string; fg: string };
  openColumn: string;
  booked: string;
  conflict: string;
};

const stripes = (a: string, b: string, size = 6) =>
  `repeating-linear-gradient(135deg, ${a} 0 ${size}px, ${b} ${size}px ${size * 2}px)`;
const split = (top: string, bottom: string) => `linear-gradient(to bottom, ${top} 50%, ${bottom} 50%)`;
const WHITE = "oklch(1 0 0)";
const INK = "oklch(0.2 0 0)";

export const CALENDAR_COLORS: Palette = {
  tones: {
    open: { bg: WHITE, fg: INK, dot: WHITE, text: "oklch(0.35 0 0)" },
    after_lessons: { bg: split("oklch(0.86 0.04 265)", WHITE), fg: INK, dot: split("oklch(0.6 0.08 265)", WHITE), text: "oklch(0.35 0.04 265)" },
    partial: { bg: stripes("oklch(0.78 0.06 265)", "oklch(0.96 0.01 265)", 4), fg: INK, dot: stripes("oklch(0.5 0.1 265)", WHITE, 2), text: "oklch(0.4 0.1 265)" },
    school: { bg: "oklch(0.28 0.09 265)", fg: WHITE, dot: "oklch(0.28 0.09 265)", text: "oklch(0.28 0.09 265)" },
    closed: { bg: "oklch(0.93 0 0)", fg: "oklch(0.45 0 0)", dot: "oklch(0.8 0 0)", text: "oklch(0.45 0 0)" },
    maintenance: { bg: stripes("oklch(0.74 0.16 60)", "oklch(0.86 0.11 70)", 4), fg: "oklch(0.24 0.06 50)", dot: stripes("oklch(0.7 0.17 60)", "oklch(0.88 0.1 70)", 2), text: "oklch(0.5 0.14 55)" },
  },
  lessons: { bg: stripes("oklch(0.95 0.015 265)", "oklch(0.88 0.04 265)"), fg: "oklch(0.32 0.08 265)" },
  openColumn: WHITE,
  booked: "oklch(0.45 0 0)",
  conflict: "oklch(0.58 0.22 27)",
};

/** Tailwind classes per tone, reading the variables set by calendarVars(). */
export const TONE_CLASS = {
  open: { cell: "[background:var(--cal-open-bg)] text-(--cal-open-fg)", dot: "[background:var(--cal-open-dot)]", text: "text-(--cal-open-text)" },
  after_lessons: { cell: "[background:var(--cal-after_lessons-bg)] text-(--cal-after_lessons-fg)", dot: "[background:var(--cal-after_lessons-dot)]", text: "text-(--cal-after_lessons-text)" },
  partial: { cell: "[background:var(--cal-partial-bg)] text-(--cal-partial-fg)", dot: "[background:var(--cal-partial-dot)]", text: "text-(--cal-partial-text)" },
  school: { cell: "[background:var(--cal-school-bg)] text-(--cal-school-fg)", dot: "[background:var(--cal-school-dot)]", text: "text-(--cal-school-text)" },
  maintenance: { cell: "[background:var(--cal-maintenance-bg)] text-(--cal-maintenance-fg)", dot: "[background:var(--cal-maintenance-dot)]", text: "text-(--cal-maintenance-text)" },
  closed: { cell: "[background:var(--cal-closed-bg)] text-(--cal-closed-fg)", dot: "[background:var(--cal-closed-dot)]", text: "text-(--cal-closed-text)" },
} satisfies Record<Tone, { cell: string; dot: string; text: string }>;

export function calendarVars(p: Palette = CALENDAR_COLORS): CSSProperties {
  const vars: Record<string, string> = {
    "--cal-lessons-bg": p.lessons.bg,
    "--cal-lessons-fg": p.lessons.fg,
    "--cal-open-column": p.openColumn,
    "--cal-booked": p.booked,
    "--cal-conflict": p.conflict,
  };
  for (const [tone, c] of Object.entries(p.tones)) {
    vars[`--cal-${tone}-bg`] = c.bg;
    vars[`--cal-${tone}-fg`] = c.fg;
    vars[`--cal-${tone}-dot`] = c.dot;
    vars[`--cal-${tone}-text`] = c.text;
  }
  return vars as CSSProperties;
}
