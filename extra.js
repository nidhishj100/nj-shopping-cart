"use strict";

/* NJ SHOPPING CART - CUSTOMER ACCOUNT + ORDER TRACKING */

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;"
}[c]));

async function api(method, path, body) {
  const response = await fetch("/api" + path, {
    method,
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || "Request failed");
  }

  return data;
}

let ME = {};
let CFG = { upi: "", shop: "NJ Shopping Cart" };

const dlg = $("dlg");

const tg = status =>
  `<span class="tag ${esc(status)}">${esc(status)}</span>`;

const guard = fn => async (...args) => {
  try {
    await fn(...args);
  } catch (error) {
    toast(error.message);
  }
};

function show(html) {
  dlg.innerHTML =
    html +
    '<p><button class="ghost" id="dx" type="button">Close</button></p>';

  $("dx").onclick = () => dlg.close();

  if (!dlg.open) dlg.showModal();
}

function formatDate(value) {
  if (!value) return "Not available";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return String(value);

  return date.toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

function trackingEvents(order) {
  let events = order.tracking_events || [];

  if (typeof events === "string") {
    try {
      events = JSON.parse(events);
    } catch {
      events = [];
    }
  }

  if (!Array.isArray(events)) return [];

  return events;
}

function trackingCard(order) {
  const events = trackingEvents(order);

  const history = events.length
    ? events.map(event => `
        <div style="
          border-left:3px solid #2ec4b6;
          padding:4px 0 12px 14px;
          margin-left:5px;
        ">
          <strong>${esc(event.status)}</strong>
          <div class="muted" style="font-size:12px">
            ${esc(event.note || "")}
          </div>
          <div class="muted" style="font-size:11px">
            ${esc(formatDate(event.created))}
          </div>
        </div>
      `).join("")
    : '<p class="muted">Tracking updates will appear here.</p>';

  const trackingLink = order.tracking_url
    ? `<p><a class="lnk" href="${esc(order.tracking_url)}"
         target="_blank" rel="noopener noreferrer">
         Open courier tracking ↗
       </a></p>`
    : "";

  return `
    <article style="
      border:1px solid var(--line, #ddd);
      border-radius:14px;
      padding:16px;
      margin:14px 0;
    ">
      <div style="
        display:flex;
        justify-content:space-between;
        flex-wrap:wrap;
        gap:8px;
      ">
        <strong>${esc(order.id)}</strong>
        ${tg(order.status)}
      </div>

      <p style="margin:10px 0 4px">
        Order amount: <strong>${money(order.total)}</strong>
      </p>

      <p style="margin:4px 0">
        Delivery status:
        <strong>${esc(order.delivery_status || "Order placed")}</strong>
      </p>

      ${
        order.courier
          ? `<p style="margin:4px 0">Courier: ${esc(order.courier)}</p>`
          : ""
      }

      ${
        order.tracking_number
          ? `<p style="margin:4px 0">
              Tracking number: <strong>${esc(order.tracking_number)}</strong>
            </p>`
          : ""
      }

      ${
        order.estimated_delivery
          ? `<p style="margin:4px 0">
              Estimated delivery:
              <strong>${esc(String(order.estimated_delivery).slice(0, 10))}</strong>
            </p>`
          : ""
      }

      ${trackingLink}

      <details style="margin-top:14px">
        <summary style="cursor:pointer;font-weight:700">
          View tracking history
        </summary>
        <div style="margin-top:14px">
          ${history}
        </div>
      </details>
    </article>
  `;
}

// REFRESH CUSTOMER SESSION

async function refresh() {
  ME = await api("GET", "/me").catch(() => ({}));

  $("acct-btn").textContent = ME.id
    ? ME.name.split(" ")[0] + " · " + money(ME.wallet)
    : "Login";
}

// UPI PAYMENT SCREEN

function payStep(amount, reference, title, onUtr) {
  const link =
    `upi://pay?pa=${encodeURIComponent(CFG.upi)}` +
    `&pn=${encodeURIComponent(CFG.shop)}` +
    `&am=${amount}&cu=INR` +
    `&tn=${encodeURIComponent(reference)}`;

  show(`
    <h2>${esc(title)} ${money(amount)}</h2>
    <div id="qr" class="qr"></div>

    <p class="muted">
      Scan with GPay, PhonePe, Paytm or another UPI app.
    </p>

    <a class="lnk" href="${esc(link)}">Open UPI app</a>

    <p class="muted">
      Paying to <strong>${esc(CFG.upi)}</strong>
    </p>

    <form id="utrf">
      <label>
        After paying, enter the 12-digit UTR / transaction ID
        <input
          name="utr"
          inputmode="numeric"
          pattern="\\d{12}"
          maxlength="12"
          required
        >
      </label>

      <button class="primary">I have paid</button>
    </form>
  `);

  new QRCode($("qr"), {
    text: link,
    width: 180,
    height: 180
  });

  $("utrf").onsubmit = guard(async event => {
    event.preventDefault();

    await onUtr(
      new FormData(event.target).get("utr")
    );
  });
}

// LOGIN + REGISTRATION

function authView(title = "Account") {
  show(`
    <h2>${esc(title)}</h2>

    <form id="lg">
      <h3>Customer Login</h3>

      <p class="muted">
        Your User ID is your registered name.
        Enter your name and phone number to log in.
      </p>

      <label>
        Your Name
        <input
          name="name"
          maxlength="60"
          autocomplete="name"
          required
          placeholder="Enter your registered name"
        >
      </label>

      <label>
        Registered Phone Number
        <input
          name="phone"
          type="tel"
          inputmode="numeric"
          pattern="\\d{10}"
          maxlength="10"
          autocomplete="tel"
          required
          placeholder="10-digit phone number"
        >
      </label>

      <label>
        Password
        <input
          name="password"
          type="password"
          autocomplete="current-password"
          required
        >
      </label>

      <button class="primary">Login</button>
    </form>

    <hr>

    <form id="rg">
      <h3>New Customer? Create Account</h3>

      <label>
        Full Name
        <input
          name="name"
          maxlength="60"
          autocomplete="name"
          required
          placeholder="Your full name"
        >
      </label>

      <label>
        Phone (10 digits)
        <input
          name="phone"
          type="tel"
          inputmode="numeric"
          pattern="\\d{10}"
          maxlength="10"
          autocomplete="tel"
          required
        >
      </label>

      <label>
        Password (minimum 8 characters)
        <input
          name="password"
          type="password"
          minlength="8"
          autocomplete="new-password"
          required
        >
      </label>

      <button class="primary">Create My Account</button>
    </form>
  `);

  const bindForm = (formId, path, after) => {
    $(formId).onsubmit = guard(async event => {
      event.preventDefault();

      const values = Object.fromEntries(
        new FormData(event.target)
      );

      await api("POST", path, values);
      await refresh();
      await after();
    });
  };

  bindForm("lg", "/auth/login", async () => {
    dlg.close();
    await account();
    toast("Welcome back!");
  });

  bindForm("rg", "/auth/register", async () => {
    dlg.close();
    await account();
    toast("Your account has been created!");
  });
}

// CUSTOMER ACCOUNT

async function account() {
  if (!ME.id) return authView();

  const [orders, deposits] = await Promise.all([
    api("GET", "/orders"),
    api("GET", "/deposits")
  ]);

  show(`
    <h2>${esc(ME.name)}</h2>

    <div class="stat">
      <span>Your User ID</span>
      <strong>${esc(ME.name)}</strong>
    </div>

    <p>
      Deposit balance:
      <strong>${money(ME.wallet)}</strong>
    </p>

    <form id="dp">
      <label>
        Add deposit (₹)
        <input
          name="amount"
          type="number"
          min="10"
          max="50000"
          required
        >
      </label>

      <button class="primary">Add Deposit via UPI</button>
    </form>

    <h3>My Orders & Delivery Tracking</h3>

    ${
      orders.map(trackingCard).join("") ||
      '<p class="muted">You have not placed any orders yet.</p>'
    }

    <h3>My Deposits</h3>

    ${
      deposits.map(item => `
        <p>
          ${esc(item.id)}
          · ${money(item.amount)}
          ${tg(item.status)}
        </p>
      `).join("") ||
      '<p class="muted">No deposits yet.</p>'
    }

    <button class="ghost" id="lo" type="button">
      Logout
    </button>
  `);

  $("lo").onclick = guard(async () => {
    await api("POST", "/auth/logout");
    await refresh();
    dlg.close();
    toast("Logged out");
  });

  $("dp").onsubmit = guard(async event => {
    event.preventDefault();

    const amount = Number(
      new FormData(event.target).get("amount")
    );

    payStep(
      amount,
      "Deposit " + ME.name,
      "Deposit",
      async utr => {
        await api("POST", "/deposits", {
          amount,
          utr
        });

        dlg.close();

        toast(
          "Deposit submitted. It will be credited after owner verification."
        );
      }
    );
  });
}

// SERVICE BOOKINGS

async function bookings() {
  if (!ME.id) return authView("Login to book");

  const list = await api("GET", "/bookings");
  const today = new Date().toISOString().slice(0, 10);

  show(`
    <h2>Book a Service</h2>

    <form id="bk">
      <label>
        Your Name
        <input
          name="name"
          required
          maxlength="60"
          value="${esc(ME.name)}"
        >
      </label>

      <label>
        Service
        <select name="service">
          <option>Bulk printing</option>
          <option>Binding / lamination</option>
          <option>Custom stationery order</option>
          <option>Store pickup slot</option>
        </select>
      </label>

      <label>
        Date
        <input
          type="date"
          name="date"
          min="${today}"
          required
        >
      </label>

      <label>
        Time Slot
        <select name="slot">
          <option>10:00-12:00</option>
          <option>12:00-14:00</option>
          <option>16:00-18:00</option>
        </select>
      </label>

      <label>
        Notes
        <textarea name="notes" maxlength="300" rows="2"></textarea>
      </label>

      <label>
        <input
          type="checkbox"
          name="private"
          style="display:inline;width:auto"
        >
        🔒 Private booking
      </label>

      <button class="primary">Request Booking</button>
    </form>

    <h3>My Bookings</h3>

    ${
      list.map(item => `
        <p>
          ${item.private ? "🔒 " : ""}
          ${esc(item.service)}
          · ${esc(item.date)}
          ${esc(item.slot)}
          ${tg(item.status)}
        </p>
      `).join("") ||
      '<p class="muted">No bookings yet.</p>'
    }
  `);

  $("bk").onsubmit = guard(async event => {
    event.preventDefault();

    const values = Object.fromEntries(
      new FormData(event.target)
    );

    values.private = !!values.private;

    await api("POST", "/bookings", values);

    toast("Booking requested");
    await bookings();
  });
}

// CHECKOUT

const checkout = $("checkout");
const checkoutClone = checkout.cloneNode(true);

checkout.replaceWith(checkoutClone);

checkoutClone.onclick = guard(async () => {
  if (!ME.id) return authView("Login to Pay");

  document.body.classList.remove("cart-open");

  const totalData = totals();

  show(`
    <h2>Pay ${money(totalData.total)}</h2>

    <p class="muted">
      Deposit balance: ${money(ME.wallet)}
    </p>

    <button class="primary" id="pu" type="button">
      Pay with UPI
    </button>

    <button
      class="ghost"
      id="pw"
      type="button"
      ${ME.wallet < totalData.total ? "disabled" : ""}
    >
      Pay from Deposit
    </button>
  `);

  $("pu").onclick = guard(async () => {
    const order = await api("POST", "/orders", {
      items: cart,
      coupon: couponOn,
      method: "upi"
    });

    payStep(
      order.total,
      order.id,
      "Pay",
      async utr => {
        await api("POST", "/orders/utr", {
          id: order.id,
          utr
        });

        clearCart();
        dlg.close();

        toast(
          "Order submitted. The owner will verify your payment."
        );
      }
    );
  });

  $("pw").onclick = guard(async () => {
    await api("POST", "/orders", {
      items: cart,
      coupon: couponOn,
      method: "wallet"
    });

    clearCart();
    await refresh();
    dlg.close();

    toast("Paid from your deposit balance");
  });
});

// HEADER BUTTONS

$("acct-btn").onclick = guard(account);
$("book-btn").onclick = guard(bookings);

// INITIAL LOAD

(async () => {
  try {
    CFG = await api("GET", "/config");

    const productsFromServer = await api("GET", "/products");

    if (productsFromServer.length) {
      products.splice(
        0,
        products.length,
        ...productsFromServer
      );

      renderChips();
      renderCatalogue();
      renderCart();
    }
  } catch (error) {
    console.error("Store initialization:", error);
  }

  await refresh();
})();
