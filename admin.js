"use strict";
const $ = id => document.getElementById(id), esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])), R = n => "₹" + Number(n).toLocaleString("en-IN");
async function api(m, p, b) { const r = await fetch("/api" + p, { method: m, headers: { "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || "Request failed"); return j; }
const toast = t => { const x = $("toast"); x.textContent = t; x.classList.add("show"); setTimeout(() => x.classList.remove("show"), 2500); };
const guard = fn => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message); } };
let tab = "overview", D;
const tbl = (h, rows) => `<table><tr>${h.map(x => `<th>${x}</th>`).join("")}</tr>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join("")}</tr>`).join("") || '<tr><td>Nothing yet</td></tr>'}</table>`;
const tag = s => `<span class="tag ${esc(s)}">${esc(s)}</span>`;
const btn = (type, x) => x.status === "pending" ? `<button class="sm" data-c="${type}|${esc(x.id)}|1">Confirm</button> <button class="sm x" data-c="${type}|${esc(x.id)}|0">Reject</button>` : "";
async function draw() {
  const me = await api("GET", "/me"), root = $("root");
  if (!me.admin) { root.innerHTML = `<h2>Owner login</h2><form id="lf"><p><input name="username" placeholder="Username" autocomplete="username" required></p><p><input name="password" type="password" placeholder="Password" autocomplete="current-password" required></p><button class="primary box" style="background:var(--sun);border:2px solid var(--ink);padding:10px 16px;border-radius:12px;font-weight:700">Enter</button></form>`;
    $("lf").onsubmit = guard(async e => { e.preventDefault(); await api("POST", "/admin/login", Object.fromEntries(new FormData(e.target))); draw(); }); return; }
  D = await api("GET", "/admin/all"); const paid = D.orders.filter(o => o.status === "paid").reduce((s, o) => s + o.total, 0);
  const T = {
    overview: `<div class="stats"><div>Revenue (verified)<b>${R(paid)}</b></div><div>Orders<b>${D.orders.length}</b></div><div>Bookings<b>${D.bookings.length}</b></div><div>Customers<b>${D.users.length}</b></div></div><p>Waiting for you: ${D.orders.filter(o => o.status === "pending" && o.utr).length} orders, ${D.deposits.filter(o => o.status === "pending").length} deposits, ${D.bookings.filter(o => o.status === "pending").length} bookings.</p>`,
    orders: tbl(["ID", "User", "Total", "UTR", "Status", ""], D.orders.map(o => [esc(o.id), esc(o.user_id), R(o.total), esc(o.utr || o.method), tag(o.status), btn("orders", o)])),
    bookings: tbl(["ID", "User", "Service", "When", "Notes", "Type", "Status", ""], D.bookings.map(o => [esc(o.id), esc(o.user_id), esc(o.service), esc(o.date + " " + o.slot), esc(o.notes), o.private ? "🔒 private" : "normal", tag(o.status), btn("bookings", o)])),
    deposits: tbl(["ID", "User", "Amount", "UTR", "Status", ""], D.deposits.map(o => [esc(o.id), esc(o.user_id), R(o.amount), esc(o.utr), tag(o.status), btn("deposits", o)])),
    customers: tbl(["User ID", "Name", "Phone", "Wallet"], D.users.map(u => [esc(u.id), esc(u.name), esc(u.phone), R(u.wallet)])),
    products: `<form id="np"><input name="name" placeholder="Name" required><input name="price" type="number" min="1" placeholder="Price" required><input name="category" placeholder="Category" required><input name="art" placeholder="Short label" maxlength="8"><input name="color" type="color" value="#ffb703"><button class="sm">Add product</button></form>` + tbl(["Name", "Category", "Price"], D.products.map(p => [esc(p.name), esc(p.category), R(p.price)])),
    payments: `<p>Receiving UPI ID: <b>${esc(D.upi)}</b> <span class="tag">set in Vercel env UPI_ID</span></p><p>Open your UPI app, match the UTR and amount, then press Confirm in Orders or Deposits.</p>`
  };
  root.innerHTML = `<div class="tabs">${Object.keys(T).map(t => `<button class="${t == tab ? "on" : ""}" data-t="${t}">${t}</button>`).join("")}<button id="lo">Logout</button></div>${T[tab]}`;
  const np = $("np"); if (np) np.onsubmit = guard(async e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); f.price = +f.price; await api("POST", "/admin/product", f); draw(); });
  $("lo").onclick = guard(async () => { await api("POST", "/auth/logout"); draw(); });
}
document.addEventListener("click", guard(async e => { const t = e.target.dataset; if (t.t) { tab = t.t; draw(); } if (t.c) { const [type, id, ok] = t.c.split("|"); await api("POST", "/admin/confirm", { type, id, ok: ok == "1" }); toast("Updated"); draw(); } }));
draw();
