/** Helper format kecil yang dipakai beberapa komponen UI. */

export function shortAddress(a: string): string {
  return `${a.slice(0, 6)}...${a.slice(-4)}`;
}

export function verdictClass(v: string): string {
  if (v === "kritis") return "badge badge-critical";
  if (v === "berisiko") return "badge badge-risky";
  if (v === "waspada") return "badge badge-warn";
  return "badge badge-safe";
}
