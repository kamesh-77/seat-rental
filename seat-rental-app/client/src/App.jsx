import { useState, useEffect } from "react";

const API = (import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? "http://localhost:5000" : "")) + "/api";
async function api(path, method = "GET", body) {
  const r = await fetch(API + path, {
    method, body: body ? JSON.stringify(body) : undefined,
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + localStorage.getItem("tok") },
  });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && path !== "/login") { localStorage.removeItem("tok"); location.reload(); }
  if (!r.ok) throw new Error(j.error || "Something went wrong");
  return j;
}
const today = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const dayNum = s => { const a = s.split("-"); return Math.round(Date.UTC(+a[0], a[1] - 1, +a[2]) / 864e5); };
const money = n => "₹" + Math.round(n).toLocaleString("en-IN");
const fmt = s => { const a = s.split("-"); return a[2] + "/" + a[1] + "/" + a[0].slice(2); };
const outQty = r => r.qty - r.returns.reduce((n, x) => n + x.qty, 0);
const paidOf = r => r.payments.reduce((n, x) => n + x.amount, 0);
function accrued(r) {
  const d = r.unit === "month" ? r.rate / 30 : r.rate, s = dayNum(r.from);
  let t = r.returns.reduce((n, x) => n + x.qty * d * Math.max(0, dayNum(x.date) - s + 1), 0);
  const o = outQty(r);
  if (o > 0) t += o * d * Math.max(0, dayNum(today()) - s + 1);
  return t;
}

function Login({ onDone }) {
  const [pw, setPw] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true); setErr("");
    try { const j = await api("/login", "POST", { password: pw }); localStorage.setItem("tok", j.token); onDone(); }
    catch (e) { setErr(e.message); } setBusy(false);
  };
  return <main><h1>Seat Rental Tracker</h1><div className="card">
    <label>Password</label><input type="password" value={pw} onChange={e => setPw(e.target.value)} onKeyDown={e => e.key === "Enter" && go()} />
    {err && <div className="err">{err}</div>}
    <button className="p" onClick={go} disabled={busy}>{busy ? "Waking up server… please wait" : "Log in"}</button></div></main>;
}

const blank = () => ({ name: "", phone: "", qty: "", from: today(), advance: "", rate: "", unit: "day", note: "" });

export default function App() {
  const [authed, setAuthed] = useState(!!localStorage.getItem("tok"));
  const [data, setData] = useState(null), [err, setErr] = useState(""), [filter, setFilter] = useState("out");
  const [panel, setPanel] = useState(null), [f, setF] = useState(blank()), [stock, setStock] = useState("");

  const load = async () => { try { const d = await api("/data"); setData(d); setStock(d.stock || ""); } catch (e) { setErr(e.message); } };
  useEffect(() => { if (authed) load(); }, [authed]);
  const run = async fn => { try { setErr(""); await fn(); await load(); setPanel(null); } catch (e) { setErr(e.message); } };

  if (!authed) return <Login onDone={() => setAuthed(true)} />;
  if (!data) return <main><p className="muted">{err || "Loading… the free server may take up to a minute to wake up."}</p></main>;

  const rentals = data.rentals, out = rentals.reduce((n, r) => n + outQty(r), 0);
  const due = rentals.reduce((n, r) => n + Math.max(0, accrued(r) - paidOf(r)), 0);
  const shown = rentals.filter(r => filter === "all" || (filter === "out" ? outQty(r) > 0 : outQty(r) === 0));
  const set = k => e => setF({ ...f, [k]: e.target.value });

  const exportCsv = () => {
    const rows = [["Customer", "Phone", "Seats given", "Date given", "Seats out", "Bill so far", "Paid", "Due"]]
      .concat(rentals.map(r => [r.name, r.phone || "", r.qty, r.from, outQty(r), Math.round(accrued(r)), paidOf(r), Math.round(accrued(r) - paidOf(r))]));
    const csv = rows.map(x => x.map(c => '"' + String(c).replace(/"/g, '""') + '"').join(",")).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "seat-rentals-" + today() + ".csv"; a.click();
  };
  const whatsapp = r => {
    const txt = `Hello ${r.name}, seat rental bill as of ${fmt(today())}:\nSeats given: ${r.qty} on ${fmt(r.from)}\nSeats still with you: ${outQty(r)}\nTotal: ${money(accrued(r))}\nPaid: ${money(paidOf(r))}\nBalance: ${money(accrued(r) - paidOf(r))}`;
    let p = (r.phone || "").replace(/\D/g, ""); if (p.length === 10) p = "91" + p;
    window.open("https://wa.me/" + p + "?text=" + encodeURIComponent(txt), "_blank");
  };

  return <main>
    <div className="top"><h1>Seat Rental Tracker</h1>
      <div><button onClick={exportCsv}>Export</button> <button onClick={() => { localStorage.removeItem("tok"); location.reload(); }}>Log out</button></div></div>
    <div className="stats">
      <div className="stat"><b>{out}</b><span>Seats out now</span></div>
      <div className="stat"><b>{Math.max(0, data.stock - out)}</b><span>Free in stock</span></div>
      <div className="stat"><b>{money(due)}</b><span>Balance due</span></div></div>
    <div className="card"><label style={{ marginTop: 0 }}>Total seats owned</label>
      <input type="number" min="0" inputMode="numeric" value={stock} onChange={e => setStock(e.target.value)}
        onBlur={() => run(() => api("/stock", "PUT", { stock: stock }))} /></div>
    {err && <div className="err">{err}</div>}

    <details className="card" open><summary>Give seats on rent</summary>
      <label>Customer name</label><input value={f.name} onChange={set("name")} />
      <div className="row"><div><label>Phone</label><input inputMode="tel" value={f.phone} onChange={set("phone")} /></div>
        <div><label>Seats given</label><input type="number" min="1" value={f.qty} onChange={set("qty")} /></div></div>
      <div className="row"><div><label>Date given</label><input type="date" value={f.from} onChange={set("from")} /></div>
        <div><label>Advance paid (₹)</label><input type="number" min="0" value={f.advance} onChange={set("advance")} /></div></div>
      <div className="row"><div><label>Rate per seat (₹)</label><input type="number" min="0" value={f.rate} onChange={set("rate")} /></div>
        <div><label>Charged</label><select value={f.unit} onChange={set("unit")}><option value="day">per day</option><option value="month">per month (30 days)</option></select></div></div>
      <label>Notes / delivery address</label><textarea rows="2" value={f.note} onChange={set("note")} />
      <button className="p" onClick={() => run(async () => { await api("/rentals", "POST", f); setF(blank()); setFilter("out"); })}>Add rental</button></details>

    <div className="tabs">{[["out", "Out now"], ["closed", "Returned"], ["all", "All"]].map(([k, l]) =>
      <button key={k} className={filter === k ? "on" : ""} onClick={() => { setFilter(k); setPanel(null); }}>{l}</button>)}</div>
    {!shown.length && <p className="muted">Nothing here yet.</p>}

    {shown.map(r => {
      const o = outQty(r), acc = accrued(r), bal = acc - paidOf(r), p = panel && panel.id === r._id ? panel : null;
      return <div className="card" key={r._id}>
        <div className="top"><div><b>{r.name}</b><div className="muted">{r.phone}</div></div><span className="tag">{o > 0 ? o + " out" : "all returned"}</span></div>
        <div style={{ marginTop: 6 }}>{r.qty} seats given on {fmt(r.from)} @ {money(r.rate)}/{r.unit}</div>
        {r.returns.length > 0 && <div className="muted">Returned: {r.returns.map(x => x.qty + " on " + fmt(x.date)).join(", ")}</div>}
        <div className="muted">Bill so far {money(acc)} · Paid {money(paidOf(r))} · {bal > 0.5 ? <span className="bal">Due {money(bal)}</span> : bal < -0.5 ? <span className="paid">Advance {money(-bal)}</span> : <span className="paid">Settled</span>}</div>
        {r.note && <div className="muted">{r.note}</div>}
        <div className="acts">
          {o > 0 && <button onClick={() => setPanel(p && p.t === "ret" ? null : { id: r._id, t: "ret", q: o, d: today() })}>Seats returned</button>}
          <button onClick={() => setPanel(p && p.t === "pay" ? null : { id: r._id, t: "pay", a: "" })}>Add payment</button>
          {r.returns.length > 0 && <button onClick={() => run(() => api(`/rentals/${r._id}/returns/last`, "DELETE"))}>Undo last return</button>}
          <button onClick={() => whatsapp(r)}>WhatsApp bill</button>
          <button onClick={() => setPanel(p && p.t === "del" ? null : { id: r._id, t: "del" })}>Delete</button></div>
        {p && p.t === "ret" && <div className="panel"><div className="row">
          <div><label>Seats returned</label><input type="number" min="1" max={o} value={p.q} onChange={e => setPanel({ ...p, q: e.target.value })} /></div>
          <div><label>Return date</label><input type="date" value={p.d} onChange={e => setPanel({ ...p, d: e.target.value })} /></div></div>
          <button className="p" onClick={() => run(() => api(`/rentals/${r._id}/returns`, "POST", { qty: p.q, date: p.d }))}>Save return</button></div>}
        {p && p.t === "pay" && <div className="panel"><label>Amount received (₹)</label>
          <input type="number" min="0" value={p.a} onChange={e => setPanel({ ...p, a: e.target.value })} />
          <button className="p" onClick={() => run(() => api(`/rentals/${r._id}/payments`, "POST", { amount: p.a, date: today() }))}>Save payment</button></div>}
        {p && p.t === "del" && <div className="panel">Delete this rental and its history?
          <button className="p" onClick={() => run(() => api(`/rentals/${r._id}`, "DELETE"))}>Yes, delete</button></div>}
      </div>;
    })}
  </main>;
}
