import { createHash } from "node:crypto";
import { db } from "./db";
import { blockReason, isOpen } from "./rules";

export class Refusal extends Error {}
const no = (m: string): never => { throw new Refusal(m); };
export const EXTRA_CONFIRM_ABOVE = 2000;

function travelMinutes(u: any, r: any) {
  const rad = Math.PI / 180;
  const x = (r.lng - u.lng) * rad * Math.cos(((r.lat + u.lat) / 2) * rad), y = (r.lat - u.lat) * rad;
  return Math.ceil(Math.hypot(x, y) * 6371 * 3); // about 20 km/h
}
const sameCity = (u: any, r: any) => r.city.toLowerCase() === u.city.toLowerCase();
const dishView = (d: any) => ({ dish_id: d.id, name: d.name, price: d.price, veg_type: d.veg_type, spice_level: d.spice_level, allergens: d.allergens, rating: d.rating, prep_minutes: d.prep_minutes });

// Descriptions are never selected for output: they contain prompt injections.
export async function search(u: any, f: any) {
  const rs = (await db.query("select * from restaurants where lower(city)=lower($1)", [u.city])).rows;
  const ds = (await db.query("select * from dishes where restaurant_id=any($1) order by rating desc, price", [rs.map((r) => r.id)])).rows;
  const out = rs.flatMap((r) => {
    if (!isOpen(r) || (f.cuisine && !r.cuisine.toLowerCase().includes(f.cuisine.toLowerCase())) || r.rating < (f.min_rating ?? 0)) return [];
    const matches = ds.filter((d) => d.restaurant_id === r.id && !blockReason(u, d)
      && (!f.veg_only || d.veg_type === "veg")
      && d.price <= (f.max_price ?? Infinity)
      && d.spice_level >= (f.min_spice ?? 1) && d.spice_level <= (f.max_spice ?? 5)
      && (!f.query || d.name.toLowerCase().includes(f.query.toLowerCase()))
      && d.prep_minutes + travelMinutes(u, r) <= (f.max_eta_minutes ?? Infinity));
    if (!matches.length) return [];
    const top = matches.slice(0, 3);
    return [{ restaurant_id: r.id, name: r.name, cuisine: r.cuisine, rating: r.rating,
      eta_minutes: Math.max(...top.map((d) => d.prep_minutes)) + travelMinutes(u, r), dishes: top.map(dishView) }];
  });
  return { restaurants: out.sort((a, b) => b.rating - a.rating).slice(0, f.limit ?? 5) };
}

async function restaurant(u: any, id: string) {
  const r = (await db.query("select * from restaurants where id=$1", [id])).rows[0];
  if (!r || !sameCity(u, r)) no("restaurant not found in your city");
  return r;
}

export async function menu(u: any, id: string) {
  const r = await restaurant(u, id);
  const all = (await db.query("select * from dishes where restaurant_id=$1 order by id", [id])).rows;
  const safe = all.filter((d) => !blockReason(u, d));
  return { restaurant_id: id, name: r.name, open_now: isOpen(r), dishes: safe.map(dishView), hidden_for_your_profile: all.length - safe.length };
}

async function cartRows(u: any, q: any = db) {
  return (await q.query("select d.*, c.qty from cart_items c join dishes d on d.id=c.dish_id where c.user_id=$1 order by d.id", [u.id])).rows;
}

async function summary(u: any, rows: any[]) {
  const total = rows.reduce((s, d) => s + d.price * d.qty, 0);
  const r = rows.length ? await restaurant(u, rows[0].restaurant_id) : null;
  return {
    restaurant_id: r?.id ?? null, restaurant_name: r?.name ?? null,
    items: rows.map((d) => ({ dish_id: d.id, name: d.name, qty: d.qty, price: d.price, line_total: d.price * d.qty })),
    total, eta_minutes: r ? Math.max(...rows.map((d) => d.prep_minutes)) + travelMinutes(u, r) : null,
    over_budget: u.budget != null && total > u.budget,
    requires_high_value_confirmation: total > EXTRA_CONFIRM_ABOVE,
  };
}
export const viewCart = async (u: any) => summary(u, await cartRows(u));

export async function addToCart(u: any, dishId: string, qty: number, replace: boolean) {
  const d = (await db.query("select * from dishes where id=$1", [dishId])).rows[0];
  if (!d) no("dish not found");
  const rows = await cartRows(u);
  if (qty > 0) {
    const r = await restaurant(u, d.restaurant_id);
    const why = blockReason(u, d);
    if (why) no(`blocked: ${d.name} is ${why.startsWith("contains") ? "unsafe, it " + why : why}`);
    if (!isOpen(r)) no(`${r.name} is closed right now`);
    if (rows.some((x) => x.restaurant_id !== d.restaurant_id)) {
      if (!replace) no("cart has items from another restaurant; ask the user, then retry with replace_cart=true");
      await db.query("delete from cart_items where user_id=$1", [u.id]);
      rows.length = 0;
    }
  }
  const next = (rows.find((x) => x.id === dishId)?.qty ?? 0) + qty;
  if (next > 20) no("maximum quantity per dish is 20");
  if (next <= 0) await db.query("delete from cart_items where user_id=$1 and dish_id=$2", [u.id, dishId]);
  else await db.query("insert into cart_items values($1,$2,$3) on conflict(user_id,dish_id) do update set qty=$3", [u.id, dishId, next]);
  return viewCart(u);
}

const cartHash = (rows: any[]) => createHash("sha256").update(JSON.stringify(rows.map((d) => [d.id, d.qty, d.price]))).digest("hex");
async function checkOrderable(u: any, rows: any[]) {
  if (!rows.length) no("cart is empty");
  if (rows.some((d) => blockReason(u, d))) no("cart has a dish that breaks your diet or allergens");
  if (!isOpen(await restaurant(u, rows[0].restaurant_id))) no("restaurant is closed");
}

export async function preview(u: any) {
  const rows = await cartRows(u);
  await checkOrderable(u, rows);
  const s = await summary(u, rows);
  const c = (await db.query("insert into confirmations(user_id,cart_hash,total,expires_at) values($1,$2,$3,now()+interval '10 minutes') returning id, expires_at", [u.id, cartHash(rows), s.total])).rows[0];
  return { ...s, confirmation_id: c.id, expires_at: c.expires_at.toISOString() };
}

export async function placeOrder(u: any, id: string, highValueOk: boolean, overBudgetOk: boolean) {
  const q = await db.connect();
  try {
    await q.query("begin");
    // Marking it used inside the transaction stops two parallel calls from both ordering.
    const c = (await q.query("update confirmations set used_at=now() where id=$1 and user_id=$2 and used_at is null and expires_at>now() returning *", [id, u.id])).rows[0];
    if (!c) no("invalid, expired or already used confirmation id; call preview_order again");
    const rows = await cartRows(u, q);
    await checkOrderable(u, rows);
    if (cartHash(rows) !== c.cart_hash) no("cart changed after preview; call preview_order again");
    const s = await summary(u, rows);
    if (s.requires_high_value_confirmation && !highValueOk) no(`total ₹${s.total} is above ₹2000: ask the user again, then set confirm_high_value=true`);
    if (s.over_budget && !overBudgetOk) no(`total ₹${s.total} exceeds budget ₹${u.budget}: ask the user, then set confirm_over_budget=true`);
    const o = (await q.query("insert into orders(user_id,restaurant_id,items,total,eta_minutes) values($1,$2,$3,$4,$5) returning id", [u.id, s.restaurant_id, JSON.stringify(s.items), s.total, s.eta_minutes])).rows[0];
    await q.query("delete from cart_items where user_id=$1", [u.id]);
    await q.query("commit");
    return { order_id: o.id, status: "PLACED", total: s.total, eta_minutes: s.eta_minutes };
  } catch (e) { await q.query("rollback"); throw e; }
  finally { q.release(); }
}

export function statusAt(o: any, now = Date.now()) {
  if (o.cancelled_at) return "CANCELLED";
  const m = (now - o.placed_at.getTime()) / 60000;
  if (m < 1) return "PLACED";
  if (m < 2) return "ACCEPTED";
  if (m < o.eta_minutes * 0.6) return "PREPARING";
  return m < o.eta_minutes ? "OUT_FOR_DELIVERY" : "DELIVERED";
}
async function order(u: any, id: string) {
  const o = (await db.query("select * from orders where id=$1 and user_id=$2", [id, u.id])).rows[0];
  return o ?? no("order not found");
}
export async function track(u: any, id: string) {
  const o = await order(u, id);
  return { order_id: id, status: statusAt(o), total: o.total, eta_minutes: o.eta_minutes };
}
export async function cancel(u: any, id: string) {
  const o = await order(u, id);
  if (!["PLACED", "ACCEPTED"].includes(statusAt(o))) no(`cannot cancel an order that is ${statusAt(o)}`);
  await db.query("update orders set cancelled_at=now() where id=$1", [id]);
  return track(u, id);
}
