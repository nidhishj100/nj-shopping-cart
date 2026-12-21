// NJ SHOPPING CART - SECURE BACKEND
// Existing customer IDs and records are preserved.
// Customer-facing User ID = customer name.
// Internal account ID remains USR-... for secure database linking.

"use strict";

const crypto = require("crypto");
const { neon } = require("@neondatabase/serverless");

const sql = neon(process.env.DATABASE_URL || process.env.POSTGRES_URL);
const q = (text, params = []) => sql.query(text, params);

const {
  SESSION_SECRET: SECRET,
  ADMIN_USER,
  ADMIN_PASSWORD
} = process.env;

const UPI = process.env.UPI_ID || "nidhishj100@oksbi";
const SHOP = "NJ Shopping Cart";

const E = (code, message) => Object.assign(new Error(message), { code });
const rid = prefix =>
  prefix + crypto.randomBytes(4).toString("hex").toUpperCase();

const SEED = [
  [1, "Dot-grid Notebook", 120, "Paper", "#ffb703", "Aa"],
  [2, "Gel Pen Pack", 80, "Writing", "#2ec4b6", "Pen"],
  [3, "Desk Lamp", 650, "Desk", "#ff8fa3", "Lux"],
  [4, "Sticky Notes", 60, "Paper", "#c3f0ca", "Note"],
  [5, "Highlighter Set", 150, "Writing", "#ffd6a5", "Hi"],
  [6, "Laptop Stand", 899, "Desk", "#a0c4ff", "Up"],
  [7, "Cable Organiser", 199, "Desk", "#bdb2ff", "Tidy"],
  [8, "Zip Pencil Case", 249, "Carry", "#ffc6ff", "Zip"],
  [9, "Canvas Tote Bag", 349, "Carry", "#fdffb6", "Tote"],
  [10, "Weekly Planner", 299, "Paper", "#9bf6ff", "7d"]
];

const DELIVERY_STATUSES = [
  "Order placed",
  "Payment verified",
  "Processing",
  "Shipped",
  "Out for delivery",
  "Delivered"
];

let ready;

const init = () => ready ??= (async () => {
  const statements = [
    `create table if not exists users(
      id text primary key,
      name text,
      phone text,
      pw text,
      wallet int not null default 0 check(wallet>=0),
      created timestamptz default now()
    )`,

    `create table if not exists products(
      id int primary key,
      name text,
      price int check(price>0),
      category text,
      color text,
      art text
    )`,

    `create table if not exists orders(
      id text primary key,
      user_id text,
      items jsonb,
      subtotal int,
      discount int,
      delivery int,
      total int,
      method text,
      utr text,
      status text,
      created timestamptz default now()
    )`,

    `alter table orders
      add column if not exists delivery_status text default 'Order placed'`,

    `alter table orders
      add column if not exists courier text`,

    `alter table orders
      add column if not exists tracking_number text`,

    `alter table orders
      add column if not exists tracking_url text`,

    `alter table orders
      add column if not exists estimated_delivery date`,

    `create table if not exists order_tracking(
      id bigserial primary key,
      order_id text not null,
      status text not null,
      note text,
      created timestamptz default now()
    )`,

    `create index if not exists order_tracking_order_idx
      on order_tracking(order_id, created)`,

    `create table if not exists bookings(
      id text primary key,
      user_id text,
      name text,
      service text,
      date text,
      slot text,
      notes text,
      private bool,
      status text default 'pending',
      created timestamptz default now()
    )`,

    `create table if not exists deposits(
      id text primary key,
      user_id text,
      amount int check(amount>0),
      utr text,
      status text default 'pending',
      created timestamptz default now()
    )`,

    `create table if not exists tries(
      k text primary key,
      n int,
      until timestamptz
    )`,

    `create unique index if not exists o_utr
      on orders(utr) where utr is not null`,

    `create unique index if not exists d_utr
      on deposits(utr)`,

    `update orders
      set delivery_status='Order placed'
      where delivery_status is null`,

    `insert into order_tracking(order_id,status,note)
      select o.id, coalesce(o.delivery_status,'Order placed'),
      'Tracking history initialized'
      from orders o
      where not exists(
        select 1 from order_tracking t where t.order_id=o.id
      )`
  ];

  for (const statement of statements) {
    await q(statement);
  }

  for (const product of SEED) {
    await q(
      `insert into products values($1,$2,$3,$4,$5,$6)
       on conflict do nothing`,
      product
    );
  }
})();

// SECURITY HELPERS

const mac = value =>
  crypto.createHmac("sha256", SECRET)
    .update(value)
    .digest("base64url");

const sign = value => {
  const body = Buffer.from(JSON.stringify(value)).toString("base64url");
  return body + "." + mac(body);
};

const verify = token => {
  try {
    const [body, signature] = token.split(".");
    if (!body || !signature) return null;

    const expected = Buffer.from(mac(body));
    const received = Buffer.from(signature);

    if (
      expected.length !== received.length ||
      !crypto.timingSafeEqual(expected, received)
    ) return null;

    const data = JSON.parse(
      Buffer.from(body, "base64url").toString()
    );

    return data.exp > Date.now() ? data : null;
  } catch {
    return null;
  }
};

const hash = password => {
  const salt = crypto.randomBytes(16).toString("hex");
  return salt + ":" +
    crypto.scryptSync(password, salt, 64).toString("hex");
};

const same = (a, b) =>
  crypto.timingSafeEqual(
    crypto.createHash("sha256").update(String(a)).digest(),
    crypto.createHash("sha256").update(String(b)).digest()
  );

const check = (password, stored) => {
  try {
    const [salt, key] = stored.split(":");
    if (!salt || !key) return false;

    return crypto.timingSafeEqual(
      crypto.scryptSync(password, salt, 64),
      Buffer.from(key, "hex")
    );
  } catch {
    return false;
  }
};

const cookie = (name, value, seconds) =>
  `${name}=${value}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${seconds}`;

const str = (value, max, min = 1) => {
  if (
    typeof value !== "string" ||
    value.trim().length < min ||
    value.length > max
  ) throw E(400, "Invalid input");

  return value.trim();
};

const optionalText = (value, max) =>
  String(value || "").trim().slice(0, max) || null;

const UTR = value => {
  if (!/^\d{12}$/.test(String(value))) {
    throw E(400, "UTR must be 12 digits");
  }
  return String(value);
};

async function limit(key) {
  const rows = await q(
    "select n,until from tries where k=$1",
    [key]
  );

  const row = rows[0];

  if (
    row &&
    row.n >= 5 &&
    new Date(row.until) > new Date()
  ) {
    throw E(429, "Too many attempts. Try again in 15 minutes.");
  }
}

const fail = key => q(
  `insert into tries values($1,1,now()+interval '15 minutes')
   on conflict(k) do update
   set n=case
     when tries.until<now() then 1
     else tries.n+1
   end,
   until=now()+interval '15 minutes'`,
  [key]
);

module.exports = async (req, res) => {
  const send = (code, data, headers = []) => {
    if (headers.length) res.setHeader("Set-Cookie", headers);
    res.status(code).json(data);
  };

  try {
    if (!SECRET || SECRET.length < 32) {
      throw E(500, "Server not configured");
    }

    await init();

    const url = new URL(req.url, "http://localhost");
    const route = "/" + (
      url.searchParams.get("route") ||
      url.pathname.replace(/^\/api\/?/, "")
    );

    const method = req.method;
    const body =
      req.body && typeof req.body === "object"
        ? req.body
        : {};

    if (
      method !== "GET" &&
      req.headers.origin &&
      new URL(req.headers.origin).host !== req.headers.host
    ) {
      throw E(403, "Bad origin");
    }

    const cookies = Object.fromEntries(
      (req.headers.cookie || "")
        .split(";")
        .map(item => item.trim().split("="))
        .filter(item => item[0])
    );

    const session = verify(cookies.sess);
    const isAdmin = verify(cookies.adm)?.role === "admin";

    const me = () => {
      if (!session) throw E(401, "Please login first");
      return session.sub;
    };

    const admin = () => {
      if (!isAdmin) throw E(403, "Owner only");
    };

    const ip = (req.headers["x-forwarded-for"] || "")
      .split(",")[0]
      .trim();

    const R = method + " " + route.replace(/\/$/, "");

    // PUBLIC STORE DATA

    if (R === "GET /products") {
      return send(200, await q("select * from products order by id"));
    }

    if (R === "GET /config") {
      return send(200, { shop: SHOP, upi: UPI });
    }

    // CUSTOMER SESSION

    if (R === "GET /me") {
      if (!session) return send(200, { admin: isAdmin });

      const rows = await q(
        "select id,name,wallet from users where id=$1",
        [session.sub]
      );

      const user = rows[0];

      if (!user) return send(200, { admin: isAdmin });

      return send(200, {
        id: user.name,
        name: user.name,
        wallet: user.wallet,
        admin: isAdmin
      });
    }

    // REGISTER

    if (R === "POST /auth/register") {
      const name = str(body.name, 60);
      const phone = str(body.phone, 10, 10);
      const password = str(body.password, 100, 8);

      if (!/^\d{10}$/.test(phone)) {
        throw E(400, "Phone must be 10 digits");
      }

      const id = rid("USR-");

      await q(
        `insert into users(id,name,phone,pw)
         values($1,$2,$3,$4)`,
        [id, name, phone, hash(password)]
      );

      return send(
        200,
        { id: name, name },
        [cookie(
          "sess",
          sign({ sub: id, exp: Date.now() + 6048e5 }),
          604800
        )]
      );
    }

    // LOGIN
    // New login: name + phone + password.
    // Old USR-... login is still supported for existing customers.

    if (R === "POST /auth/login") {
      const password = String(body.password || "");
      let user = null;
      let loginKey = "";

      if (body.name && body.phone) {
        const name = str(body.name, 60);
        const phone = str(body.phone, 10, 10);

        if (!/^\d{10}$/.test(phone)) {
          throw E(400, "Phone must be 10 digits");
        }

        loginKey = ip + ":" + name.toLowerCase() + ":" + phone;

        await limit(loginKey);

        const matches = await q(
          `select id,name,pw
           from users
           where lower(name)=lower($1) and phone=$2
           order by created desc`,
          [name, phone]
        );

        user = matches.find(row => check(password, row.pw)) || null;

      } else if (body.id) {
        const id = String(body.id).trim().toUpperCase().slice(0, 30);

        loginKey = ip + ":" + id;

        await limit(loginKey);

        const matches = await q(
          "select id,name,pw from users where id=$1",
          [id]
        );

        if (matches[0] && check(password, matches[0].pw)) {
          user = matches[0];
        }
      } else {
        throw E(400, "Enter your name and phone number");
      }

      if (!user) {
        await fail(loginKey);
        throw E(401, "Incorrect name, phone number or password");
      }

      await q("delete from tries where k=$1", [loginKey]);

      return send(
        200,
        { id: user.name, name: user.name },
        [cookie(
          "sess",
          sign({ sub: user.id, exp: Date.now() + 6048e5 }),
          604800
        )]
      );
    }

    if (R === "POST /auth/logout") {
      return send(200, {}, [
        cookie("sess", "", 0),
        cookie("adm", "", 0)
      ]);
    }

    // OWNER LOGIN

    if (R === "POST /admin/login") {
      const key = ip + ":admin";

      await limit(key);

      if (
        !ADMIN_USER ||
        !ADMIN_PASSWORD ||
        !(same(body.username, ADMIN_USER) & same(body.password, ADMIN_PASSWORD))
      ) {
        await fail(key);
        throw E(401, "Wrong owner credentials");
      }

      await q("delete from tries where k=$1", [key]);

      return send(
        200,
        {},
        [cookie(
          "adm",
          sign({ role: "admin", exp: Date.now() + 72e5 }),
          7200
        )]
      );
    }

    // CREATE ORDER

    if (R === "POST /orders") {
      const userId = me();
      const ids = Object.keys(body.items || {}).map(Number);

      if (!ids.length || ids.length > 50) {
        throw E(400, "Cart is empty");
      }

      const rows = await q(
        "select id,price from products where id=any($1)",
        [ids]
      );

      let subtotal = 0;

      for (const id of ids) {
        const product = rows.find(row => row.id === id);
        const quantity = Number(body.items[id]);

        if (
          !product ||
          !Number.isInteger(quantity) ||
          quantity < 1 ||
          quantity > 99
        ) {
          throw E(400, "Invalid cart");
        }

        subtotal += product.price * quantity;
      }

      const discount = body.coupon
        ? Math.round(subtotal * 0.1)
        : 0;

      const delivery = subtotal < 500 ? 40 : 0;
      const total = subtotal - discount + delivery;
      const orderId = rid("ORD-");
      const items = JSON.stringify(body.items);

      if (body.method === "wallet") {
        const result = await q(
          `with w as (
            update users
            set wallet=wallet-$3
            where id=$2 and wallet>=$3
            returning id
          )
          insert into orders(
            id,user_id,items,subtotal,discount,delivery,total,
            method,status,delivery_status
          )
          select $1,$2,$4::jsonb,$5,$6,$7,$3,
            'wallet','paid','Payment verified'
          from w
          returning id`,
          [
            orderId,
            userId,
            total,
            items,
            subtotal,
            discount,
            delivery
          ]
        );

        if (!result.length) {
          throw E(400, "Not enough deposit balance");
        }

        await q(
          `insert into order_tracking(order_id,status,note)
           values($1,$2,$3)`,
          [orderId, "Payment verified", "Paid using store deposit balance"]
        );

        return send(200, { id: orderId, total });
      }

      await q(
        `insert into orders(
          id,user_id,items,subtotal,discount,delivery,total,
          method,status,delivery_status
        )
        values($1,$2,$3::jsonb,$4,$5,$6,$7,'upi','pending','Order placed')`,
        [
          orderId,
          userId,
          items,
          subtotal,
          discount,
          delivery,
          total
        ]
      );

      await q(
        `insert into order_tracking(order_id,status,note)
         values($1,$2,$3)`,
        [orderId, "Order placed", "Your order has been received"]
      );

      return send(200, { id: orderId, total });
    }

    // CUSTOMER SUBMITS UPI PAYMENT REFERENCE

    if (R === "POST /orders/utr") {
      const result = await q(
        `update orders
         set utr=$1
         where id=$2 and user_id=$3
         and status='pending' and utr is null
         returning id`,
        [UTR(body.utr), str(body.id, 20), me()]
      ).catch(error => {
        if (error.code === "23505") {
          throw E(409, "This UTR was already used");
        }
        throw error;
      });

      if (!result.length) throw E(404, "Order not found");

      return send(200, {});
    }

    // CUSTOMER ORDERS + PRIVATE TRACKING TIMELINE

    if (R === "GET /orders") {
      const orders = await q(
        `select
          o.id,o.total,o.method,o.status,o.created,
          o.delivery_status,o.courier,o.tracking_number,
          o.tracking_url,o.estimated_delivery,
          coalesce((
            select json_agg(
              json_build_object(
                'status',t.status,
                'note',t.note,
                'created',t.created
              )
              order by t.created asc
            )
            from order_tracking t
            where t.order_id=o.id
          ),'[]'::json) as tracking_events
        from orders o
        where o.user_id=$1
        order by o.created desc
        limit 50`,
        [me()]
      );

      return send(200, orders);
    }

    // BOOKINGS

    if (R === "POST /bookings") {
      const userId = me();
      const date = str(body.date, 10, 10);

      const services = [
        "Bulk printing",
        "Binding / lamination",
        "Custom stationery order",
        "Store pickup slot"
      ];

      const slots = [
        "10:00-12:00",
        "12:00-14:00",
        "16:00-18:00"
      ];

      if (
        !/^\d{4}-\d\d-\d\d$/.test(date) ||
        date < new Date().toISOString().slice(0, 10)
      ) {
        throw E(400, "Pick a valid future date");
      }

      if (
        !services.includes(body.service) ||
        !slots.includes(body.slot)
      ) {
        throw E(400, "Invalid input");
      }

      await q(
        `insert into bookings(
          id,user_id,name,service,date,slot,notes,private
        )
        values($1,$2,$3,$4,$5,$6,$7,$8)`,
        [
          rid("BK-"),
          userId,
          str(body.name, 60),
          body.service,
          date,
          body.slot,
          String(body.notes || "").slice(0, 300),
          !!body.private
        ]
      );

      return send(200, {});
    }

    if (R === "GET /bookings") {
      return send(
        200,
        await q(
          `select id,service,date,slot,private,status
           from bookings
           where user_id=$1
           order by created desc
           limit 50`,
          [me()]
        )
      );
    }

    // DEPOSITS

    if (R === "POST /deposits") {
      const amount = Number(body.amount);

      if (
        !Number.isInteger(amount) ||
        amount < 10 ||
        amount > 50000
      ) {
        throw E(400, "Amount must be ₹10 to ₹50,000");
      }

      await q(
        `insert into deposits(id,user_id,amount,utr)
         values($1,$2,$3,$4)`,
        [rid("DEP-"), me(), amount, UTR(body.utr)]
      ).catch(error => {
        if (error.code === "23505") {
          throw E(409, "This UTR was already used");
        }
        throw error;
      });

      return send(200, {});
    }

    if (R === "GET /deposits") {
      return send(
        200,
        await q(
          `select id,amount,status,created
           from deposits
           where user_id=$1
           order by created desc
           limit 50`,
          [me()]
        )
      );
    }

    // OWNER DASHBOARD DATA

    if (R === "GET /admin/all") {
      admin();

      const [orders, bookings, deposits, users, products] =
        await Promise.all([
          q(
            `select
              o.id,o.user_id,u.name as customer_name,
              o.total,o.method,o.utr,o.status,o.created,
              o.delivery_status,o.courier,o.tracking_number,
              o.tracking_url,o.estimated_delivery,
              coalesce((
                select json_agg(
                  json_build_object(
                    'status',t.status,
                    'note',t.note,
                    'created',t.created
                  )
                  order by t.created asc
                )
                from order_tracking t
                where t.order_id=o.id
              ),'[]'::json) as tracking_events
            from orders o
            left join users u on u.id=o.user_id
            order by o.created desc
            limit 200`
          ),

          q(
            `select id,user_id,name,service,date,slot,
              notes,private,status
             from bookings
             order by created desc
             limit 200`
          ),

          q("select * from deposits order by created desc limit 200"),

          q(
            `select id,name,phone,wallet
             from users
             order by created desc
             limit 200`
          ),

          q("select * from products order by id")
        ]);

      return send(200, {
        orders,
        bookings,
        deposits,
        users,
        products,
        upi: UPI
      });
    }

    // OWNER CONFIRMS OR REJECTS PAYMENT / BOOKINGS

    if (R === "POST /admin/confirm") {
      admin();

      const type = [
        "orders",
        "bookings",
        "deposits"
      ].includes(body.type)
        ? body.type
        : null;

      const id = str(body.id, 20);

      if (!type) throw E(400, "Invalid type");

      let result;

      if (type === "deposits" && body.ok) {
        result = await q(
          `with d as (
            update deposits
            set status='credited'
            where id=$1 and status='pending'
            returning user_id,amount
          )
          update users
          set wallet=users.wallet+d.amount
          from d
          where users.id=d.user_id
          returning users.id`,
          [id]
        );
      } else {
        const nextStatus = body.ok
          ? {
              orders: "paid",
              bookings: "confirmed"
            }[type]
          : "rejected";

        result = await q(
          `update ${type}
           set status=$2
           where id=$1 and status='pending'
           returning id`,
          [id, nextStatus]
        );
      }

      if (!result.length) {
        throw E(409, "Already processed");
      }

      return send(200, {});
    }

    // OWNER UPDATES ORDER DELIVERY TRACKING

    if (R === "POST /admin/tracking") {
      admin();

      const id = str(body.id, 30);
      const status = str(body.delivery_status, 40);

      if (!DELIVERY_STATUSES.includes(status)) {
        throw E(400, "Invalid delivery status");
      }

      const courier = optionalText(body.courier, 100);
      const trackingNumber = optionalText(body.tracking_number, 100);
      const trackingUrl = optionalText(body.tracking_url, 500);
      const estimated = optionalText(body.estimated_delivery, 10);
      const note = optionalText(body.note, 300);

      if (trackingUrl) {
        try {
          const parsed = new URL(trackingUrl);
          if (!["http:", "https:"].includes(parsed.protocol)) {
            throw new Error("Invalid protocol");
          }
        } catch {
          throw E(400, "Tracking link must be a valid HTTP or HTTPS URL");
        }
      }

      if (estimated && !/^\d{4}-\d{2}-\d{2}$/.test(estimated)) {
        throw E(400, "Estimated delivery date must be YYYY-MM-DD");
      }

      const updated = await q(
        `update orders
         set delivery_status=$2,
             courier=$3,
             tracking_number=$4,
             tracking_url=$5,
             estimated_delivery=$6::date
         where id=$1
         returning id`,
        [
          id,
          status,
          courier,
          trackingNumber,
          trackingUrl,
          estimated
        ]
      );

      if (!updated.length) {
        throw E(404, "Order not found");
      }

      await q(
        `insert into order_tracking(order_id,status,note)
         values($1,$2,$3)`,
        [
          id,
          status,
          note || "Order tracking updated by the store"
        ]
      );

      return send(200, { success: true });
    }

    // ADD PRODUCT

    if (R === "POST /admin/product") {
      admin();

      const price = Number(body.price);

      if (!Number.isInteger(price) || price < 1) {
        throw E(400, "Bad price");
      }

      await q(
        `insert into products
         select coalesce(max(id),0)+1,$1,$2,$3,$4,$5
         from products`,
        [
          str(body.name, 60),
          price,
          str(body.category, 30),
          /^#[0-9a-f]{6}$/i.test(body.color)
            ? body.color
            : "#ffb703",
          str(body.art || "New", 8)
        ]
      );

      return send(200, {});
    }

    throw E(404, "Not found");

  } catch (error) {
    if (!error.code) console.error(error);

    send(
      error.code || 500,
      {
        error: error.code
          ? error.message
          : "Server error"
      }
    );
  }
};
