
"use strict";

/* NJ SHOPPING CART — CUSTOMER ACCOUNT + EMAIL VERIFICATION */

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;",
  '"': "&quot;", "'": "&#39;"
}[c]));

async function api(method, path, body) {
  const response = await fetch("/api" + path, {
    method,
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) throw new Error(data.error || "Request failed");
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
    '<button class="nj-dialog-close" id="dx" type="button" aria-label="Close dialog">×</button>' +
    html;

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
    try { events = JSON.parse(events); }
    catch { events = []; }
  }

  return Array.isArray(events) ? events : [];
}

function trackingCard(order) {
  const events = trackingEvents(order);

  const history = events.length
    ? events.map(event => `
        <div style="border-left:3px solid #2ec4b6;padding:4px 0 12px 14px;margin-left:5px">
          <strong>${esc(event.status)}</strong>
          <div class="muted">${esc(event.note || "")}</div>
          <div class="muted">${esc(formatDate(event.created))}</div>
        </div>
      `).join("")
    : '<p class="muted">Tracking updates will appear here.</p>';

  const trackingLink = order.tracking_url
    ? `<p><a class="lnk" href="${esc(order.tracking_url)}" target="_blank" rel="noopener noreferrer">Open courier tracking ↗</a></p>`
    : "";

  return `
    <article class="nj-order-card">
      <div class="nj-order-head">
        <strong>${esc(order.id)}</strong>
        ${tg(order.status)}
      </div>

      <p>Order amount: <strong>${money(order.total)}</strong></p>
      <p>Delivery status: <strong>${esc(order.delivery_status || "Order placed")}</strong></p>

      ${order.courier ? `<p>Courier: ${esc(order.courier)}</p>` : ""}
      ${order.tracking_number ? `<p>Tracking number: <strong>${esc(order.tracking_number)}</strong></p>` : ""}
      ${order.estimated_delivery ? `<p>Estimated delivery: <strong>${esc(String(order.estimated_delivery).slice(0,10))}</strong></p>` : ""}
      ${trackingLink}

      <details>
        <summary>View tracking history</summary>
        <div style="margin-top:14px">${history}</div>
      </details>
    </article>
  `;
}

/* SESSION */

async function refresh() {
  ME = await api("GET", "/me").catch(() => ({}));

  $("acct-btn").textContent = ME.id
    ? (ME.name || "Account").split(" ")[0] +
      (ME.email_verified ? " · " + money(ME.wallet) : " · Verify email")
    : "Login";
}

/* AUTHENTICATION */

function authView(title = "Welcome to NJ Shopping Cart") {
  show(`
    <div class="nj-auth">
      <div class="nj-auth-intro">
        <div class="nj-auth-mark">NJ</div>
        <h2>${esc(title)}</h2>
        <p class="muted">Your shopping experience starts here.</p>
        <div class="nj-login-offer">
  <span>EXCLUSIVE SHOPPING OFFER</span>
  <strong>10% OFF</strong>
  <p>Use coupon code <b>STUDENT10</b> at checkout.</p>
</div>
      </div>

      <div class="nj-auth-grid">

        <section class="nj-auth-panel">
          <span class="nj-auth-kicker">WELCOME BACK</span>
          <h3>Customer Login</h3>
          <p class="muted">Already have an account? Sign in below.</p>

          <form id="lg">
            <label>
              Full Name
              <input name="name" maxlength="60" autocomplete="name"
                required placeholder="Your registered name">
            </label>

            <label>Registered Phone Number</label>
            <div class="nj-phone">
              <span>+91</span>
              <input name="phone" type="tel" inputmode="numeric"
                pattern="[0-9]{10}" maxlength="10" autocomplete="tel-national"
                required placeholder="10-digit number">
            </div>

            <label>
              Password
              <input name="password" type="password"
                autocomplete="current-password" required
                placeholder="Enter your password">
            </label>

            <button class="primary nj-auth-button" type="submit">Login to Account →</button>
          </form>
        </section>

        <section class="nj-auth-panel nj-signup-panel">
          <span class="nj-auth-kicker">NEW CUSTOMER</span>
          <h3>Create Account</h3>
          <p class="muted">Join NJ Shopping Cart in a few steps.</p>

          <form id="rg">
            <label>
              Full Name
              <input name="name" maxlength="60" autocomplete="name"
                required placeholder="Enter your full name">
            </label>

            <label>Phone Number</label>
            <div class="nj-phone">
              <span>+91</span>
              <input name="phone" type="tel" inputmode="numeric"
                pattern="[0-9]{10}" maxlength="10" autocomplete="tel-national"
                required placeholder="10-digit number">
            </div>

            <label>
              Gmail / Email Address
              <input name="email" type="email" maxlength="254"
                autocomplete="email" required placeholder="you@example.com">
            </label>

            <label>
              Create Password
              <input name="password" type="password" minlength="8"
                maxlength="100" autocomplete="new-password"
                required placeholder="Minimum 8 characters">
            </label>

            <button class="primary nj-auth-button" type="submit">Create My Account →</button>
          </form>
        </section>

      </div>
      <p class="nj-auth-foot">Secure customer access · NJ Shopping Cart</p>
    </div>
  `);

  $("lg").onsubmit = guard(async event => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.target));

    values.name = values.name.trim();
    values.phone = values.phone.replace(/\D/g, "");

    await api("POST", "/auth/login", values);
    await refresh();

    if (!ME.email_verified) {
      verificationView();
      toast("Please verify your email to continue.");
    } else {
      await account();
      toast("Welcome back!");
    }
  });

  $("rg").onsubmit = guard(async event => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.target));

    values.name = values.name.trim();
    values.phone = values.phone.replace(/\D/g, "");
    values.email = values.email.trim().toLowerCase();

    await api("POST", "/auth/register", values);
    await refresh();

    verificationView();
    toast("Your account is created. Check your email for the code.");
  });
}

/* EMAIL VERIFICATION */

function verificationView() {
  if (!ME.id) return authView();

  const pending = ME.pending_email || "";

  show(`
    <div class="nj-verify">
      <div class="nj-verify-icon">✉</div>
      <span class="nj-auth-kicker">ACCOUNT SECURITY</span>
      <h2>Verify your email</h2>
      <p class="muted">
        Verify your email address to unlock orders, bookings,
        deposits and checkout.
      </p>

      ${
        pending
          ? `
            <div class="nj-email-display">
              <span>Verification email sent to</span>
              <strong>${esc(pending)}</strong>
            </div>

            <form id="vf">
              <label>
                Six-digit verification code
                <input name="code" inputmode="numeric"
                  pattern="[0-9]{6}" maxlength="6"
                  autocomplete="one-time-code" required
                  placeholder="000000">
              </label>
              <button class="primary nj-auth-button">Verify Email →</button>
            </form>

            <button class="ghost" id="resend" type="button">
              Resend verification code
            </button>
          `
          : `
            <form id="emailForm">
              <label>
                Enter your email address
                <input name="email" type="email" maxlength="254"
                  required autocomplete="email"
                  value="${esc(ME.email || "")}"
                  placeholder="you@example.com">
              </label>
              <button class="primary nj-auth-button">
                Send Verification Code →
              </button>
            </form>
          `
      }

      <p class="muted nj-verify-note">
        The code expires after 10 minutes. Never share it with anyone.
      </p>
    </div>
  `);

  const emailForm = $("emailForm");

  if (emailForm) {
    emailForm.onsubmit = guard(async event => {
      event.preventDefault();

      const email = new FormData(event.target).get("email").trim();

      await api("POST", "/auth/email/start", { email });
      await refresh();

      verificationView();
      toast("Verification code sent. Check your inbox.");
    });
  }

  const verifyForm = $("vf");

  if (verifyForm) {
    verifyForm.onsubmit = guard(async event => {
      event.preventDefault();

      const code = new FormData(event.target).get("code").trim();

      await api("POST", "/auth/email/verify", { code });
      await refresh();

      toast("Email verified successfully!");
      await account();
    });

    $("resend").onclick = guard(async () => {
      await api("POST", "/auth/email/resend", {});
      toast("A new verification code has been sent.");
    });
  }
}

function requireVerified() {
  if (!ME.id) {
    authView();
    return false;
  }

  if (!ME.email_verified) {
    verificationView();
    return false;
  }

  return true;
}

/* CUSTOMER ACCOUNT */

async function account() {
  if (!ME.id) return authView();
  if (!ME.email_verified) return verificationView();

  const [orders, deposits] = await Promise.all([
    api("GET", "/orders"),
    api("GET", "/deposits")
  ]);

  show(`
    <div class="nj-account-head">
      <span class="nj-auth-kicker">MY ACCOUNT</span>
      <h2>${esc(ME.name)}</h2>
      <span class="nj-verified-label">✓ Email verified</span>
    </div>

    <div class="nj-account-grid">
      <div class="nj-account-stat">
        <span>Customer</span>
        <strong>${esc(ME.name)}</strong>
      </div>
      <div class="nj-account-stat">
        <span>Deposit balance</span>
        <strong>${money(ME.wallet)}</strong>
      </div>
    </div>

    <div class="nj-account-email">
      <span>Email address</span>
      <strong>${esc(ME.email || "")}</strong>
    </div>

    <form id="dp">
      <h3>Add Deposit</h3>
      <label>
        Deposit amount (₹)
        <input name="amount" type="number" min="10"
          max="50000" required placeholder="Enter amount">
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
        <p>${esc(item.id)} · ${money(item.amount)} ${tg(item.status)}</p>
      `).join("") ||
      '<p class="muted">No deposits yet.</p>'
    }

    <button class="ghost" id="lo" type="button">Logout</button>
  `);

  $("lo").onclick = guard(async () => {
    await api("POST", "/auth/logout");
    await refresh();
    dlg.close();
    toast("Logged out");
  });

  $("dp").onsubmit = guard(async event => {
    event.preventDefault();

    const amount = Number(new FormData(event.target).get("amount"));

    payStep(amount, "Deposit " + ME.name, "Deposit", async utr => {
      await api("POST", "/deposits", { amount, utr });
      dlg.close();
      toast("Deposit submitted for owner verification.");
    });
  });
}

/* UPI PAYMENT */

function payStep(amount, reference, title, onUtr) {
  const link =
    `upi://pay?pa=${encodeURIComponent(CFG.upi)}` +
    `&pn=${encodeURIComponent(CFG.shop)}` +
    `&am=${amount}&cu=INR` +
    `&tn=${encodeURIComponent(reference)}`;

  show(`
    <h2>${esc(title)} ${money(amount)}</h2>
    <div id="qr" class="qr"></div>
    <p class="muted">Scan with GPay, PhonePe, Paytm or another UPI app.</p>
    <a class="lnk" href="${esc(link)}">Open UPI app</a>
    <p class="muted">Paying to <strong>${esc(CFG.upi)}</strong></p>

    <form id="utrf">
      <label>
        Enter the 12-digit UTR / transaction ID after payment
        <input name="utr" inputmode="numeric"
          pattern="[0-9]{12}" maxlength="12" required>
      </label>
      <button class="primary">I have paid</button>
    </form>
  `);

  new QRCode($("qr"), { text: link, width: 180, height: 180 });

  $("utrf").onsubmit = guard(async event => {
    event.preventDefault();
    await onUtr(new FormData(event.target).get("utr"));
  });
}

/* SERVICE BOOKINGS */

async function bookings() {
  if (!requireVerified()) return;

  const list = await api("GET", "/bookings");
  const today = new Date().toISOString().slice(0, 10);

  show(`
    <h2>Book a Service</h2>

    <form id="bk">
      <label>
        Your Name
        <input name="name" required maxlength="60" value="${esc(ME.name)}">
      </label>

      <label>Service
        <select name="service">
          <option>Bulk printing</option>
          <option>Binding / lamination</option>
          <option>Custom stationery order</option>
          <option>Store pickup slot</option>
        </select>
      </label>

      <label>Date
        <input type="date" name="date" min="${today}" required>
      </label>

      <label>Time Slot
        <select name="slot">
          <option>10:00-12:00</option>
          <option>12:00-14:00</option>
          <option>16:00-18:00</option>
        </select>
      </label>

      <label>Notes
        <textarea name="notes" maxlength="300" rows="2"></textarea>
      </label>

      <label>
        <input type="checkbox" name="private" style="display:inline;width:auto">
        Private booking
      </label>

      <button class="primary">Request Booking</button>
    </form>

    <h3>My Bookings</h3>
    ${
      list.map(item => `
        <p>${item.private ? "🔒 " : ""}${esc(item.service)}
        · ${esc(item.date)} · ${esc(item.slot)} ${tg(item.status)}</p>
      `).join("") ||
      '<p class="muted">No bookings yet.</p>'
    }
  `);

  $("bk").onsubmit = guard(async event => {
    event.preventDefault();

    const values = Object.fromEntries(new FormData(event.target));
    values.private = !!values.private;

    await api("POST", "/bookings", values);
    toast("Booking requested");
    await bookings();
  });
}

/* CHECKOUT */

/* CHECKOUT */

const checkout = $("checkout");
const checkoutClone = checkout.cloneNode(true);
checkout.replaceWith(checkoutClone);

checkoutClone.onclick = guard(async () => {
  if (!requireVerified()) return;

  document.body.classList.remove("cart-open");

  const totalData = totals();

  show(`
    <h2>Pay ${money(totalData.total)}</h2>
    <p class="muted">Deposit balance: ${money(ME.wallet)}</p>

    <button class="primary" id="pr" type="button"
      ${CFG.razorpayKeyId ? "" : "disabled"}>
      Pay by Card / Net Banking / UPI
    </button>

    <button class="ghost" id="pu" type="button">Pay with UPI</button>

    <button class="ghost" id="pw" type="button"
      ${ME.wallet < totalData.total ? "disabled" : ""}>
      Pay from Deposit
    </button>
  `);

  $("pr").onclick = guard(async () => {
    if (!window.Razorpay) {
      throw new Error("Payment system could not load. Please refresh.");
    }

    if (!CFG.razorpayKeyId) {
      throw new Error("Online payment is not configured.");
    }

    const order = await api("POST", "/orders", {
      items: cart,
      coupon: couponOn,
      method: "razorpay"
    });

    const options = {
      key: order.key_id,
      amount: order.amount,
      currency: order.currency,
      name: CFG.shop,
      description: "NJ Shopping Cart Order",
      order_id: order.razorpay_order_id,

      handler: async function (response) {
        try {
          const result = await api(
            "POST",
            "/razorpay/verify-payment",
            {
              id: order.id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_signature: response.razorpay_signature
            }
          );

          if (!result.verified) {
            throw new Error("Payment verification was unsuccessful.");
          }

          clearCart();
          await refresh();
          dlg.close();
          toast("Payment successful! Order confirmed.");
        } catch (error) {
          toast(error.message || "Payment received, but verification is pending. Contact support.");
        }
      },

      modal: {
        ondismiss: function () {
          toast("Payment window closed. Your order is still pending.");
        }
      },

      theme: {
        color: "#111827"
      }
    };

    const razorpay = new Razorpay(options);

    razorpay.on("payment.failed", function (response) {
      const message =
        response.error && response.error.description
          ? response.error.description
          : "Payment failed. Please try again.";

      toast(message);
    });

   if (dlg.open) dlg.close();

razorpay.open();
  });

  $("pu").onclick = guard(async () => {
    const order = await api("POST", "/orders", {
      items: cart,
      coupon: couponOn,
      method: "upi"
    });

    payStep(order.total, order.id, "Pay", async utr => {
      await api("POST", "/orders/utr", { id: order.id, utr });
      clearCart();
      dlg.close();
      toast("Order submitted for payment verification.");
    });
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

/* HEADER BUTTONS */

$("acct-btn").onclick = guard(async () => {
  await refresh();
  await account();
});

$("book-btn").onclick = guard(async () => {
  await refresh();
  await bookings();
});

/* INITIAL LOAD */

(async () => {
  try {
    CFG = await api("GET", "/config");

    const productsFromServer = await api("GET", "/products");

    if (productsFromServer.length) {
      products.splice(0, products.length, ...productsFromServer);
      renderChips();
      renderCatalogue();
      renderCart();
    }
  } catch (error) {
    console.error("Store initialization:", error);
  }

  await refresh();
})();
