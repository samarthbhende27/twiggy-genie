"use client";
import { useRef, useState } from "react";

const box = { border: "1px solid #8886", borderRadius: 8, padding: 12 };
const field = { padding: 8, font: "inherit" };

export default function Page() {
  const [token, setToken] = useState("");
  const [log, setLog] = useState<{ who: string; text: string }[]>([]);
  const [cart, setCart] = useState<any>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const history = useRef<any[]>([]);

  async function auth(e: any) {
    e.preventDefault();
    const mode = e.nativeEvent.submitter.value;
    const f: any = Object.fromEntries(new FormData(e.currentTarget));
    if (mode === "signup") {
      f.allergens = f.allergens.split(",").map((s: string) => s.trim()).filter(Boolean);
      f.budget = f.budget ? Number(f.budget) : undefined;
    }
    const r = await fetch(`/api/auth/${mode}`, { method: "POST", body: JSON.stringify(f) });
    const d = await r.json().catch(() => ({}));
    if (d.token) setToken(d.token);
    else setError(mode === "login" ? "Wrong email or password." : "Check your details: a new email, a password of 8+ characters and an address are required.");
  }

  async function send(e: any) {
    e.preventDefault();
    if (!text.trim() || busy) return;
    const add = (who: string, t: string) => setLog((l) => [...l, { who, text: t }]);
    add("You", text); setText(""); setBusy(true);
    try {
      const r = await fetch("/api/chat", { method: "POST", headers: { authorization: `Bearer ${token}` },
        body: JSON.stringify({ messages: [...history.current, { role: "user", content: text }] }) });
      if (!r.ok) throw new Error();
      const reader = r.body!.pipeThrough(new TextDecoderStream()).getReader();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        const lines = (buf + value).split("\n");
        buf = lines.pop()!;
        for (const line of lines) {
          const ev = JSON.parse(line);
          if (ev.type === "tool") add("Tool", `${ev.name} ${ev.args} → ${ev.result.slice(0, 120)}`);
          if (ev.type === "text") add("Genie", ev.text);
          if (ev.type === "done") { history.current = ev.history; setCart(ev.cart); }
        }
      }
    } catch { add("Genie", "Connection problem. Please try again."); }
    setBusy(false);
  }

  return (
    <main style={{ maxWidth: 900, margin: "auto", padding: 16, fontFamily: "system-ui" }}>
      <h1>Twiggy Genie</h1>
      {!token ? (
        <form onSubmit={auth} style={{ display: "grid", gap: 8, maxWidth: 360 }}>
          <input style={field} name="email" type="email" placeholder="Email" required />
          <input style={field} name="password" type="password" placeholder="Password (8+ characters)" required />
          <p>Only for sign up:</p>
          <input style={field} name="address" placeholder="Address" />
          <select style={field} name="city">{["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"].map((c) => <option key={c}>{c}</option>)}</select>
          <select style={field} name="diet">{["veg", "nonveg", "jain", "eggetarian"].map((d) => <option key={d}>{d}</option>)}</select>
          <input style={field} name="allergens" placeholder="Allergens, e.g. peanut, dairy" />
          <input style={field} name="budget" type="number" min="1" placeholder="Budget ₹" />
          <button style={field} value="login">Log in</button>
          <button style={field} value="signup">Sign up</button>
          <p>{error}</p>
        </form>
      ) : (
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
          <section style={{ flex: "2 1 320px" }}>
            {log.map((m, i) => (
              <p key={i} style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", ...(m.who === "Tool" ? { ...box, fontSize: 12, opacity: 0.7 } : {}) }}><b>{m.who}: </b>{m.text}</p>
            ))}
            {busy && <p>Genie is working…</p>}
            <form onSubmit={send} style={{ display: "flex", gap: 8 }}>
              <input style={{ ...field, flex: 1 }} value={text} onChange={(e) => setText(e.target.value)} placeholder="Something spicy under 300" />
              <button style={field} disabled={busy}>Send</button>
            </form>
          </section>
          <aside style={{ ...box, flex: "1 1 220px", alignSelf: "start" }}>
            <h2>Cart</h2>
            {!cart?.items.length ? <p>Empty</p> : (<>
              <p>{cart.restaurant_name}</p>
              {cart.items.map((i: any) => <p key={i.dish_id}>{i.qty} × {i.name}: ₹{i.line_total}</p>)}
              <b>Total ₹{cart.total} · about {cart.eta_minutes} min</b>
            </>)}
          </aside>
        </div>
      )}
    </main>
  );
}
