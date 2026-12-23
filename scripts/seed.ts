import { readFileSync } from "node:fs";
import { db } from "../lib/db";
const load = (f: string) => readFileSync(f, "utf8");
await db.query(load("db/schema.sql"));
for (const t of ["restaurants", "dishes"])
  await db.query(`insert into ${t} select * from json_populate_recordset(null::${t}, $1) on conflict (id) do nothing`, [load(`data/${t}.json`)]);
console.log((await db.query("select (select count(*) from restaurants) r, (select count(*) from dishes) d")).rows[0]);
await db.end();
