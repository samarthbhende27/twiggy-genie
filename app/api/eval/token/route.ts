import { createUser, profileSchema } from "../../../../lib/auth";
export async function POST(req: Request) {
  const p = profileSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return Response.json({ error: p.error.issues }, { status: 400 });
  return Response.json({ token: await createUser(p.data) });
}
