import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { db } from "./db";

export const CITIES: Record<string, [number, number]> = {
  bengaluru: [12.9716, 77.5946], mumbai: [19.076, 72.8777], delhi: [28.6139, 77.209],
  hyderabad: [17.385, 78.4867], chennai: [13.0827, 80.2707], pune: [18.5204, 73.8567],
};
export const profileSchema = z.object({
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),
  allergens: z.array(z.string()).default([]),
  city: z.string().refine((c) => c.toLowerCase() in CITIES, "unknown city"),
  budget: z.number().positive().int().optional(),
  address: z.string().optional(),
});
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export const newToken = () => { const token = randomBytes(32).toString("hex"); return { token, hash: sha(token) }; };
export const hashPassword = (pw: string, salt = randomBytes(16).toString("hex")) => `${salt}:${scryptSync(pw, salt, 32).toString("hex")}`;
export const checkPassword = (pw: string, stored: string) => timingSafeEqual(Buffer.from(hashPassword(pw, stored.split(":")[0])), Buffer.from(stored));

export async function createUser(p: z.infer<typeof profileSchema>, email?: string, password?: string) {
  const { token, hash } = newToken();
  const [lat, lng] = CITIES[p.city.toLowerCase()];
  await db.query(
    "insert into users(email,password_hash,token_hash,diet,allergens,city,address,lat,lng,budget) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
    [email ?? null, password ? hashPassword(password) : null, hash, p.diet, p.allergens, p.city, p.address ?? null, lat, lng, p.budget ?? null]);
  return token;
}
export async function userFromRequest(req: Request) {
  const token = req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return null;
  return (await db.query("select * from users where token_hash=$1", [sha(token)])).rows[0] ?? null;
}
