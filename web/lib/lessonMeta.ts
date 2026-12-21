// Lesson ids live here so the game engine can count them without importing
// the full lesson text. lib/lessons.ts must define a lesson for each id.
export const LESSON_IDS = [
  "what-is-a-share",
  "nse-bse-nifty",
  "order-types",
  "reading-charts",
  "profit-and-loss",
  "diversification",
  "risk-and-stop-loss",
  "measuring-risk",
  "costs-and-emotions",
] as const;
export type LessonId = (typeof LESSON_IDS)[number];
