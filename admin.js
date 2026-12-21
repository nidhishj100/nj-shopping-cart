```javascript
/* NJ SHOPPING CART - OWNER ADMIN */

// API REQUEST
function adminRequest(method, route, body) {
  var url = "/api/index?route=" + encodeURIComponent(route);

  return fetch(url, {
    method: method,
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json"
    },
    body: body ? JSON.stringify(body) : undefined
  }).then(function (response) {
    return response.text().then(function (text) {
      var result;

      try {
        result = JSON.parse(text);
      } catch (error) {
        throw new Error("Invalid server response. Check API deployment.");
      }

      if (!response.ok) {
        throw new Error(result.error || "Request failed: " + response.status);
      }

      return result;
    });
  });
}

// MESSAGE
function adminMessage(message) {
  var toast = document.getElementById("toast");

  if (toast) {
    toast.textContent = message;
    toast.classList.add("show");
  } else {
    alert(message);
  }
}

// DISPLAY LOGIN IMMEDIATELY
function showOwnerLogin() {
  var root = document.getElementById("root");

  if (!root) {
    console.error("Admin HTML is missing the root element.");
    return;
  }

  root.innerHTML =
    '<div style="max-width:420px;margin:40px auto;padding:25px;' +
    'background:#171717;color:white;border-radius:16px;">' +

    '<h2 style="margin-bottom:20px;">Owner Login</h2>' +

    '<form id="ownerLoginForm">' +

    '<p><input type="text" name="username" ' +
    'placeholder="Enter username" autocomplete="username" ' +
    'required style="width:100%;padding:13px;box-sizing:border-box;"></p>' +

    '<p><input type="password" name="password" ' +
    'placeholder="Enter password" autocomplete="current-password" ' +
    'required style="width:100%;padding:13px;box-sizing:border-box;"></p>' +

    '<button type="submit" id="loginButton" ' +
    'style="width:100%;padding:13px;background:#ffb703;' +
    'border:2px solid #111;border-radius:10px;font-weight:bold;' +
    'cursor:pointer;">LOGIN TO DASHBOARD</button>' +

    '</form>' +

    '<p id="loginError" style="color:#ff7777;"></p>' +

    '</div>';

  document.getElementById("ownerLoginForm").onsubmit =
    async function (event) {

      event.preventDefault();

      var button = document.getElementById("loginButton");
      var errorBox = document.getElementById("loginError");

      button.disabled = true;
      button.textContent = "VERIFYING...";

      errorBox.textContent = "";

      var form = new FormData(event.target);

      var credentials = {
        username: form.get("username"),
        password: form.get("password")
      };

      try {
        await adminRequest("POST", "admin/login", credentials);

        adminMessage("Login successful!");

        await loadOwnerDashboard();

      } catch (error) {
        errorBox.textContent = error.message;

        button.disabled = false;
        button.textContent = "LOGIN TO DASHBOARD";
      }
    };
}

// OWNER DASHBOARD
async function loadOwnerDashboard() {

  var root = document.getElementById("root");

  root.innerHTML =
    '<p style="padding:25px;color:white;">Loading owner dashboard...</p>';

  try {

    var data = await adminRequest("GET", "admin/all");

    var orders = data.orders || [];
    var bookings = data.bookings || [];
    var deposits = data.deposits || [];
    var users = data.users || [];
    var products = data.products || [];

    var revenue = orders.reduce(function (sum, order) {
      if (order.status === "paid") {
        return sum + Number(order.total || 0);
      }
      return sum;
    }, 0);

    root.innerHTML =
      '<div style="padding:20px;color:white;">' +

      '<h2>Welcome, Owner!</h2>' +

      '<div class="stats">' +

      '<div>Verified Revenue<b>₹' +
      revenue.toLocaleString("en-IN") + '</b></div>' +

      '<div>Orders<b>' + orders.length + '</b></div>' +

      '<div>Bookings<b>' + bookings.length + '</b></div>' +

      '<div>Customers<b>' + users.length + '</b></div>' +

      '</div>' +

      '<h3>Store Overview</h3>' +

      '<p>Products: ' + products.length + '</p>' +
      '<p>Deposits: ' + deposits.length + '</p>' +

      '<p>UPI ID: ' + escapeAdminText(data.upi || "Not configured") + '</p>' +

      '<button id="adminLogout" style="padding:12px 20px;' +
      'background:#ffb703;border:2px solid #111;' +
      'border-radius:10px;font-weight:bold;cursor:pointer;">' +
      'LOGOUT</button>' +

      '</div>';

    document.getElementById("adminLogout").onclick =
      async function () {

        try {
          await adminRequest("POST", "auth/logout", {});

          showOwnerLogin();

          adminMessage("Logged out successfully.");

        } catch (error) {
          adminMessage(error.message);
        }
      };

  } catch (error) {

    root.innerHTML =
      '<div style="padding:25px;color:white;">' +
      '<h2>Dashboard data could not load</h2>' +
      '<p>' + escapeAdminText(error.message) + '</p>' +
      '<button onclick="showOwnerLogin()">Back to Login</button>' +
      '</div>';

  }
}

// SAFE TEXT
function escapeAdminText(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// INITIAL START
showOwnerLogin();

// CHECK EXISTING OWNER SESSION
adminRequest("GET", "me")
  .then(function (result) {
    if (result.admin === true) {
      loadOwnerDashboard();
    }
  })
  .catch(function (error) {
    console.error("Session check:", error);
  });
```
