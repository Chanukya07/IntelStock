"use client";
import { useTick } from "./motion";

/** Shows a number that glows green or red for a moment when it moves. */
export default function TickNumber({ value, text, className = "" }: { value: number | null | undefined; text: string; className?: string }) {
  const t = useTick(value);
  return <span key={t.key} className={`${className} ${t.cls}`.trim()}>{text}</span>;
}
