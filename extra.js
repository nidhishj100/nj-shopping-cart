"use strict";
/* Backend features layered on the original cart: accounts, UPI checkout, deposits, bookings. */
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
async function api(m, p, b) {
  const r = await fetch("/api" + p, { method: m, headers: { "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || "Request failed"); return j;
}
let ME = {}, CFG = { upi: "", shop: "NJ Shopping Cart" };
const dlg = $("dlg"), tg = s => `<span class="tag ${esc(s)}">${esc(s)}</span>`;
const guard = fn => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message); } };
function show(html) { dlg.innerHTML = html + '<p><button class="ghost" id="dx" type="button">Close</button></p>'; $("dx").onclick = () => dlg.close(); if (!dlg.open) dlg.showModal(); }
async function refresh() {
  ME = await api("GET", "/me").catch(() => ({}));
  $("acct-btn").textContent = ME.id ? ME.name.split(" ")[0] + " · " + money(ME.wallet) : "Login";
}
function payStep(amount, ref, title, onUtr) {
  const link = `upi://pay?pa=${encodeURIComponent(CFG.upi)}&pn=${encodeURIComponent(CFG.shop)}&am=${amount}&cu=INR&tn=${encodeURIComponent(ref)}`;
  show(`<h2>${esc(title)} ${money(amount)}</h2><div id="qr" class="qr"></div><p class="muted">Scan with GPay, PhonePe, Paytm or any UPI app, or tap:</p><a class="lnk" href="${esc(link)}">Open UPI app</a><p class="muted">Paying to <b>${esc(CFG.upi)}</b></p><form id="utrf"><label>After paying, enter the 12-digit UTR / transaction ID<input name="utr" inputmode="numeric" pattern="\\d{12}" maxlength="12" required></label><button class="primary">I have paid</button></form>`);
  new QRCode($("qr"), { text: link, width: 180, height: 180 });
  $("utrf").onsubmit = guard(async e => { e.preventDefault(); await onUtr(new FormData(e.target).get("utr")); });
}
function authView(t = "Account") {
  show(`<h2>${esc(t)}</h2><form id="lg"><h3>Login</h3><label>User ID<input name="id" required placeholder="USR-XXXXXXXX"></label><label>Password<input type="password" name="password" required></label><button class="primary">Login</button></form><hr><form id="rg"><h3>New here? Create account</h3><label>Name<input name="name" required maxlength="60"></label><label>Phone (10 digits)<input name="phone" pattern="\\d{10}" required></label><label>Password (min 8)<input type="password" name="password" minlength="8" required></label><button class="primary">Get my User ID</button></form>`);
  const f = (id, path, after) => { $(id).onsubmit = guard(async e => { e.preventDefault(); const r = await api("POST", path, Object.fromEntries(new FormData(e.target))); await refresh(); after(r); }); };
  f("lg", "/auth/login", () => account()); f("rg", "/auth/register", r => { account(); toast("Your User ID is " + r.id + ". Save it!"); });
}
async function account() {
  if (!ME.id) return authView();
  const [o, d] = await Promise.all([api("GET", "/orders"), api("GET", "/deposits")]);
  show(`<h2>${esc(ME.name)}</h2><p>User ID: <b>${esc(ME.id)}</b></p><p>Deposit balance: <b>${money(ME.wallet)}</b></p><form id="dp"><label>Add deposit (₹)<input name="amount" type="number" min="10" max="50000" required></label><button class="primary">Add via UPI</button></form><h3>My orders</h3>${o.map(x => `<p>${esc(x.id)} · ${money(x.total)} ${tg(x.status)}</p>`).join("") || '<p class="muted">None yet</p>'}<h3>My deposits</h3>${d.map(x => `<p>${esc(x.id)} · ${money(x.amount)} ${tg(x.status)}</p>`).join("") || '<p class="muted">None yet</p>'}<button class="ghost" id="lo" type="button">Logout</button>`);
  $("lo").onclick = guard(async () => { await api("POST", "/auth/logout"); await refresh(); dlg.close(); toast("Logged out"); });
  $("dp").onsubmit = guard(async e => { e.preventDefault(); const a = Number(new FormData(e.target).get("amount"));
    payStep(a, "Deposit " + ME.id, "Deposit", async utr => { await api("POST", "/deposits", { amount: a, utr }); dlg.close(); toast("Deposit sent. It is credited after the owner verifies it."); }); });
}
async function bookings() {
  if (!ME.id) return authView("Login to book");
  const l = await api("GET", "/bookings"), today = new Date().toISOString().slice(0, 10);
  show(`<h2>Book a service</h2><form id="bk"><label>Your name<input name="name" required maxlength="60" value="${esc(ME.name)}"></label><label>Service<select name="service"><option>Bulk printing</option><option>Binding / lamination</option><option>Custom stationery order</option><option>Store pickup slot</option></select></label><label>Date<input type="date" name="date" min="${today}" required></label><label>Time slot<select name="slot"><option>10:00-12:00</option><option>12:00-14:00</option><option>16:00-18:00</option></select></label><label>Notes<textarea name="notes" maxlength="300" rows="2"></textarea></label><label><input type="checkbox" name="private" style="display:inline;width:auto"> 🔒 Private booking (only you and the owner can see it)</label><button class="primary">Request booking</button></form><h3>My bookings</h3>${l.map(x => `<p>${x.private ? "🔒 " : ""}${esc(x.service)} · ${esc(x.date)} ${esc(x.slot)} ${tg(x.status)}</p>`).join("") || '<p class="muted">None yet</p>'}`);
  $("bk").onsubmit = guard(async e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); f.private = !!f.private; await api("POST", "/bookings", f); toast("Booking requested"); bookings(); });
}
const co = $("checkout"), co2 = co.cloneNode(true); co.replaceWith(co2);   // replace the demo-preview handler
co2.onclick = guard(async () => {
  if (!ME.id) return authView("Login to pay");
  document.body.classList.remove("cart-open"); const t = totals();
  show(`<h2>Pay ${money(t.total)}</h2><p class="muted">Deposit balance: ${money(ME.wallet)}</p><button class="primary" id="pu" type="button">Pay with UPI</button><button class="ghost" id="pw" type="button" ${ME.wallet < t.total ? "disabled" : ""}>Pay from deposit</button>`);
  $("pu").onclick = guard(async () => { const o = await api("POST", "/orders", { items: cart, coupon: couponOn, method: "upi" });
    payStep(o.total, o.id, "Pay", async utr => { await api("POST", "/orders/utr", { id: o.id, utr }); clearCart(); dlg.close(); toast("Order sent. The owner will verify your payment."); }); });
  $("pw").onclick = guard(async () => { await api("POST", "/orders", { items: cart, coupon: couponOn, method: "wallet" }); clearCart(); await refresh(); dlg.close(); toast("Paid from your deposit"); });
});
$("acct-btn").onclick = guard(account); $("book-btn").onclick = guard(bookings);
(async () => { try { CFG = await api("GET", "/config"); const p = await api("GET", "/products");
  if (p.length) { products.splice(0, products.length, ...p); renderChips(); renderCatalogue(); renderCart(); } } catch (e) { /* offline: keep local list */ } await refresh(); })();
