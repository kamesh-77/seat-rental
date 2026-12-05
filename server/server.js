require("dotenv").config();
const express = require("express"), cors = require("cors"), mongoose = require("mongoose"), jwt = require("jsonwebtoken");
const app = express();
app.use(cors({ origin: process.env.CLIENT_ORIGIN || "*" }));
app.use(express.json());

const Rental = mongoose.model("Rental", new mongoose.Schema({
  name: { type: String, required: true }, phone: String,
  qty: { type: Number, min: 1, required: true }, from: { type: String, required: true },
  rate: { type: Number, min: 0, default: 0 }, unit: { type: String, enum: ["day", "month"], default: "day" },
  note: String,
  returns: [{ qty: Number, date: String }],
  payments: [{ amount: Number, date: String }],
}, { timestamps: true }));
const Setting = mongoose.model("Setting", new mongoose.Schema({ stock: { type: Number, default: 0 } }));

const wrap = f => (req, res) => f(req, res).catch(e => res.status(400).json({ error: e.message }));
const outOf = r => r.qty - r.returns.reduce((n, x) => n + x.qty, 0);
const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d || "");

app.get("/api/health", (q, r) => r.json({ ok: 1 })); // ping this to keep the free server awake
app.post("/api/login", (req, res) => {
  if (req.body.password && req.body.password === process.env.OWNER_PASSWORD)
    return res.json({ token: jwt.sign({ owner: 1 }, process.env.JWT_SECRET, { expiresIn: "90d" }) });
  res.status(401).json({ error: "Wrong password" });
});
app.use("/api", (req, res, next) => {
  try { jwt.verify((req.headers.authorization || "").replace("Bearer ", ""), process.env.JWT_SECRET); next(); }
  catch { res.status(401).json({ error: "Login required" }); }
});

app.get("/api/data", wrap(async (req, res) => {
  const s = await Setting.findOne();
  res.json({ stock: s ? s.stock : 0, rentals: await Rental.find().sort({ from: 1 }) });
}));
app.put("/api/stock", wrap(async (req, res) => {
  await Setting.findOneAndUpdate({}, { stock: Math.max(0, Number(req.body.stock) || 0) }, { upsert: true, setDefaultsOnInsert: true });
  res.json({ ok: 1 });
}));
app.post("/api/rentals", wrap(async (req, res) => {
  const b = req.body, qty = Number(b.qty);
  if (!b.name || !(qty >= 1) || !isDate(b.from)) throw new Error("Name, seats and date are required");
  const s = await Setting.findOne(), all = await Rental.find();
  const out = all.reduce((n, r) => n + outOf(r), 0);
  if (s && s.stock && qty > s.stock - out) throw new Error("Only " + Math.max(0, s.stock - out) + " seats free in stock");
  const adv = Number(b.advance) || 0;
  const r = await Rental.create({
    name: b.name, phone: b.phone, qty, from: b.from, rate: Number(b.rate) || 0,
    unit: b.unit === "month" ? "month" : "day", note: b.note,
    payments: adv > 0 ? [{ amount: adv, date: b.from }] : [],
  });
  res.json(r);
}));
app.post("/api/rentals/:id/returns", wrap(async (req, res) => {
  const r = await Rental.findById(req.params.id), q = Number(req.body.qty), d = req.body.date;
  if (!r) throw new Error("Not found");
  if (!(q >= 1 && q <= outOf(r))) throw new Error("Seats must be between 1 and " + outOf(r));
  if (!isDate(d) || d < r.from) throw new Error("Return date is before the date given");
  r.returns.push({ qty: q, date: d }); await r.save(); res.json(r);
}));
app.delete("/api/rentals/:id/returns/last", wrap(async (req, res) => {
  const r = await Rental.findById(req.params.id); if (!r) throw new Error("Not found");
  r.returns.pop(); await r.save(); res.json(r);
}));
app.post("/api/rentals/:id/payments", wrap(async (req, res) => {
  const r = await Rental.findById(req.params.id), a = Number(req.body.amount);
  if (!r) throw new Error("Not found");
  if (!(a > 0)) throw new Error("Enter an amount");
  r.payments.push({ amount: a, date: isDate(req.body.date) ? req.body.date : r.from }); await r.save(); res.json(r);
}));
app.delete("/api/rentals/:id", wrap(async (req, res) => { await Rental.findByIdAndDelete(req.params.id); res.json({ ok: 1 }); }));

const path = require("path");
const dist = path.join(__dirname, "../client/dist");
app.use(express.static(dist));
app.get("*", (req, res) => res.sendFile(path.join(dist, "index.html")));

mongoose.connect(process.env.MONGODB_URI).then(() => {
  app.listen(process.env.PORT || 5000, () => console.log("API running"));
}).catch(e => { console.error(e.message); process.exit(1); });
