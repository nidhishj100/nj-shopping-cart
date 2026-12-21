```javascript
"use strict";

const $ = id => document.getElementById(id);

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;"
}[c]));

const R = n => "₹" + Number(n).toLocaleString("en-IN");

// FIXED API ROUTING
async function api(method, path, body) {
  const route = path.replace(/^\/+/, "");
  const url = "/api/index?route=" + encodeURIComponent(route);

  const response = await fetch(url, {
    method,
    headers: {
      "Content-Type": "application/json"
    },
    body: body ? JSON.stringify(body) : undefined
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }

  return data;
}

const toast = message => {
  const element = $("toast");
  if (!element) return;

  element.textContent = message;
  element.classList.add("show");

  setTimeout(() => element.classList.remove("show"), 2500);
};

const guard = fn => async (...args) => {
  try {
    await fn(...args);
  } catch (error) {
    toast(error.message || "Something went wrong");
    console.error(error);
  }
};

let tab = "overview";
let D;

const tbl = (headers, rows) =>
  `<table>
    <tr>${headers.map(x => `<th>${x}</th>`).join("")}</tr>
    ${
      rows.map(row =>
        `<tr>${row.map(cell => `<td>${cell}</td>`).join("")}</tr>`
      ).join("") || '<tr><td colspan="8">Nothing yet</td></tr>'
    }
  </table>`;

const tag = status =>
  `<span class="tag ${esc(status)}">${esc(status)}</span>`;

const btn = (type, item) =>
  item.status === "pending"
    ? `<button class="sm" data-c="${type}|${esc(item.id)}|1">Confirm</button>
       <button class="sm x" data-c="${type}|${esc(item.id)}|0">Reject</button>`
    : "";

// MAIN DASHBOARD
async function draw() {
  const root = $("root");

  try {
    const me = await api("GET", "/me");

    // OWNER LOGIN
    if (!me.admin) {
      root.innerHTML = `
        <h2>Owner login</h2>

        <form id="lf">
          <p>
            <input
              name="username"
              placeholder="Username"
              autocomplete="username"
              required
            >
          </p>

          <p>
            <input
              name="password"
              type="password"
              placeholder="Password"
              autocomplete="current-password"
              required
            >
          </p>

          <button
            class="primary box"
            style="
              background:var(--sun);
              border:2px solid var(--ink);
              padding:10px 16px;
              border-radius:12px;
              font-weight:700;
            "
          >
            Enter
          </button>
        </form>
      `;

      $("lf").onsubmit = guard(async event => {
        event.preventDefault();

        const credentials = Object.fromEntries(
          new FormData(event.target)
        );

        await api("POST", "/admin/login", credentials);

        toast("Login successful");
        await draw();
      });

      return;
    }

    // LOAD ADMIN DATA
    D = await api("GET", "/admin/all");

    const paid = D.orders
      .filter(order => order.status === "paid")
      .reduce((sum, order) => sum + Number(order.total), 0);

    const T = {

      // OVERVIEW
      overview: `
        <div class="stats">
          <div>
            Revenue (verified)
            <b>${R(paid)}</b>
          </div>

          <div>
            Orders
            <b>${D.orders.length}</b>
          </div>

          <div>
            Bookings
            <b>${D.bookings.length}</b>
          </div>

          <div>
            Customers
            <b>${D.users.length}</b>
          </div>
        </div>

        <p>
          Waiting for you:
          ${D.orders.filter(o => o.status === "pending" && o.utr).length}
          orders,
          ${D.deposits.filter(o => o.status === "pending").length}
          deposits,
          ${D.bookings.filter(o => o.status === "pending").length}
          bookings.
        </p>
      `,

      // ORDERS
      orders: tbl(
        ["ID", "User", "Total", "UTR", "Status", ""],
        D.orders.map(o => [
          esc(o.id),
          esc(o.user_id),
          R(o.total),
          esc(o.utr || o.method),
          tag(o.status),
          btn("orders", o)
        ])
      ),

      // BOOKINGS
      bookings: tbl(
        ["ID", "User", "Service", "When", "Notes", "Type", "Status", ""],
        D.bookings.map(o => [
          esc(o.id),
          esc(o.user_id),
          esc(o.service),
          esc(o.date + " " + o.slot),
          esc(o.notes),
          o.private ? "🔒 private" : "normal",
          tag(o.status),
          btn("bookings", o)
        ])
      ),

      // DEPOSITS
      deposits: tbl(
        ["ID", "User", "Amount", "UTR", "Status", ""],
        D.deposits.map(o => [
          esc(o.id),
          esc(o.user_id),
          R(o.amount),
          esc(o.utr),
          tag(o.status),
          btn("deposits", o)
        ])
      ),

      // CUSTOMERS
      customers: tbl(
        ["User ID", "Name", "Phone", "Wallet"],
        D.users.map(u => [
          esc(u.id),
          esc(u.name),
          esc(u.phone),
          R(u.wallet)
        ])
      ),

      // PRODUCTS
      products: `
        <form id="np">
          <input name="name" placeholder="Name" required>

          <input
            name="price"
            type="number"
            min="1"
            placeholder="Price"
            required
          >

          <input
            name="category"
            placeholder="Category"
            required
          >

          <input
            name="art"
            placeholder="Short label"
            maxlength="8"
          >

          <input
            name="color"
            type="color"
            value="#ffb703"
          >

          <button class="sm">Add product</button>
        </form>

        ${tbl(
          ["Name", "Category", "Price"],
          D.products.map(p => [
            esc(p.name),
            esc(p.category),
            R(p.price)
          ])
        )}
      `,

      // PAYMENTS
      payments: `
        <p>
          Receiving UPI ID:
          <b>${esc(D.upi)}</b>
          <span class="tag">set in Vercel env UPI_ID</span>
        </p>

        <p>
          Open your UPI app, match the UTR and amount,
          then press Confirm in Orders or Deposits.
        </p>
      `
    };

    // DASHBOARD TABS
    root.innerHTML = `
      <div class="tabs">
        ${Object.keys(T).map(t => `
          <button
            class="${t === tab ? "on" : ""}"
            data-t="${t}"
          >
            ${t}
          </button>
        `).join("")}

        <button id="lo">Logout</button>
      </div>

      ${T[tab]}
    `;

    // ADD PRODUCT
    const productForm = $("np");

    if (productForm) {
      productForm.onsubmit = guard(async event => {
        event.preventDefault();

        const product = Object.fromEntries(
          new FormData(event.target)
        );

        product.price = Number(product.price);

        await api("POST", "/admin/product", product);

        toast("Product added");
        await draw();
      });
    }

    // LOGOUT
    $("lo").onclick = guard(async () => {
      await api("POST", "/auth/logout");

      tab = "overview";
      toast("Logged out");

      await draw();
    });

  } catch (error) {
    console.error("Dashboard error:", error);

    root.innerHTML = `
      <div style="
        padding:20px;
        margin:20px 0;
        border:1px solid #dc2626;
        border-radius:12px;
      ">
        <h2>Dashboard could not load</h2>

        <p>${esc(error.message || "Unknown error")}</p>

        <button
          class="primary"
          onclick="location.reload()"
        >
          Try again
        </button>
      </div>
    `;
  }
}

// TAB SWITCHING AND CONFIRM / REJECT
document.addEventListener(
  "click",
  guard(async event => {
    const target = event.target.dataset;

    if (target.t) {
      tab = target.t;
      await draw();
    }

    if (target.c) {
      const [type, id, ok] = target.c.split("|");

      await api("POST", "/admin/confirm", {
        type,
        id,
        ok: ok === "1"
      });

      toast("Updated");
      await draw();
    }
  })
);

// START DASHBOARD
draw();
```
