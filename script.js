
"use strict";

/* ---------- Product Data ---------- */
const products = [
  { id: 1, name: "Dot-grid Notebook", price: 120, category: "Paper", color: "#ffb703", art: "Aa" },
  { id: 2, name: "Pen Pack of 10", price: 100, category: "Writing", color: "#2ec4b6", art: "Pen" },
  { id: 3, name: "Desk Lamp", price: 350, category: "Desk", color: "#ff8fa3", art: "Lux" },
  { id: 4, name: "Sticky Notes", price: 100, category: "Paper", color: "#c3f0ca", art: "Note" },
  { id: 5, name: "Highlighter Set", price: 120, category: "Writing", color: "#ffd6a5", art: "Hi" },
  { id: 6, name: "Laptop Stand", price: 300, category: "Desk", color: "#a0c4ff", art: "Up" },
  { id: 7, name: "Cable Organiser", price: 150, category: "Desk", color: "#bdb2ff", art: "Tidy" },
  { id: 8, name: "Zip Pencil Case", price: 199, category: "Carry", color: "#ffc6ff", art: "Zip" },
  { id: 9, name: "Canvas Tote Bag", price: 199, category: "Carry", color: "#fdffb6", art: "Tote" },
  { id: 10, name: "Weekly Planner", price: 150, category: "Paper", color: "#9bf6ff", art: "7d" }
];

/* ---------- Product Images ---------- */
/* Exact filenames uploaded to images/products/ */

const PRODUCT_IMAGES = {
  "Dot-grid Notebook": "dot-grid-notebook.JPG",
  "Gel Pen Pack": "gel-pen-pack.JPG",
  "Desk Lamp": "desk-lamp.JPG",
  "Sticky Notes": "sticky-notes.JPG",
  "Highlighter Set": "highlighter-set.JPG",
  "Laptop Stand": "laptop-stand.JPG",
  "Cable Organiser": "cable-organiser.JPG",
  "Zip Pencil Case": "zip-pencil-case.JPG",
  "Canvas Tote Bag": "canvas-tote-bag.JPG",
  "Weekly Planner": "weekly-planner.JPG"
};

function productImage(product) {
  // Use the image URL entered in the admin panel first.
  if (product && product.image) {
    return product.image;
  }

  // Otherwise use the existing local product image.
  const filename = PRODUCT_IMAGES[product && product.name];

  return filename ? "/images/products/" + filename : null;
}

/* ---------- Rules ---------- */
const RULES = {
  FREE_DELIVERY_AT: 0,
  DELIVERY_FEE: 0,
  COUPON: "STUDENT10",
  COUPON_PERCENT: 10
};

const KEYS = {
  CART: "njcart-cart",
  COUPON: "njcart-coupon"
};

/* ---------- State ---------- */
let cart = loadCart();
let couponOn = load(KEYS.COUPON) === "1";
let category = "All";
let query = "";
let sortBy = "featured";

/* ---------- Helpers ---------- */
const $ = id => document.getElementById(id);

const money = n => n.toLocaleString("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0
});

const byId = id => products.find(p => p.id === Number(id));

function load(k) {
  try {
    return localStorage.getItem(k);
  } catch (e) {
    return null;
  }
}

function store(k, v) {
  try {
    localStorage.setItem(k, v);
  } catch (e) {}
}

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

function loadCart() {
  const clean = {};

  try {
    const raw = JSON.parse(load(KEYS.CART) || "{}");

    Object.keys(raw).forEach(id => {
      const q = Number(raw[id]);

      if (byId(id) && Number.isInteger(q) && q > 0) {
        clean[id] = Math.min(q, 99);
      }
    });
  } catch (e) {}

  return clean;
}
let toastTimer = null;
function toast(msg) {
  const t = $("toast");
  const dialog = $("dlg");

  if (dialog && dialog.open) {
    dialog.appendChild(t);
  } else if (t.parentElement !== document.body) {
    document.body.appendChild(t);
  }

  t.textContent = msg;
  t.classList.add("show");

  clearTimeout(toastTimer);

  toastTimer = setTimeout(() => {
    t.classList.remove("show");
  }, 3500);
}

/* ---------- Cart Logic ---------- */
function addToCart(id) {
  cart[id] = Math.min((cart[id] || 0) + 1, 99);
  save();
  toast(byId(id).name + " added to cart");
}

function changeQuantity(id, delta) {
  cart[id] = (cart[id] || 0) + delta;

  if (cart[id] <= 0) {
    delete cart[id];
  }

  save();
}

function removeItem(id) {
  delete cart[id];
  save();
}

function clearCart() {
  cart = {};
  couponOn = false;
  store(KEYS.COUPON, "0");
  save();
}

function itemCount() {
  return Object.values(cart).reduce((s, q) => s + q, 0);
}

function totals() {
  const subtotal = Object.keys(cart).reduce(
    (sum, id) => sum + byId(id).price * cart[id],
    0
  );

  const discount = couponOn
    ? Math.round(subtotal * RULES.COUPON_PERCENT / 100)
    : 0;

  const delivery =
    subtotal > 0 && subtotal < RULES.FREE_DELIVERY_AT
      ? RULES.DELIVERY_FEE
      : 0;

  return {
    subtotal,
    discount,
    delivery,
    total: subtotal - discount + delivery
  };
}

function save() {
  store(KEYS.CART, JSON.stringify(cart));
  renderCart();
}

/* ---------- Catalogue Filtering ---------- */
function visibleProducts() {
  let list = products.filter(p =>
    (category === "All" || p.category === category) &&
    p.name.toLowerCase().includes(query.toLowerCase())
  );

  if (sortBy === "low") {
    list = [...list].sort((a, b) => a.price - b.price);
  }

  if (sortBy === "high") {
    list = [...list].sort((a, b) => b.price - a.price);
  }

  return list;
}

/* ---------- Category Buttons ---------- */
function renderChips() {
  const box = $("chips");
  box.replaceChildren();

  ["All", ...new Set(products.map(p => p.category))].forEach(c => {
    const b = el("button", "chip", c);

    b.type = "button";
    b.dataset.cat = c;
    b.setAttribute("aria-pressed", String(c === category));

    box.append(b);
  });
}

/* ---------- Product Catalogue with Individual Images ---------- */
function renderCatalogue() {
  const grid = $("grid");
  const list = visibleProducts();

  grid.replaceChildren();
  $("empty").hidden = list.length > 0;

  list.forEach(p => {
    const card = el("article", "card");

    /* Product image container */
    const art = el("div", "art");

    art.style.background = "#ffffff";
    art.style.overflow = "hidden";
    art.style.position = "relative";

    /* Get the correct image */
   const imagePath = productImage(p);
    if (imagePath) {
      const img = el("img");

      img.src = imagePath;
      img.alt = p.name;
      img.loading = "lazy";
      img.decoding = "async";

      /* Professional image fitting */
      img.style.width = "100%";
      img.style.height = "100%";
      img.style.objectFit = "contain";
      img.style.padding = "6px";
      img.style.display = "block";

      /* Fallback if an image cannot load */
      img.onerror = function () {
        art.replaceChildren();
        art.textContent = p.art;
        art.style.background = p.color;
        art.style.fontSize = "3rem";
        art.style.fontWeight = "800";
        art.style.display = "grid";
        art.style.placeItems = "center";
      };

      art.append(img);
    } else {
      art.textContent = p.art;
      art.style.background = p.color;
    }

    /* Product information */
    const info = el("div", "info");

    const add = el("button", "add", "Add to cart");

    add.type = "button";
    add.dataset.act = "add";
    add.dataset.id = p.id;

    add.setAttribute(
      "aria-label",
      "Add " + p.name + " to cart"
    );

    info.append(
      el("span", "cat", p.category),
      el("h3", "name", p.name),
      el("span", "price", money(p.price)),
      add
    );

    card.append(art, info);
    grid.append(card);
  });
}

/* ---------- Cart Summary ---------- */
function sumRows(dl, t) {
  dl.replaceChildren();

  const row = (label, value, cls) => {
    const d = el("div", cls);

    d.append(
      el("dt", "", label),
      el("dd", "", value)
    );

    dl.append(d);
  };

  row("Subtotal", money(t.subtotal));

  if (t.discount) {
    row(
      "Coupon " + RULES.COUPON + " (" + RULES.COUPON_PERCENT + "%)",
      "-" + money(t.discount),
      "save"
    );
  }

  row("Delivery", t.delivery ? money(t.delivery) : "Free");
  row("Total", money(t.total), "grand");
}

/* ---------- Cart Display ---------- */
function renderCart() {
  const ids = Object.keys(cart);
  const empty = ids.length === 0;
  const t = totals();

  $("count").textContent = itemCount();

  $("cart-empty").hidden = !empty;
  $("cart-body").hidden = empty;

  $("checkout").disabled = empty;
  $("clear").hidden = empty;

  const rows = $("rows");
  rows.replaceChildren();

  ids.forEach(id => {
    const p = byId(id);

    const tr = el("tr");
    const tdName = el("td");
    const tdQty = el("td");

    const tdTot = el(
      "td",
      "t",
      money(p.price * cart[id])
    );

    const rm = el("button", "rm", "Remove");

    rm.type = "button";
    rm.dataset.act = "rm";
    rm.dataset.id = id;

    tdName.append(
      el("div", "", p.name),
      el("small", "", money(p.price) + " each"),
      rm
    );

    const q = el("div", "qty");

    const minus = el("button", "", "−");
    const plus = el("button", "", "+");

    minus.type = "button";
    plus.type = "button";

    minus.dataset.act = "dec";
    plus.dataset.act = "inc";

    minus.dataset.id = id;
    plus.dataset.id = id;

    minus.setAttribute("aria-label", "Decrease " + p.name);
    plus.setAttribute("aria-label", "Increase " + p.name);

    q.append(
      minus,
      el("span", "", cart[id]),
      plus
    );

    tdQty.append(q);

    tr.append(tdName, tdQty, tdTot);
    rows.append(tr);
  });

  sumRows($("sum"), t);

  const need = RULES.FREE_DELIVERY_AT - t.subtotal;

  if (!$("coupon-msg").dataset.keep) {
    $("coupon-msg").textContent = couponOn
      ? "Coupon applied."
      : (
          t.subtotal > 0 && need > 0
            ? "Add " + money(need) + " more for free delivery."
            : ""
        );
  }
}

/* ---------- Checkout Preview ---------- */
function openCheckout() {
  const t = totals();
  const table = $("modal-table");

  table.replaceChildren();

  Object.keys(cart).forEach(id => {
    const p = byId(id);
    const tr = el("tr");

    tr.append(
      el("td", "", p.name + " × " + cart[id]),
      el("td", "t", money(p.price * cart[id]))
    );

    table.append(tr);
  });

  sumRows($("modal-sum"), t);
  $("modal").showModal();
}

/* ---------- Events ---------- */
document.addEventListener("click", e => {
  const b = e.target.closest("[data-act]");

  if (b) {
    const id = b.dataset.id;

    if (b.dataset.act === "add") addToCart(id);
    if (b.dataset.act === "inc") changeQuantity(id, 1);
    if (b.dataset.act === "dec") changeQuantity(id, -1);
    if (b.dataset.act === "rm") removeItem(id);

    return;
  }

  const chip = e.target.closest("[data-cat]");

  if (chip) {
    category = chip.dataset.cat;
    renderChips();
    renderCatalogue();
  }
});

$("search").addEventListener("input", e => {
  query = e.target.value.trim();
  renderCatalogue();
});

$("sort").addEventListener("change", e => {
  sortBy = e.target.value;
  renderCatalogue();
});

$("cart-toggle").addEventListener("click", () => {
  document.body.classList.add("cart-open");
});

$("cart-close").addEventListener("click", () => {
  document.body.classList.remove("cart-open");
});

document.addEventListener("keydown", e => {
  if (e.key === "Escape") {
    document.body.classList.remove("cart-open");
  }
});

$("clear").addEventListener("click", clearCart);

$("coupon").addEventListener("submit", e => {
  e.preventDefault();

  const code = $("code").value.trim().toUpperCase();
  const msg = $("coupon-msg");

  msg.dataset.keep = "1";

  if (!code) {
    msg.textContent = "Type a coupon code first.";
  } else if (code === RULES.COUPON) {
    couponOn = true;
    store(KEYS.COUPON, "1");
    msg.textContent = "Coupon applied: 10% off.";
  } else {
    msg.textContent = "That code is not valid.";
  }

  renderCart();

  delete msg.dataset.keep;
  $("code").value = "";
});

$("checkout").addEventListener("click", () => {
  document.body.classList.remove("cart-open");
  openCheckout();
});

$("modal-back").addEventListener("click", () => {
  $("modal").close();
});

$("modal-place").addEventListener("click", () => {
  $("modal").close();
  clearCart();
  toast("Demo order placed. No payment was taken.");
});

/* ---------- Start ---------- */
renderChips();
renderCatalogue();
renderCart();
