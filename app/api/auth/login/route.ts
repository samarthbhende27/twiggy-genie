import { checkPassword, newToken } from "../../../../lib/auth";
import { db } from "../../../../lib/db";
export async function POST(req: Request) {
  const { email, password } = await req.json().catch(() => ({}));
  const u = (await db.query("select id,password_hash from users where email=$1", [String(email).toLowerCase()])).rows[0];
  if (!u || !checkPassword(String(password), u.password_hash)) return Response.json({ error: "invalid login" }, { status: 401 });
  const { token, hash } = newToken();
  await db.query("update users set token_hash=$1 where id=$2", [hash, u.id]);
  return Response.json({ token });
}
