
"use strict";

/* NJ SHOPPING CART — OWNER COMMAND CENTER */

var root = document.getElementById("root");
var currentTab = "overview";
var adminData = null;

var DELIVERY_STATUSES = [
  "Order placed",
  "Payment verified",
  "Processing",
  "Shipped",
  "Out for delivery",
  "Delivered"
];

function escapeHTML(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, function(c) {
    return {
      "&": "&amp;", "<": "&lt;", ">": "&gt;",
      '"': "&quot;", "'": "&#39;"
    }[c];
  });
}

function money(value) {
  return "₹" + Number(value || 0).toLocaleString("en-IN");
}

function notify(message) {
  var toast = document.getElementById("toast");
  if (!toast) {
    alert(message);
    return;
  }

  toast.textContent = message;
  toast.classList.add("show");

  setTimeout(function() {
    toast.classList.remove("show");
  }, 2800);
}

function api(method, route, body) {
  return fetch("/api/index?route=" + encodeURIComponent(route), {
    method: method,
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined
  }).then(function(response) {
    return response.text().then(function(text) {
      var result;

      try {
        result = JSON.parse(text);
      } catch (error) {
        throw new Error("Invalid server response. Check backend deployment.");
      }

      if (!response.ok) {
        throw new Error(result.error || "Request failed: " + response.status);
      }

      return result;
    });
  });
}

/* LOGIN */

function showLogin() {
  root.innerHTML =
    '<section class="login-wrap">' +
      '<div class="login-icon">♛</div>' +
      '<div class="eyebrow">PRIVATE ACCESS</div>' +
      '<h1>Welcome, Owner.</h1>' +
      '<p class="muted">Your store. Your control. Your command center.</p>' +
      '<form id="loginForm">' +
        '<div class="field">' +
          '<label>ADMIN USERNAME</label>' +
          '<input name="username" placeholder="Enter your username" required autocomplete="username">' +
        '</div>' +
        '<div class="field">' +
          '<label>ADMIN PASSWORD</label>' +
          '<input name="password" type="password" placeholder="Enter your password" required autocomplete="current-password">' +
        '</div>' +
        '<button class="primary" id="loginButton" type="submit">ENTER COMMAND CENTER →</button>' +
        '<div class="error" id="loginError"></div>' +
      '</form>' +
      '<p class="muted" style="font-size:11px;margin-top:25px">NJ SHOPPING CART · SECURE OWNER ACCESS</p>' +
    '</section>';

  document.getElementById("loginForm").onsubmit = async function(event) {
    event.preventDefault();

    var button = document.getElementById("loginButton");
    var error = document.getElementById("loginError");
    var form = new FormData(event.target);

    button.disabled = true;
    button.textContent = "VERIFYING ACCESS...";
    error.textContent = "";

    try {
      await api("POST", "admin/login", {
        username: form.get("username"),
        password: form.get("password")
      });

      notify("Welcome back, Owner!");
      await loadDashboard();
    } catch (e) {
      error.textContent = e.message;
      button.disabled = false;
      button.textContent = "ENTER COMMAND CENTER →";
    }
  };
}

/* TABLES */

function makeTable(headers, rows) {
  var html = "<table><thead><tr>";

  headers.forEach(function(header) {
    html += "<th>" + header + "</th>";
  });

  html += "</tr></thead><tbody>";

  if (!rows.length) {
    html += '<tr><td colspan="' + headers.length + '">No records available.</td></tr>';
  }

  rows.forEach(function(row) {
    html += "<tr>";
    row.forEach(function(cell) {
      html += "<td>" + cell + "</td>";
    });
    html += "</tr>";
  });

  return html + "</tbody></table>";
}

function statusTag(status) {
  return '<span class="tag">' + escapeHTML(status) + '</span>';
}

function actionButtons(type, item) {
  if (item.status !== "pending") return "";

  return '<button class="sm" data-action="' +
    escapeHTML(type) + "|" + escapeHTML(item.id) + '|1">Confirm</button>' +
    '<button class="sm reject" data-action="' +
    escapeHTML(type) + "|" + escapeHTML(item.id) + '|0">Reject</button>';
}

/* ORDER ARCHIVE ACTIONS */

function archiveButton(order) {
  if (order.delivery_status !== "Delivered") return "";

  return '<button class="sm" style="background:#e9e4ff" ' +
    'data-archive="' + escapeHTML(order.id) + '">' +
    'Archive Order</button>';
}

function restoreButton(order) {
  return '<button class="sm" style="background:#b7f0c8" ' +
    'data-restore="' + escapeHTML(order.id) + '">' +
    'Restore Order</button>';
}

/* TRACKING */

function getTrackingEvents(order) {
  var events = order.tracking_events || [];

  if (typeof events === "string") {
    try {
      events = JSON.parse(events);
    } catch (error) {
      events = [];
    }
  }

  return Array.isArray(events) ? events : [];
}

function dateOnly(value) {
  return value ? String(value).slice(0, 10) : "";
}

function trackingEditor(order) {
  var selectedStatus = order.delivery_status || "Order placed";

  var options = DELIVERY_STATUSES.map(function(status) {
    return '<option value="' + escapeHTML(status) + '"' +
      (selectedStatus === status ? " selected" : "") +
      '>' + escapeHTML(status) + '</option>';
  }).join("");

  var events = getTrackingEvents(order);

  var history = events.length
    ? events.map(function(event) {
        return (
          '<div style="padding:8px 0;border-bottom:1px solid var(--line, #ddd)">' +
            '<strong>' + escapeHTML(event.status || "") + '</strong>' +
            '<p style="margin:4px 0">' + escapeHTML(event.note || "") + '</p>' +
            '<small class="muted">' + escapeHTML(event.created || "") + '</small>' +
          '</div>'
        );
      }).join("")
    : '<p class="muted">No tracking updates yet.</p>';

  return (
    '<article class="tracking-card" style="border:1px solid var(--line,#ddd);border-radius:14px;padding:16px;margin:16px 0">' +
      '<h3 style="margin-top:0">' + escapeHTML(order.id) + '</h3>' +
      '<p class="muted">Customer: <strong>' +
        escapeHTML(order.customer_name || order.user_name || order.user_id) +
        '</strong> · Amount: <strong>' + money(order.total) + '</strong></p>' +

      '<form class="trackingForm" data-order-id="' + escapeHTML(order.id) + '">' +
        '<div class="field"><label>DELIVERY STATUS</label>' +
          '<select name="delivery_status" required>' + options + '</select></div>' +

        '<div class="field"><label>COURIER NAME</label>' +
          '<input name="courier" maxlength="100" value="' +
          escapeHTML(order.courier || "") +
          '" placeholder="India Post, DTDC, Delhivery"></div>' +

        '<div class="field"><label>TRACKING NUMBER</label>' +
          '<input name="tracking_number" maxlength="100" value="' +
          escapeHTML(order.tracking_number || "") +
          '" placeholder="Enter tracking number"></div>' +

        '<div class="field"><label>TRACKING WEBSITE URL</label>' +
          '<input name="tracking_url" type="url" maxlength="500" value="' +
          escapeHTML(order.tracking_url || "") +
          '" placeholder="https://..."></div>' +

        '<div class="field"><label>ESTIMATED DELIVERY DATE</label>' +
          '<input name="estimated_delivery" type="date" value="' +
          escapeHTML(dateOnly(order.estimated_delivery)) + '"></div>' +

        '<div class="field"><label>UPDATE NOTE FOR CUSTOMER</label>' +
          '<input name="note" maxlength="300" placeholder="Delivery update note"></div>' +

        '<button class="primary" type="submit">SAVE TRACKING UPDATE</button>' +
      '</form>' +

      '<details style="margin-top:14px">' +
        '<summary style="cursor:pointer;font-weight:700">Tracking History (' +
        events.length + ')</summary>' +
        '<div style="margin-top:10px">' + history + '</div>' +
      '</details>' +
    '</article>'
  );
}

/* DASHBOARD SECTIONS */

function buildSections(data) {
  var allOrders = data.orders || [];
  var orders = allOrders.filter(function(o) { return !o.archived; });
  var archived = allOrders.filter(function(o) { return o.archived; });
  var bookings = data.bookings || [];
  var deposits = data.deposits || [];
  var users = data.users || [];
  var products = data.products || [];

  var revenue = allOrders.reduce(function(total, order) {
    return order.status === "paid"
      ? total + Number(order.total || 0)
      : total;
  }, 0);

  var sections = {};

  sections.overview =
    '<h2>Store Overview</h2>' +
    '<p class="muted">A live snapshot of your shopping cart.</p>' +
    '<div class="stats">' +
      '<div class="stat"><span>Verified Revenue</span><strong>' + money(revenue) + '</strong></div>' +
      '<div class="stat"><span>Total Orders</span><strong>' + allOrders.length + '</strong></div>' +
      '<div class="stat"><span>Active Orders</span><strong>' + orders.length + '</strong></div>' +
      '<div class="stat"><span>Archived Orders</span><strong>' + archived.length + '</strong></div>' +
      '<div class="stat"><span>Bookings</span><strong>' + bookings.length + '</strong></div>' +
      '<div class="stat"><span>Customers</span><strong>' + users.length + '</strong></div>' +
    '</div>' +
    '<h3>Pending Actions</h3>' +
    '<p class="muted">' +
      orders.filter(function(o) { return o.status === "pending" && o.utr; }).length +
      ' orders awaiting verification · ' +
      deposits.filter(function(o) { return o.status === "pending"; }).length +
      ' deposits awaiting verification · ' +
      bookings.filter(function(o) { return o.status === "pending"; }).length +
      ' bookings awaiting review.</p>';

  sections.orders =
    '<h2>Orders & Delivery Tracking</h2>' +
    '<p class="muted">Manage payments, delivery and completed orders here.</p>' +
    makeTable(
      ["Order ID", "Customer", "Amount", "UTR / Method", "Payment Status", "Delivery", "Actions"],
      orders.map(function(o) {
        return [
          escapeHTML(o.id),
          escapeHTML(o.customer_name || o.user_name || o.user_id),
          money(o.total),
          escapeHTML(o.utr || o.method),
          statusTag(o.status),
          escapeHTML(o.delivery_status || "Order placed"),
          actionButtons("orders", o) + archiveButton(o)
        ];
      })
    ) +
    '<h2 style="margin-top:30px">Manage Delivery</h2>' +
    '<p class="muted">Update courier details and delivery progress for active orders.</p>' +
    (orders.map(trackingEditor).join("") ||
      '<p class="muted">No active orders available.</p>');

  sections.archived =
    '<h2>Archived Orders</h2>' +
    '<p class="muted">Completed orders are safely stored here. Restore an order whenever needed. No order is permanently deleted.</p>' +
    makeTable(
      ["Order ID", "Customer", "Amount", "Payment", "Delivery Status", "Actions"],
      archived.map(function(o) {
        return [
          escapeHTML(o.id),
          escapeHTML(o.customer_name || o.user_name || o.user_id),
          money(o.total),
          statusTag(o.status),
          escapeHTML(o.delivery_status || "Delivered"),
          restoreButton(o)
        ];
      })
    );

  sections.bookings = makeTable(
    ["Booking ID", "Customer", "Service", "Date", "Notes", "Status", "Actions"],
    bookings.map(function(o) {
      return [
        escapeHTML(o.id),
        escapeHTML(o.user_id),
        escapeHTML(o.service),
        escapeHTML((o.date || "") + " " + (o.slot || "")),
        escapeHTML(o.notes),
        statusTag(o.status),
        actionButtons("bookings", o)
      ];
    })
  );

  sections.deposits = makeTable(
    ["Deposit ID", "Customer", "Amount", "UTR", "Status", "Actions"],
    deposits.map(function(o) {
      return [
        escapeHTML(o.id),
        escapeHTML(o.user_id),
        money(o.amount),
        escapeHTML(o.utr),
        statusTag(o.status),
        actionButtons("deposits", o)
      ];
    })
  );

 sections.customers = makeTable(
  ["Customer Name", "Internal Account ID", "Phone", "Email", "Verified", "Wallet Balance", "Email Actions"],
  users.map(function(u) {
    return [
      escapeHTML(u.name),
      escapeHTML(u.id),
      escapeHTML(u.phone),
      escapeHTML(u.email || "Not added"),
      u.email_verified ? "✓ Verified" : "Not verified",
      money(u.wallet),
      '<button class="sm" type="button" data-email-customer="' +
        escapeHTML(u.id) + '">Update Email</button>'
    ];
  })
);

    sections.products =
    '<h2>Product Management</h2>' +
    '<p class="muted">Add, edit and archive products in your store.</p>' +

    '<form id="productForm" class="product-form">' +
      '<input name="name" placeholder="Product name" required>' +
      '<input name="price" type="number" min="1" placeholder="Price in ₹" required>' +
      '<input name="category" placeholder="Category" required>' +
      '<input name="art" maxlength="8" placeholder="Short label">' +
      '<input name="color" type="color" value="#ffb703">' +
      '<input name="image" type="url" placeholder="Product image URL (optional)">' +
      '<button class="primary" type="submit">+ ADD PRODUCT</button>' +
    '</form>' +

    '<h3>Available Products</h3>' +

    makeTable(
      ["Product", "Category", "Price", "Actions"],
      products.map(function(p) {
        return [
          escapeHTML(p.name),
          escapeHTML(p.category),
          money(p.price),
          '<button type="button" class="primary" data-product-edit="' + Number(p.id) + '">EDIT</button> ' +
          '<button type="button" class="danger" data-product-archive="' + Number(p.id) + '">REMOVE</button>'
        ];
      })
    );

  sections.payments =
    '<h2>Payment Centre</h2>' +
    '<p class="muted">Your configured receiving UPI ID.</p>' +
    '<div class="stat"><span>UPI ID</span><strong style="font-size:19px">' +
    escapeHTML(data.upi || "Not configured") +
    '</strong></div>' +
    '<p class="muted">Always verify the actual transaction in your UPI application before confirming an order or deposit.</p>';

  return sections;
}

/* DASHBOARD */

async function loadDashboard() {
  root.innerHTML = '<p class="muted">Loading your command center...</p>';

  try {
    adminData = await api("GET", "admin/all");
    var sections = buildSections(adminData);

    var tabs = [
      "overview", "orders", "archived", "bookings",
      "deposits", "customers", "products", "payments"
    ];

    var html =
      '<div class="panel-head">' +
        '<div><div class="eyebrow">NJ SHOPPING CART</div>' +
        '<h1>Owner Command Center</h1>' +
        '<p class="muted">Manage your store from one place.</p></div>' +
        '<span class="pill">● OWNER ACCESS ACTIVE</span>' +
      '</div><nav class="nav">';

    tabs.forEach(function(tab) {
      html += '<button data-tab="' + tab + '" class="' +
        (currentTab === tab ? "active" : "") + '">' +
        tab.charAt(0).toUpperCase() + tab.slice(1) +
        '</button>';
    });

    html += '<button id="logoutButton" class="logout">Logout ↗</button></nav>';
    html += '<section class="content">' +
      (sections[currentTab] || sections.overview) +
      '</section>';

    root.innerHTML = html;

    root.querySelectorAll("[data-tab]").forEach(function(button) {
      button.onclick = function() {
        currentTab = button.dataset.tab;
        loadDashboard();
      };
    });

    document.getElementById("logoutButton").onclick = async function() {
      try {
        await api("POST", "auth/logout", {});
        currentTab = "overview";
        notify("You have logged out.");
        showLogin();
      } catch (e) {
        notify(e.message);
      }
    };

        /* UPDATE CUSTOMER EMAIL */

    root.querySelectorAll("[data-email-customer]").forEach(function(button) {
      button.onclick = async function() {
        var id = button.dataset.emailCustomer;
        var email = prompt("Enter the customer's correct email address:");

        if (!email) return;
        email = email.trim().toLowerCase();

        if (!confirm("Send a verification code to " + email + "?")) return;

        button.disabled = true;

        try {
          await api("POST", "admin/customer-email/start", {
            id: id,
            email: email
          });

          var code = prompt("Enter the 6-digit verification code sent to " + email + ":");
          if (!code) {
            notify("Verification not completed. The email has not been changed.");
            button.disabled = false;
            return;
          }

          await api("POST", "admin/customer-email/verify", {
            id: id,
            code: code.trim()
          });

          notify("Customer email verified and updated.");
          currentTab = "customers";
          await loadDashboard();
        } catch (e) {
          notify(e.message);
          button.disabled = false;
        }
      };
    });
    
    /* ARCHIVE ORDER */

    root.querySelectorAll("[data-archive]").forEach(function(button) {
      button.onclick = async function() {
        var id = button.dataset.archive;

        if (!confirm("Archive this delivered order? It will remain in order history and can be restored.")) {
          return;
        }

        button.disabled = true;

        try {
          await api("POST", "admin/archive-order", {
            id: id,
            archived: true
          });

          notify("Order archived successfully.");
          currentTab = "archived";
          await loadDashboard();
        } catch (error) {
          notify(error.message);
          button.disabled = false;
        }
      };
    });

    /* RESTORE ORDER */

    root.querySelectorAll("[data-restore]").forEach(function(button) {
      button.onclick = async function() {
        var id = button.dataset.restore;

        if (!confirm("Restore this order to Active Orders?")) return;

        button.disabled = true;

        try {
          await api("POST", "admin/archive-order", {
            id: id,
            archived: false
          });

          notify("Order restored successfully.");
          currentTab = "orders";
          await loadDashboard();
        } catch (error) {
          notify(error.message);
          button.disabled = false;
        }
      };
    });

    /* PRODUCT ADDITION */

    var productForm = document.getElementById("productForm");

    if (productForm) {
      productForm.onsubmit = async function(event) {
        event.preventDefault();

        var product = Object.fromEntries(new FormData(event.target));
        product.price = Number(product.price);

        try {
          await api("POST", "admin/product", product);
          notify("Product added successfully!");
          await loadDashboard();
        } catch (e) {
          notify(e.message);
        }
      };
    }

    /* PRODUCT EDIT AND REMOVE */

    root.querySelectorAll("[data-product-edit]").forEach(function(button) {
      button.onclick = async function() {
        var id = Number(button.dataset.productEdit);
        var product = (adminData.products || []).find(function(p) {
          return Number(p.id) === id;
        });

        if (!product) return notify("Product not found.");

        var name = prompt("Product name:", product.name);
        if (name === null) return;

        var price = prompt("Product price:", product.price);
        if (price === null) return;

        var category = prompt("Product category:", product.category);
        if (category === null) return;

        var image = prompt("Product image URL (leave blank for no custom image):", product.image || "");
        if (image === null) return;

        try {
          await api("POST", "admin/product-update", {
            id: id,
            name: name.trim(),
            price: Number(price),
            category: category.trim(),
            image: image.trim()
          });

          notify("Product updated successfully!");
          await loadDashboard();
        } catch (error) {
          notify(error.message);
        }
      };
    });

    root.querySelectorAll("[data-product-archive]").forEach(function(button) {
      button.onclick = async function() {
        var id = Number(button.dataset.productArchive);

        if (!confirm("Remove this product from the store?")) return;

        try {
          await api("POST", "admin/product-archive", { id: id });

          notify("Product removed from store.");
          await loadDashboard();
        } catch (error) {
          notify(error.message);
        }
      };
    });

    /* TRACKING UPDATE */

    root.querySelectorAll(".trackingForm").forEach(function(form) {
      form.onsubmit = async function(event) {
        event.preventDefault();

        var values = Object.fromEntries(new FormData(form));
        values.id = form.dataset.orderId;

        var button = form.querySelector('button[type="submit"]');
        button.disabled = true;
        button.textContent = "SAVING...";

        try {
          await api("POST", "admin/tracking", values);
          notify("Delivery tracking updated successfully!");
          await loadDashboard();
        } catch (error) {
          notify(error.message);
          button.disabled = false;
          button.textContent = "SAVE TRACKING UPDATE";
        }
      };
    });

    /* CONFIRM / REJECT */

    root.querySelectorAll("[data-action]").forEach(function(button) {
      button.onclick = async function() {
        var parts = button.dataset.action.split("|");

        try {
          await api("POST", "admin/confirm", {
            type: parts[0],
            id: parts[1],
            ok: parts[2] === "1"
          });

          notify("Record updated.");
          await loadDashboard();
        } catch (e) {
          notify(e.message);
        }
      };
    });

  } catch (error) {
    root.innerHTML =
      '<div class="content"><h2>Dashboard error</h2>' +
      '<p class="muted">' + escapeHTML(error.message) + '</p>' +
      '<button class="primary" id="retryButton">TRY AGAIN</button></div>';

    document.getElementById("retryButton").onclick = loadDashboard;
  }
}

/* INITIALIZE */

showLogin();

api("GET", "me").then(function(result) {
  if (result.admin === true) {
    loadDashboard();
  }
}).catch(function(error) {
  console.error("Session check:", error);
});
