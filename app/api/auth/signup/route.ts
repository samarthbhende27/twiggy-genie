import { z } from "zod";
import { createUser, profileSchema } from "../../../../lib/auth";
const body = profileSchema.extend({ email: z.string().email(), password: z.string().min(8), address: z.string().min(3) });
export async function POST(req: Request) {
  const p = body.safeParse(await req.json().catch(() => null));
  if (!p.success) return Response.json({ error: p.error.issues }, { status: 400 });
  const { email, password, ...profile } = p.data;
  try { return Response.json({ token: await createUser(profile, email.toLowerCase(), password) }); }
  catch (e: any) { if (e.code === "23505") return Response.json({ error: "email already registered" }, { status: 409 }); throw e; }
}
