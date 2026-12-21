// Indian number formatting helpers.
const inr0 = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const inr2 = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = new Intl.NumberFormat("en-IN");

export const rupees = (n: number, decimals: 0 | 2 = 2) => (decimals === 0 ? inr0 : inr2).format(n);
export const count = (n: number) => num.format(n);
export const pct = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(2)}%`;
export const signedRupees = (n: number, decimals: 0 | 2 = 2) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${rupees(Math.abs(n), decimals)}`;
/** "₹10.5 L", "₹1.2 Cr" style for big headline numbers. */
export function compactRupees(n: number): string {
  const a = Math.abs(n), sign = n < 0 ? "−" : "";
  if (a >= 1e7) return `${sign}₹${(a / 1e7).toFixed(2)} Cr`;
  if (a >= 1e5) return `${sign}₹${(a / 1e5).toFixed(2)} L`;
  return `${sign}${rupees(a, 0)}`;
}
export function istTime(ms: number): string {
  return new Date(ms).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
}
export function istDateTime(ms: number): string {
  return new Date(ms).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
}
export const toneOf = (n: number) => (n > 0 ? "up" : n < 0 ? "down" : "flat");
