
"use strict";

const $ = id => document.getElementById(id);

async function adminRequest(method, route, body) {
  const response = await fetch(
    "/api/index?route=" + encodeURIComponent(route),
    {
      method,
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body)
    }
  );

  const text = await response.text();
  let data;

  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("Server returned an invalid response. Check your API deployment.");
  }

  if (!response.ok) {
    throw new Error(data.error || "Request failed: " + response.status);
  }

  return data;
}

function showLoginError(message) {
  $("loginError").textContent = message || "";
}

function showPageError(message) {
  $("pageError").textContent = message || "";
}

function showLogin() {
  $("loginCard").style.display = "block";
  $("dashboard").style.display = "none";
  showPageError("");
}

function showDashboard() {
  $("loginCard").style.display = "none";
  $("dashboard").style.display = "block";
  showPageError("");
}

function formatMoney(value) {
  return "₹" + Number(value || 0).toLocaleString("en-IN");
}

function safeText(value) {
  return String(value == null ? "" : value);
}

async function loadOwnerDashboard() {
  showPageError("Loading your store information...");

  try {
    const data = await adminRequest("GET", "admin/all");

    const orders = Array.isArray(data.orders) ? data.orders : [];
    const bookings = Array.isArray(data.bookings) ? data.bookings : [];
    const users = Array.isArray(data.users) ? data.users : [];
    const products = Array.isArray(data.products) ? data.products : [];
    const deposits = Array.isArray(data.deposits) ? data.deposits : [];

    const revenue = orders.reduce((total, order) => {
      return order.status === "paid"
        ? total + Number(order.total || 0)
        : total;
    }, 0);

    $("revenue").textContent = formatMoney(revenue);
    $("orders").textContent = orders.length;
    $("bookings").textContent = bookings.length;
    $("customers").textContent = users.length;
    $("products").textContent = products.length;
    $("deposits").textContent = deposits.length;
    $("upi").textContent = safeText(data.upi || "Not configured");

    showDashboard();
  } catch (error) {
    showLogin();
    showPageError("Dashboard could not load: " + error.message);
  }
}

$("ownerLoginForm").addEventListener("submit", async event => {
  event.preventDefault();

  const button = $("loginButton");
  button.disabled = true;
  button.textContent = "VERIFYING ACCESS...";
  showLoginError("");

  const credentials = {
    username: $("username").value.trim(),
    password: $("password").value
  };

  try {
    await adminRequest("POST", "admin/login", credentials);
    $("password").value = "";
    await loadOwnerDashboard();
  } catch (error) {
    showLoginError(error.message);
  } finally {
    button.disabled = false;
    button.textContent = "SECURE LOGIN →";
  }
});

$("logoutButton").addEventListener("click", async () => {
  const button = $("logoutButton");
  button.disabled = true;

  try {
    await adminRequest("POST", "auth/logout", {});
    showLogin();
    showLoginError("You have been logged out.");
  } catch (error) {
    showPageError("Logout failed: " + error.message);
  } finally {
    button.disabled = false;
  }
});

// Check whether an owner session already exists.
(async function initializeAdmin() {
  try {
    const result = await adminRequest("GET", "me");

    if (result.admin === true) {
      await loadOwnerDashboard();
    }
  } catch (error) {
    console.error("Admin session check:", error);
  }
})();
