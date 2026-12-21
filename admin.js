```javascript
"use strict";

(function () {

  const $ = id => document.getElementById(id);

  const esc = value => String(value == null ? "" : value)
    .replace(/[&<>"']/g, function (c) {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      }[c];
    });

  const rupees = value =>
    "₹" + Number(value || 0).toLocaleString("en-IN");

  let currentTab = "overview";
  let data = null;

  // API CONNECTION
  async function api(method, path, body) {

    const route = path.replace(/^\/+/, "");

    const url =
      "/api/index?route=" + encodeURIComponent(route);

    const response = await fetch(url, {
      method: method,
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json"
      },
      body: body ? JSON.stringify(body) : undefined
    });

    const result = await response.json().catch(function () {
      throw new Error(
        "Server returned invalid JSON. Check the API route."
      );
    });

    if (!response.ok) {
      throw new Error(
        result.error || "Request failed: " + response.status
      );
    }

    return result;
  }

  // MESSAGE
  function message(text) {
    const element = $("toast");

    if (!element) {
      alert(text);
      return;
    }

    element.textContent = text;
    element.classList.add("show");

    setTimeout(function () {
      element.classList.remove("show");
    }, 2500);
  }

  // TABLE
  function table(headers, rows) {

    let html = "<table><thead><tr>";

    headers.forEach(function (heading) {
      html += "<th>" + heading + "</th>";
    });

    html += "</tr></thead><tbody>";

    if (!rows.length) {
      html +=
        '<tr><td colspan="' + headers.length +
        '">Nothing yet</td></tr>';
    } else {
      rows.forEach(function (row) {
        html += "<tr>";

        row.forEach(function (cell) {
          html += "<td>" + cell + "</td>";
        });

        html += "</tr>";
      });
    }

    html += "</tbody></table>";

    return html;
  }

  function statusTag(status) {
    return '<span class="tag ' + esc(status) + '">' +
      esc(status) + "</span>";
  }

  function actionButtons(type, item) {

    if (item.status !== "pending") {
      return "";
    }

    return (
      '<button class="sm" data-confirm="' +
      esc(type) + "|" + esc(item.id) +
      '|1">Confirm</button> ' +

      '<button class="sm x" data-confirm="' +
      esc(type) + "|" + esc(item.id) +
      '|0">Reject</button>'
    );
  }

  // SHOW ERROR
  function showError(error) {

    console.error("Admin dashboard:", error);

    const root = $("root");

    if (!root) return;

    root.innerHTML =
      '<div style="padding:24px;color:#fff">' +
      '<h2>Dashboard could not load</h2>' +
      '<p>' + esc(error.message || error) + '</p>' +
      '<button id="retryAdmin">Try again</button>' +
      '</div>';

    const retry = $("retryAdmin");

    if (retry) {
      retry.onclick = draw;
    }
  }

  // LOGIN SCREEN
  function showLogin() {

    const root = $("root");

    root.innerHTML =
      '<div class="admin-login">' +
      '<h2>Owner Login</h2>' +

      '<form id="loginForm">' +

      '<p><input name="username" ' +
      'placeholder="Username" ' +
      'autocomplete="username" required></p>' +

      '<p><input name="password" ' +
      'type="password" ' +
      'placeholder="Password" ' +
      'autocomplete="current-password" required></p>' +

      '<button type="submit" class="primary box">' +
      'Enter Dashboard</button>' +

      '</form></div>';

    $("loginForm").onsubmit = async function (event) {

      event.preventDefault();

      const button = event.target.querySelector("button");
      button.disabled = true;
      button.textContent = "Checking...";

      try {

        const credentials = Object.fromEntries(
          new FormData(event.target)
        );

        await api("POST", "/admin/login", credentials);

        message("Login successful");

        await draw();

      } catch (error) {

        message(error.message);

        button.disabled = false;
        button.textContent = "Enter Dashboard";
      }
    };
  }

  // DASHBOARD
  async function draw() {

    const root = $("root");

    if (!root) {
      console.error("Missing root element in admin.html");
      return;
    }

    root.innerHTML =
      '<p style="padding:20px">Loading dashboard...</p>';

    try {

      const me = await api("GET", "/me");

      if (!me.admin) {
        showLogin();
        return;
      }

      data = await api("GET", "/admin/all");

      const orders = data.orders || [];
      const bookings = data.bookings || [];
      const deposits = data.deposits || [];
      const users = data.users || [];
      const products = data.products || [];

      const revenue = orders
        .filter(function (order) {
          return order.status === "paid";
        })
        .reduce(function (sum, order) {
          return sum + Number(order.total || 0);
        }, 0);

      const sections = {};

      // OVERVIEW
      sections.overview =
        '<div class="stats">' +

        '<div>Revenue (verified)<b>' +
        rupees(revenue) + '</b></div>' +

        '<div>Orders<b>' +
        orders.length + '</b></div>' +

        '<div>Bookings<b>' +
        bookings.length + '</b></div>' +

        '<div>Customers<b>' +
        users.length + '</b></div>' +

        '</div>' +

        '<p>Waiting for you: ' +

        orders.filter(function (o) {
          return o.status === "pending" && o.utr;
        }).length + ' orders, ' +

        deposits.filter(function (o) {
          return o.status === "pending";
        }).length + ' deposits, ' +

        bookings.filter(function (o) {
          return o.status === "pending";
        }).length + ' bookings.</p>';

      // ORDERS
      sections.orders = table(
        ["ID", "User", "Total", "UTR", "Status", ""],
        orders.map(function (o) {
          return [
            esc(o.id),
            esc(o.user_id),
            rupees(o.total),
            esc(o.utr || o.method),
            statusTag(o.status),
            actionButtons("orders", o)
          ];
        })
      );

      // BOOKINGS
      sections.bookings = table(
        ["ID", "User", "Service", "When", "Notes", "Type", "Status", ""],
        bookings.map(function (o) {
          return [
            esc(o.id),
            esc(o.user_id),
            esc(o.service),
            esc((o.date || "") + " " + (o.slot || "")),
            esc(o.notes),
            o.private ? "Private" : "Normal",
            statusTag(o.status),
            actionButtons("bookings", o)
          ];
        })
      );

      // DEPOSITS
      sections.deposits = table(
        ["ID", "User", "Amount", "UTR", "Status", ""],
        deposits.map(function (o) {
          return [
            esc(o.id),
            esc(o.user_id),
            rupees(o.amount),
            esc(o.utr),
            statusTag(o.status),
            actionButtons("deposits", o)
          ];
        })
      );

      // CUSTOMERS
      sections.customers = table(
        ["User ID", "Name", "Phone", "Wallet"],
        users.map(function (u) {
          return [
            esc(u.id),
            esc(u.name),
            esc(u.phone),
            rupees(u.wallet)
          ];
        })
      );

      // PRODUCTS
      sections.products =
        '<form id="productForm">' +

        '<input name="name" placeholder="Name" required>' +

        '<input name="price" type="number" min="1" ' +
        'placeholder="Price" required>' +

        '<input name="category" placeholder="Category" required>' +

        '<input name="art" placeholder="Short label" maxlength="8">' +

        '<input name="color" type="color" value="#ffb703">' +

        '<button class="sm" type="submit">Add product</button>' +

        '</form>' +

        table(
          ["Name", "Category", "Price"],
          products.map(function (p) {
            return [
              esc(p.name),
              esc(p.category),
              rupees(p.price)
            ];
          })
        );

      // PAYMENTS
      sections.payments =
        '<p>Receiving UPI ID: <b>' +
        esc(data.upi) +
        '</b></p>' +

        '<p>Verify the actual UTR and amount in your UPI app ' +
        'before confirming an order or deposit.</p>';

      // TABS
      const tabs = [
        "overview",
        "orders",
        "bookings",
        "deposits",
        "customers",
        "products",
        "payments"
      ];

      let html = '<div class="tabs">';

      tabs.forEach(function (name) {
        html +=
          '<button data-tab="' + name + '" class="' +
          (currentTab === name ? "on" : "") + '">' +
          name + '</button>';
      });

      html += '<button id="logoutButton">Logout</button>';
      html += '</div>';

      html += sections[currentTab] || sections.overview;

      root.innerHTML = html;

      // TAB CLICK
      root.querySelectorAll("[data-tab]").forEach(function (button) {
        button.onclick = function () {
          currentTab = button.dataset.tab;
          draw();
        };
      });

      // LOGOUT
      $("logoutButton").onclick = async function () {

        try {
          await api("POST", "/auth/logout");

          currentTab = "overview";

          message("Logged out");

          await draw();

        } catch (error) {
          message(error.message);
        }
      };

      // ADD PRODUCT
      const productForm = $("productForm");

      if (productForm) {

        productForm.onsubmit = async function (event) {

          event.preventDefault();

          try {

            const product = Object.fromEntries(
              new FormData(event.target)
            );

            product.price = Number(product.price);

            await api("POST", "/admin/product", product);

            message("Product added");

            await draw();

          } catch (error) {
            message(error.message);
          }
        };
      }

      // CONFIRM / REJECT
      root.querySelectorAll("[data-confirm]").forEach(function (button) {

        button.onclick = async function () {

          const parts = button.dataset.confirm.split("|");

          try {

            await api("POST", "/admin/confirm", {
              type: parts[0],
              id: parts[1],
              ok: parts[2] === "1"
            });

            message("Updated");

            await draw();

          } catch (error) {
            message(error.message);
          }
        };
      });

    } catch (error) {
      showError(error);
    }
  }

  // START
  draw();

})();
```
