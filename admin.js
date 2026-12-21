
"use strict";

/* NJ SHOPPING CART - OWNER COMMAND CENTER */

const $ = id => document.getElementById(id);

let store = {
  users: [],
  orders: [],
  bookings: [],
  deposits: [],
  products: []
};

let searchTerm = "";

const money = value =>
  "₹" + Number(value || 0).toLocaleString("en-IN");

const esc = value =>
  String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[c]);

function dateText(value) {
  if (!value) return "Not available";
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? esc(value)
    : d.toLocaleString("en-IN");
}

async function api(method, route, body) {
  const response = await fetch(
    "/api/index?route=" + encodeURIComponent(route),
    {
      method,
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: body === undefined ? undefined : JSON.stringify(body)
    }
  );

  const raw = await response.text();
  let result;

  try {
    result = JSON.parse(raw);
  } catch {
    throw new Error("Invalid API response. Check your Vercel deployment.");
  }

  if (!response.ok) {
    throw new Error(result.error || "Server error: " + response.status);
  }

  return result;
}

function message(text, type = "error") {
  const box = $("pageError");
  if (!box) return;

  box.textContent = text;
  box.style.color = type === "success" ? "#8de0ae" : "#ff8585";
}

function showLogin() {
  $("loginCard").style.display = "block";
  $("dashboard").style.display = "none";
}

function showDashboard() {
  $("loginCard").style.display = "none";
  $("dashboard").style.display = "block";
}

/* ADDITIONAL DASHBOARD STYLING */

(function installStyles() {
  const style = document.createElement("style");

  style.textContent = `
    .admin-section { margin-top:25px; }
    .admin-section h2 { color:#f5c451; }
    .admin-section .sub { color:#929bad; }

    .admin-table-wrap {
      overflow-x:auto;
      margin-top:18px;
      border:1px solid #ffffff18;
      border-radius:13px;
    }

    .admin-table {
      width:100%;
      min-width:720px;
      border-collapse:collapse;
      font-size:12px;
      text-align:left;
    }

    .admin-table th {
      color:#f5c451;
      background:#1c2231;
      padding:15px;
      white-space:nowrap;
    }

    .admin-table td {
      padding:14px;
      border-top:1px solid #ffffff12;
      color:#dce1e9;
      vertical-align:top;
    }

    .admin-table tr:hover td { background:#ffffff08; }

    .admin-search {
      width:100%;
      padding:14px;
      background:#080b13;
      color:white;
      border:1px solid #ffffff25;
      border-radius:10px;
      margin:12px 0;
    }

    .customer-profile {
      padding:20px;
      border:1px solid #ffffff20;
      border-radius:15px;
      background:#0d111c;
      margin:14px 0;
    }

    .customer-profile h3 { margin:0 0 8px; }

    .customer-grid {
      display:grid;
      grid-template-columns:repeat(auto-fit,minmax(145px,1fr));
      gap:12px;
      margin-top:18px;
    }

    .customer-field {
      padding:13px;
      border-radius:10px;
      background:#171d2b;
      overflow-wrap:anywhere;
    }

    .customer-field small {
      display:block;
      color:#929bad;
      font-size:10px;
      margin-bottom:8px;
    }

    .customer-field strong {
      color:#f5c451;
      font-size:13px;
    }

    .admin-status {
      display:inline-block;
      padding:5px 9px;
      border-radius:20px;
      background:#f5c45118;
      color:#f5c451;
      font-size:10px;
      text-transform:uppercase;
    }

    .admin-details {
      margin-top:15px;
      border-top:1px solid #ffffff18;
      padding-top:12px;
    }

    .admin-details summary {
      cursor:pointer;
      color:#f5c451;
      font-size:12px;
      font-weight:bold;
    }

    .admin-empty { color:#929bad; padding:15px; }

    .admin-refresh {
      background:#f5c451;
      color:#15120a;
      padding:11px 17px;
      margin:8px 0;
    }
  `;

  document.head.appendChild(style);
})();

/* SUMMARY */

function renderSummary() {
  const paidRevenue = store.orders.reduce((sum, order) => {
    return order.status === "paid"
      ? sum + Number(order.total || 0)
      : sum;
  }, 0);

  $("revenue").textContent = money(paidRevenue);
  $("orders").textContent = store.orders.length;
  $("bookings").textContent = store.bookings.length;
  $("customers").textContent = store.users.length;
  $("products").textContent = store.products.length;
  $("deposits").textContent = store.deposits.length;
  $("upi").textContent = esc(window.storeUPI || "Not configured");
}

/* TABLE BUILDER */

function table(headers, rows) {
  if (!rows.length) {
    return '<p class="admin-empty">No records available.</p>';
  }

  return `
    <div class="admin-table-wrap">
      <table class="admin-table">
        <thead><tr>
          ${headers.map(h => `<th>${esc(h)}</th>`).join("")}
        </tr></thead>
        <tbody>
          ${rows.map(row => `
            <tr>${row.map(cell => `<td>${cell}</td>`).join("")}</tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

/* CUSTOMER MANAGEMENT */

function renderCustomers() {
  const root = $("customerContent");
  if (!root) return;

  const filtered = store.users.filter(user => {
    const search = searchTerm.toLowerCase();

    return [
      user.id,
      user.name,
      user.phone
    ].some(value => String(value || "").toLowerCase().includes(search));
  });

  if (!filtered.length) {
    root.innerHTML = '<p class="admin-empty">No customers found.</p>';
    return;
  }

  root.innerHTML = filtered.map(user => {
    const orders = store.orders.filter(
      order => order.user_id === user.id
    );

    const paid = orders.filter(order => order.status === "paid");

    const spent = paid.reduce(
      (sum, order) => sum + Number(order.total || 0),
      0
    );

    const bookings = store.bookings.filter(
      item => item.user_id === user.id
    );

    const deposits = store.deposits.filter(
      item => item.user_id === user.id
    );

    const orderRows = orders.map(order => [
      esc(order.id),
      money(order.total),
      esc(order.method || "—"),
      esc(order.utr || "—"),
      `<span class="admin-status">${esc(order.status)}</span>`,
      dateText(order.created)
    ]);

    const bookingRows = bookings.map(item => [
      esc(item.id),
      esc(item.name || user.name),
      esc(item.service),
      esc(item.date),
      esc(item.slot),
      esc(item.notes || "—"),
      `<span class="admin-status">${esc(item.status)}</span>`
    ]);

    const depositRows = deposits.map(item => [
      esc(item.id),
      money(item.amount),
      esc(item.utr || "—"),
      `<span class="admin-status">${esc(item.status)}</span>`,
      dateText(item.created)
    ]);

    return `
      <article class="customer-profile">
        <h3>${esc(user.name || "Unnamed customer")}</h3>
        <span class="admin-status">${esc(user.id)}</span>

        <div class="customer-grid">
          <div class="customer-field">
            <small>PHONE NUMBER</small>
            <strong>${esc(user.phone || "Not available")}</strong>
          </div>

          <div class="customer-field">
            <small>WALLET BALANCE</small>
            <strong>${money(user.wallet)}</strong>
          </div>

          <div class="customer-field">
            <small>TOTAL ORDERS</small>
            <strong>${orders.length}</strong>
          </div>

          <div class="customer-field">
            <small>PAID PURCHASES</small>
            <strong>${money(spent)}</strong>
          </div>

          <div class="customer-field">
            <small>BOOKINGS</small>
            <strong>${bookings.length}</strong>
          </div>

          <div class="customer-field">
            <small>DEPOSIT REQUESTS</small>
            <strong>${deposits.length}</strong>
          </div>

          <div class="customer-field">
            <small>REGISTERED DATE</small>
            <strong>${dateText(user.created)}</strong>
          </div>
        </div>

        <details class="admin-details">
          <summary>ORDER HISTORY (${orders.length})</summary>
          ${table(
            ["Order ID", "Total", "Payment", "UTR", "Status", "Date"],
            orderRows
          )}
        </details>

        <details class="admin-details">
          <summary>BOOKING HISTORY (${bookings.length})</summary>
          ${table(
            ["Booking ID", "Name", "Service", "Date", "Slot", "Notes", "Status"],
            bookingRows
          )}
        </details>

        <details class="admin-details">
          <summary>DEPOSIT HISTORY (${deposits.length})</summary>
          ${table(
            ["Deposit ID", "Amount", "UTR", "Status", "Date"],
            depositRows
          )}
        </details>
      </article>
    `;
  }).join("");
}

/* ALL ORDERS */

function renderOrders() {
  const rows = store.orders.map(order => {
    const customer = store.users.find(
      user => user.id === order.user_id
    );

    return [
      esc(order.id),
      esc(customer?.name || order.user_id),
      esc(customer?.phone || "—"),
      money(order.total),
      esc(order.method || "—"),
      esc(order.utr || "—"),
      `<span class="admin-status">${esc(order.status)}</span>`,
      dateText(order.created)
    ];
  });

  $("allOrders").innerHTML = table(
    ["Order ID", "Customer", "Phone", "Amount", "Payment", "UTR", "Status", "Date"],
    rows
  );
}

/* ALL BOOKINGS */

function renderBookings() {
  const rows = store.bookings.map(item => {
    const customer = store.users.find(
      user => user.id === item.user_id
    );

    return [
      esc(item.id),
      esc(customer?.name || item.name || "—"),
      esc(customer?.phone || "—"),
      esc(item.service),
      esc(item.date),
      esc(item.slot),
      esc(item.notes || "—"),
      `<span class="admin-status">${esc(item.status)}</span>`
    ];
  });

  $("allBookings").innerHTML = table(
    ["Booking ID", "Customer", "Phone", "Service", "Date", "Slot", "Notes", "Status"],
    rows
  );
}

/* ALL DEPOSITS */

function renderDeposits() {
  const rows = store.deposits.map(item => {
    const customer = store.users.find(
      user => user.id === item.user_id
    );

    return [
      esc(item.id),
      esc(customer?.name || item.user_id),
      esc(customer?.phone || "—"),
      money(item.amount),
      esc(item.utr || "—"),
      `<span class="admin-status">${esc(item.status)}</span>`,
      dateText(item.created)
    ];
  });

  $("allDeposits").innerHTML = table(
    ["Deposit ID", "Customer", "Phone", "Amount", "UTR", "Status", "Date"],
    rows
  );
}

/* PRODUCTS */

function renderProducts() {
  const rows = store.products.map(product => [
    esc(product.id),
    esc(product.name),
    money(product.price),
    esc(product.category),
    esc(product.color)
  ]);

  $("allProducts").innerHTML = table(
    ["Product ID", "Product", "Price", "Category", "Color"],
    rows
  );
}

/* CREATE DASHBOARD SECTIONS */

function createSections() {
  let root = $("managementSections");

  if (!root) {
    root = document.createElement("div");
    root.id = "managementSections";
    $("dashboard").appendChild(root);
  }

  root.innerHTML = `
    <section class="panel admin-section">
      <h2>Customer Management</h2>
      <p class="sub">Complete customer profiles and individual activity.</p>
      <input id="customerSearch" class="admin-search"
        placeholder="Search name, phone number or customer ID...">
      <div id="customerContent"></div>
    </section>

    <section class="panel admin-section">
      <h2>All Orders</h2>
      <div id="allOrders"></div>
    </section>

    <section class="panel admin-section">
      <h2>All Bookings</h2>
      <div id="allBookings"></div>
    </section>

    <section class="panel admin-section">
      <h2>All Deposits</h2>
      <div id="allDeposits"></div>
    </section>

    <section class="panel admin-section">
      <h2>Product Inventory</h2>
      <div id="allProducts"></div>
    </section>

    <section class="panel admin-section">
      <button class="admin-refresh" id="refreshData">REFRESH STORE DATA ↻</button>
    </section>
  `;

  $("customerSearch").addEventListener("input", event => {
    searchTerm = event.target.value;
    renderCustomers();
  });

  $("refreshData").addEventListener("click", loadOwnerDashboard);
}

/* LOAD OWNER DATA */

async function loadOwnerDashboard() {
  showDashboard();
  message("Loading store records...");

  try {
    const data = await api("GET", "admin/all");

    store.users = Array.isArray(data.users) ? data.users : [];
    store.orders = Array.isArray(data.orders) ? data.orders : [];
    store.bookings = Array.isArray(data.bookings) ? data.bookings : [];
    store.deposits = Array.isArray(data.deposits) ? data.deposits : [];
    store.products = Array.isArray(data.products) ? data.products : [];

    window.storeUPI = data.upi;

    renderSummary();
    createSections();

    renderCustomers();
    renderOrders();
    renderBookings();
    renderDeposits();
    renderProducts();

    message("All available store records loaded successfully.", "success");

  } catch (error) {
    // IMPORTANT: Do not return to the login form here.
    // Preserve the owner screen and show the actual API error.
    showDashboard();
    message(
      "Owner login/session is active, but store data could not load: " +
      error.message
    );
  }
}

/* LOGIN */

$("ownerLoginForm").addEventListener("submit", async event => {
  event.preventDefault();

  const button = $("loginButton");
  button.disabled = true;
  button.textContent = "VERIFYING...";

  $("loginError").textContent = "";

  try {
    await api("POST", "admin/login", {
      username: $("username").value.trim(),
      password: $("password").value
    });

    $("password").value = "";

    // Do not clear the form and ask again if dashboard data fails.
    await loadOwnerDashboard();

  } catch (error) {
    $("loginError").textContent = error.message;
  } finally {
    button.disabled = false;
    button.textContent = "SECURE LOGIN →";
  }
});

/* LOGOUT */

$("logoutButton").addEventListener("click", async () => {
  const button = $("logoutButton");
  button.disabled = true;

  try {
    await api("POST", "auth/logout", {});
    showLogin();
    $("loginError").textContent = "Successfully logged out.";
    message("");
  } catch (error) {
    message("Logout error: " + error.message);
  } finally {
    button.disabled = false;
  }
});

/* INITIAL SESSION CHECK */

(async function start() {
  try {
    const result = await api("GET", "me");

    if (result.admin === true) {
      await loadOwnerDashboard();
    } else {
      showLogin();
    }
  } catch (error) {
    console.error("Session check:", error);
    showLogin();
  }
})();
