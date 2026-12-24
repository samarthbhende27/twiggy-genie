export type Diet = "veg" | "jain" | "eggetarian" | "nonveg";
export type Profile = { diet: Diet; allergens: string[] };
export type Dish = { veg_type: "veg" | "egg" | "nonveg"; jain_friendly: boolean; allergens: string[] };

const ALIAS: Record<string, string> = { milk: "dairy", lactose: "dairy", wheat: "gluten", prawn: "shellfish", soya: "soy", groundnut: "peanut", nut: "tree_nut" };
const norm = (a: string) => { const k = a.trim().toLowerCase().replace(/[\s-]+/g, "_").replace(/s$/, ""); return ALIAS[k] ?? k; };

/** Returns why a dish is unsafe for this user, or null if it is allowed. */
export function blockReason(p: Profile, d: Dish): string | null {
  const mine = p.allergens.map(norm);
  const hit = d.allergens.find((a) => mine.includes(norm(a)));
  if (hit) return `contains ${hit}`;
  if (p.diet === "jain" && !(d.veg_type === "veg" && d.jain_friendly)) return "not Jain-friendly";
  if (p.diet === "veg" && d.veg_type !== "veg") return "not vegetarian";
  if (p.diet === "eggetarian" && d.veg_type === "nonveg") return "non-vegetarian";
  return null;
}

/** open_hours like "10:00-23:00" or "18:00-02:00", read in IST. */
export function isOpen(r: { is_open: boolean; open_hours: string }, now = new Date()): boolean {
  if (!r.is_open) return false;
  const t = (now.getUTCHours() * 60 + now.getUTCMinutes() + 330) % 1440;
  const [from, to] = r.open_hours.split("-").map((s) => { const [h, m] = s.split(":").map(Number); return h * 60 + m; });
  return from <= to ? t >= from && t < to : t >= from || t < to;
}
