
"use strict";

/* NJ SHOPPING CART — SECURE BACKEND */

const crypto = require("crypto");
const nodemailer = require("nodemailer");
const { neon } = require("@neondatabase/serverless");

const sql = neon(process.env.DATABASE_URL || process.env.POSTGRES_URL);
const q = (text, params = []) => sql.query(text, params);

const {
  SESSION_SECRET: SECRET,
  ADMIN_USER,
  ADMIN_PASSWORD,
  MAIL_USER,
  MAIL_APP_PASSWORD,
  MAIL_FROM,
  RAZORPAY_KEY_ID,
  RAZORPAY_KEY_SECRET
} = process.env;

const UPI = process.env.UPI_ID || "nidhishj100@oksbi";
const SHOP = "NJ Shopping Cart";

const E = (code, message) =>
  Object.assign(new Error(message), { code });

const rid = prefix =>
  prefix + crypto.randomBytes(4).toString("hex").toUpperCase();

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
    `alter table users add column if not exists email text`,
    `alter table users add column if not exists email_verified boolean not null default false`,
    `alter table users add column if not exists pending_email text`,
    `alter table users add column if not exists email_code_hash text`,
    `alter table users add column if not exists email_code_expires timestamptz`,
    `alter table users add column if not exists email_code_sent timestamptz`,
    `alter table users add column if not exists email_code_attempts int not null default 0`,
    `create unique index if not exists users_email_unique on users(lower(email)) where email is not null`,
    `create table if not exists products(
      id int primary key,name text,price int check(price>0),
      category text,color text,art text
    )`,
    `alter table products add column if not exists image text`,
`alter table products add column if not exists archived boolean not null default false`,
    `create table if not exists orders(
      id text primary key,user_id text,items jsonb,subtotal int,
      discount int,delivery int,total int,method text,utr text,
      status text,created timestamptz default now()
    )`,
    `alter table orders add column if not exists delivery_status text default 'Order placed'`,
    `alter table orders add column if not exists courier text`,
    `alter table orders add column if not exists tracking_number text`,
    `alter table orders add column if not exists tracking_url text`,
    `alter table orders add column if not exists estimated_delivery date`,
    `alter table orders add column if not exists archived boolean not null default false`,
    `alter table orders add column if not exists razorpay_order_id text`,
`alter table orders add column if not exists razorpay_payment_id text`,
    `alter table orders add column if not exists confirmation_email_sent boolean not null default false`,
    `create table if not exists order_tracking(
      id bigserial primary key,order_id text not null,
      status text not null,note text,created timestamptz default now()
    )`,
    `create index if not exists order_tracking_order_idx on order_tracking(order_id,created)`,
    `create table if not exists bookings(
      id text primary key,user_id text,name text,service text,
      date text,slot text,notes text,private bool,
      status text default 'pending',created timestamptz default now()
    )`,
    `create table if not exists deposits(
      id text primary key,user_id text,amount int check(amount>0),
      utr text,status text default 'pending',created timestamptz default now()
    )`,
    `create table if not exists tries(k text primary key,n int,until timestamptz)`,
    `create unique index if not exists o_utr on orders(utr) where utr is not null`,
    `create unique index if not exists d_utr on deposits(utr)`,
    `update orders set delivery_status='Order placed' where delivery_status is null`,
    `insert into order_tracking(order_id,status,note)
      select o.id,coalesce(o.delivery_status,'Order placed'),
      'Tracking history initialized' from orders o
      where not exists(select 1 from order_tracking t where t.order_id=o.id)`
  ];

  for (const statement of statements) await q(statement);

  const seed = [
    [1,"Dot-grid Notebook",120,"Paper","#ffb703","Aa"],
    [2,"Gel Pen Pack",80,"Writing","#2ec4b6","Pen"],
    [3,"Desk Lamp",650,"Desk","#ff8fa3","Lux"],
    [4,"Sticky Notes",60,"Paper","#c3f0ca","Note"],
    [5,"Highlighter Set",150,"Writing","#ffd6a5","Hi"],
    [6,"Laptop Stand",899,"Desk","#a0c4ff","Up"],
    [7,"Cable Organiser",199,"Desk","#bdb2ff","Tidy"],
    [8,"Zip Pencil Case",249,"Carry","#ffc6ff","Zip"],
    [9,"Canvas Tote Bag",349,"Carry","#fdffb6","Tote"],
    [10,"Weekly Planner",299,"Paper","#9bf6ff","7d"]
  ];

  for (const product of seed) {
    await q(
      `insert into products values($1,$2,$3,$4,$5,$6) on conflict do nothing`,
      product
    );
  }
})();

/* SECURITY */

const mac = value =>
  crypto.createHmac("sha256", SECRET).update(value).digest("base64url");

const sign = value => {
  const body = Buffer.from(JSON.stringify(value)).toString("base64url");
  return body + "." + mac(body);
};

const verify = token => {
  try {
    const [body, signature] = String(token || "").split(".");
    if (!body || !signature) return null;
    const a = Buffer.from(mac(body));
    const b = Buffer.from(signature);
    if (a.length !== b.length || !crypto.timingSafeEqual(a,b)) return null;
    const data = JSON.parse(Buffer.from(body,"base64url").toString());
    return data.exp > Date.now() ? data : null;
  } catch {
    return null;
  }
};

const hash = password => {
  const salt = crypto.randomBytes(16).toString("hex");
  return salt + ":" + crypto.scryptSync(password,salt,64).toString("hex");
};

const check = (password,stored) => {
  try {
    const [salt,key] = stored.split(":");
    if (!salt || !key) return false;
    return crypto.timingSafeEqual(
      crypto.scryptSync(password,salt,64),
      Buffer.from(key,"hex")
    );
  } catch {
    return false;
  }
};

const same = (a,b) =>
  crypto.timingSafeEqual(
    crypto.createHash("sha256").update(String(a)).digest(),
    crypto.createHash("sha256").update(String(b)).digest()
  );

const cookie = (name,value,seconds) =>
  `${name}=${value}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${seconds}`;

const str = (value,max,min=1) => {
  if (typeof value !== "string" || value.trim().length < min || value.length > max) {
    throw E(400,"Invalid input");
  }
  return value.trim();
};

const optionalText = (value,max) =>
  String(value || "").trim().slice(0,max) || null;

const UTR = value => {
  if (!/^\d{12}$/.test(String(value))) throw E(400,"UTR must be 12 digits");
  return String(value);
};

const validEmail = value => {
  const email = String(value || "").trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw E(400,"Enter a valid email address");
  }
  return email;
};

const codeHash = (userId,code) =>
  crypto.createHash("sha256").update(userId + ":" + code + ":" + SECRET).digest("hex");

async function limit(key) {
  const rows = await q("select n,until from tries where k=$1",[key]);
  const row = rows[0];
  if (row && row.n >= 5 && new Date(row.until) > new Date()) {
    throw E(429,"Too many attempts. Try again in 15 minutes.");
  }
}

const fail = key => q(
  `insert into tries values($1,1,now()+interval '15 minutes')
   on conflict(k) do update
   set n=case when tries.until<now() then 1 else tries.n+1 end,
   until=now()+interval '15 minutes'`,
  [key]
);

/* GMAIL */

async function sendVerification(email,code) {
  if (!MAIL_USER || !MAIL_APP_PASSWORD) {
    throw E(503,"Email service is not configured. Contact the store owner.");
  }

  const transporter = nodemailer.createTransport({
    service:"gmail",
    auth:{user:MAIL_USER,pass:MAIL_APP_PASSWORD}
  });

  await transporter.sendMail({
    from:MAIL_FROM || `${SHOP} <${MAIL_USER}>`,
    to:email,
    subject:"Your NJ Shopping Cart verification code",
    text:
      `Your NJ Shopping Cart verification code is ${code}.\n\n` +
      `This code expires in 10 minutes. Do not share it with anyone.`,
    html:`
      <div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:28px;color:#202033">
        <h2>NJ Shopping Cart</h2>
        <p>Use this code to verify your email address.</p>
        <div style="font-size:32px;font-weight:bold;letter-spacing:8px;padding:20px;background:#f2f2f7;border-radius:12px;text-align:center">${code}</div>
        <p>This code expires in <b>10 minutes</b>.</p>
        <p style="color:#777;font-size:12px">If you did not request this code, you can ignore this email.</p>
      </div>`
  });
}

/* NEW: ORDER TRACKING EMAIL */

async function sendTrackingUpdateEmail(email,data) {
  if (!MAIL_USER || !MAIL_APP_PASSWORD) {
    throw new Error("Gmail is not configured");
  }

  const safe = value => String(value || "").replace(/[&<>"']/g,char => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[char]));

  const trackingLink = data.tracking_url
    ? `<p><a href="${safe(data.tracking_url)}">Track your order</a></p>`
    : "";

  const transporter = nodemailer.createTransport({
    service:"gmail",
    auth:{user:MAIL_USER,pass:MAIL_APP_PASSWORD}
  });

  await transporter.sendMail({
    from:MAIL_FROM || `${SHOP} <${MAIL_USER}>`,
    to:email,
    subject:`Order ${data.order_id} — ${data.delivery_status}`,
    text:
      `Hello ${data.customer_name},\n\n` +
      `Your order ${data.order_id} has been updated.\n` +
      `Status: ${data.delivery_status}\n` +
      `Courier: ${data.courier || "Not provided"}\n` +
      `Tracking number: ${data.tracking_number || "Not provided"}\n` +
      `Estimated delivery: ${data.estimated_delivery || "Not provided"}\n` +
      `Note: ${data.note || "Your order tracking has been updated."}\n` +
      (data.tracking_url ? `Tracking link: ${data.tracking_url}\n` : "") +
      `\nThank you for shopping with NJ Shopping Cart.`,
    html:`
      <div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:28px;color:#202033">
        <h2>NJ Shopping Cart</h2>
        <p>Hello ${safe(data.customer_name)},</p>
        <p>Your order tracking has been updated.</p>
        <div style="background:#f2f2f7;padding:20px;border-radius:12px">
          <p><b>Order ID:</b> ${safe(data.order_id)}</p>
          <p><b>Status:</b> ${safe(data.delivery_status)}</p>
          <p><b>Courier:</b> ${safe(data.courier || "Not provided")}</p>
          <p><b>Tracking number:</b> ${safe(data.tracking_number || "Not provided")}</p>
          <p><b>Estimated delivery:</b> ${safe(data.estimated_delivery || "Not provided")}</p>
          <p><b>Note:</b> ${safe(data.note || "Your order tracking has been updated.")}</p>
          ${trackingLink}
        </div>
        <p>Thank you for shopping with NJ Shopping Cart!</p>
      </div>`
  });
}

/* ORDER CONFIRMATION EMAIL */

async function sendOrderConfirmationEmail(email, data) {
  if (!MAIL_USER || !MAIL_APP_PASSWORD) {
    throw new Error("Gmail is not configured");
  }

  const safe = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));

  const itemLines = data.items.map(item =>
    `${item.name} × ${item.quantity} — ₹${item.price * item.quantity}`
  );

  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: { user: MAIL_USER, pass: MAIL_APP_PASSWORD }
  });

  await transporter.sendMail({
    from: MAIL_FROM || `${SHOP} <${MAIL_USER}>`,
    to: email,
    subject: `Order confirmed — ${data.order_id}`,
    text:
      `Hello ${data.customer_name},\n\n` +
      `Thank you for shopping with NJ Shopping Cart!\n\n` +
      `Order ID: ${data.order_id}\n` +
      `Items:\n${itemLines.join("\n")}\n\n` +
      `Total: ₹${data.total}\n` +
      `Payment method: ${data.method}\n` +
      `Payment status: ${data.payment_status}\n\n` +
      `We will keep you updated about your order.\n\n` +
      `NJ Shopping Cart`,
    html: `
      <div style="font-family:Arial,sans-serif;max-width:540px;margin:auto;padding:28px;color:#202033">
        <h2>NJ Shopping Cart</h2>
        <h3>Thank you for your order, ${safe(data.customer_name)}!</h3>
        <p>Your order has been successfully received.</p>
        <div style="background:#f2f2f7;padding:20px;border-radius:12px">
          <p><b>Order ID:</b> ${safe(data.order_id)}</p>
          <p><b>Payment method:</b> ${safe(data.method)}</p>
          <p><b>Payment status:</b> ${safe(data.payment_status)}</p>
          <hr>
          <h3>Order items</h3>
          ${data.items.map(item => `
            <p>${safe(item.name)} × ${item.quantity}
            — ₹${item.price * item.quantity}</p>
          `).join("")}
          <hr>
          <h2>Total: ₹${data.total}</h2>
        </div>
        <p>We will email you when your order tracking is updated.</p>
        <p>Thank you for choosing NJ Shopping Cart!</p>
      </div>`
  });
}

/* SEND ORDER CONFIRMATION ONLY AFTER PAYMENT IS APPROVED */

async function sendPaidOrderConfirmation(orderId) {
  const rows = await q(
    `select o.id,o.items,o.total,o.method,o.status,
            o.confirmation_email_sent,
            u.name,u.email,u.email_verified
     from orders o
     join users u on u.id=o.user_id
     where o.id=$1`,
    [orderId]
  );

  const order = rows[0];

  if (!order || order.status !== "paid") {
    return { sent: false, reason: "not_paid" };
  }

  if (order.confirmation_email_sent) {
    return { sent: true, already_sent: true };
  }

  if (!order.email || !order.email_verified) {
    return { sent: false, reason: "no_verified_email" };
  }

  let quantities = order.items;

  if (typeof quantities === "string") {
    quantities = JSON.parse(quantities);
  }

  const productIds = Object.keys(quantities || {}).map(Number);

  const products = await q(
    "select id,name,price from products where id=any($1)",
    [productIds]
  );

  const items = productIds.map(id => {
    const product = products.find(p => Number(p.id) === id);

    return product
      ? {
          name: product.name,
          price: Number(product.price),
          quantity: Number(quantities[id])
        }
      : null;
  }).filter(Boolean);

  await sendOrderConfirmationEmail(order.email, {
    customer_name: order.name,
    order_id: order.id,
    items,
    total: order.total,
    method:
      order.method === "razorpay" ? "Razorpay" :
      order.method === "upi" ? "UPI" :
      "Deposit balance",
    payment_status: "Paid"
  });

  await q(
    "update orders set confirmation_email_sent=true where id=$1",
    [orderId]
  );

  return { sent: true };
}

async function issueCode(userId,email) {
  const existing = await q("select email_code_sent from users where id=$1",[userId]);

  if (
    existing[0]?.email_code_sent &&
    Date.now() - new Date(existing[0].email_code_sent).getTime() < 60000
  ) {
    throw E(429,"Please wait 60 seconds before requesting another code.");
  }

  const code = String(crypto.randomInt(100000,1000000));

  await q(
    `update users set pending_email=$2,email_code_hash=$3,
     email_code_expires=now()+interval '10 minutes',
     email_code_sent=now(),email_code_attempts=0 where id=$1`,
    [userId,email,codeHash(userId,code)]
  );

  try {
    await sendVerification(email,code);
  } catch (error) {
    await q(
      `update users set email_code_hash=null,email_code_expires=null where id=$1`,
      [userId]
    );
    console.error("Verification email delivery failed:",error.message);
    throw E(503,"Could not send the verification email. Check the Gmail settings and try again.");
  }
}

module.exports = async (req,res) => {
  const send = (status,data,headers=[]) => {
    if (headers.length) res.setHeader("Set-Cookie",headers);
    res.status(status).json(data);
  };

  try {
    if (!SECRET || SECRET.length < 32) throw E(500,"Server not configured");

    await init();

    const url = new URL(req.url,"http://localhost");
    const route = "/" + (
      url.searchParams.get("route") || url.pathname.replace(/^\/api\/?/,"")
    );

    const method = req.method;
    const body = req.body && typeof req.body === "object" ? req.body : {};

    if (
      method !== "GET" && req.headers.origin &&
      new URL(req.headers.origin).host !== req.headers.host
    ) throw E(403,"Bad origin");

    const cookies = Object.fromEntries(
      (req.headers.cookie || "").split(";")
        .map(x => x.trim().split("=")).filter(x => x[0])
    );

    const session = verify(cookies.sess);
    const isAdmin = verify(cookies.adm)?.role === "admin";

    const me = () => {
      if (!session) throw E(401,"Please login first");
      return session.sub;
    };

    const admin = () => {
      if (!isAdmin) throw E(403,"Owner only");
    };

    const verifiedUser = async () => {
      const id = me();
      const rows = await q("select email_verified from users where id=$1",[id]);
      if (!rows.length) throw E(401,"Account not found");
      if (!rows[0].email_verified) throw E(403,"Please verify your email address first.");
      return id;
    };

    const ip = (req.headers["x-forwarded-for"] || "").split(",")[0].trim();
    const R = method + " " + route.replace(/\/$/,"");

    /* PUBLIC STORE */

  if (R === "GET /config") {
  return send(200,{
    shop:SHOP,
    upi:UPI,
    razorpayKeyId:RAZORPAY_KEY_ID || ""
  });
}
   if (R === "GET /config") {
  return send(200,{
    shop:SHOP,
    upi:UPI,
    razorpayKeyId:RAZORPAY_KEY_ID || ""
  });
}

if (R === "GET /products") {
  const products = await q(
    `select id,name,price,category,color,art,image
     from products
     where archived=false
     order by id`
  );

  return send(200,products);
}


/* CUSTOMER DETAILS */
if (R === "GET /me") {
  if (!session) return send(200, { admin: isAdmin });

  const rows = await q(
    `select id,name,phone,wallet,email,email_verified,pending_email
     from users where id=$1`,
    [session.sub]
  );

  const user = rows[0];
  if (!user) return send(200, { admin: isAdmin });

  return send(200, {
    id: user.id,
    name: user.name,
    phone: user.phone,
    wallet: user.wallet,
    email: user.email || user.pending_email,
    pending_email: user.pending_email,
    email_verified: user.email_verified,
    admin: isAdmin
  });
}


    /* REGISTER */

    /* REGISTER */

    if (R === "POST /auth/register") {
      const name = str(body.name,60);
      const phone = str(body.phone,10,10);
      const password = str(body.password,100,8);
      const email = validEmail(body.email);

      if (!/^\d{10}$/.test(phone)) {
        throw E(400,"Phone must be 10 digits");
      }

      // Find an existing account using this email.
      const existing = await q(
        `select id,email_verified from users
         where lower(coalesce(email,''))=lower($1)
            or lower(coalesce(pending_email,''))=lower($1)
         order by created desc limit 1`,
        [email]
      );

      let id;

      if (existing.length) {
        if (existing[0].email_verified) {
          throw E(409,"This email address is already registered.");
        }

        // Reuse the incomplete, unverified account.
        id = existing[0].id;

        await q(
          `update users
           set name=$2,phone=$3,pw=$4,email=$5,
               pending_email=$5,email_code_hash=null,
               email_code_expires=null,email_code_sent=null,
               email_code_attempts=0
           where id=$1`,
          [id,name,phone,hash(password),email]
        );

      } else {
        id = rid("USR-");

        await q(
          `insert into users(id,name,phone,pw,email,email_verified)
           values($1,$2,$3,$4,$5,false)`,
          [id,name,phone,hash(password),email]
        ).catch(error => {
          if (error.code === "23505") {
            throw E(409,"This email address is already registered.");
          }
          throw error;
        });
      }

      const headers = [
        cookie("sess",sign({sub:id,exp:Date.now()+6048e5}),604800)
      ];

      await issueCode(id,email);

      return send(200,{
        id:name,
        name,
        email,
        email_verified:false,
        message:"Verification code sent to your email."
      },headers);
    }

    /* LOGIN */

    if (R === "POST /auth/login") {
      const password = String(body.password || "");
      let user = null;
      let loginKey = "";

      if (body.name && body.phone) {
        const name = str(body.name,60);
        const phone = str(body.phone,10,10);
        if (!/^\d{10}$/.test(phone)) throw E(400,"Phone must be 10 digits");

        loginKey = ip + ":" + name.toLowerCase() + ":" + phone;
        await limit(loginKey);

        const matches = await q(
          `select id,name,pw,email,email_verified from users
           where lower(name)=lower($1) and phone=$2 order by created desc`,
          [name,phone]
        );
        user = matches.find(row => check(password,row.pw)) || null;

      } else if (body.id) {
        const id = String(body.id).trim().toUpperCase().slice(0,30);
        loginKey = ip + ":" + id;
        await limit(loginKey);

        const matches = await q(
          "select id,name,pw,email,email_verified from users where id=$1",
          [id]
        );
        if (matches[0] && check(password,matches[0].pw)) user = matches[0];

      } else {
        throw E(400,"Enter your name and phone number");
      }

      if (!user) {
        await fail(loginKey);
        throw E(401,"Incorrect name, phone number or password");
      }

      await q("delete from tries where k=$1",[loginKey]);

      return send(200,{
        id:user.name,name:user.name,email:user.email,
        email_verified:user.email_verified
      },[cookie("sess",sign({sub:user.id,exp:Date.now()+6048e5}),604800)]);
    }

    /* EMAIL VERIFICATION */

    if (R === "POST /auth/email/start") {
      const userId = me();
      const email = validEmail(body.email);

      const duplicate = await q(
        `select id from users where lower(email)=lower($1) and id<>$2`,
        [email,userId]
      );
      if (duplicate.length) throw E(409,"This email address is already linked to another account.");

      const user = await q("select email,email_verified from users where id=$1",[userId]);
      if (!user.length) throw E(404,"Account not found");

      if (user[0].email_verified && user[0].email === email) {
        return send(200,{message:"Email is already verified."});
      }

      await issueCode(userId,email);
      return send(200,{message:"Verification code sent."});
    }

    if (R === "POST /auth/email/resend") {
      const userId = me();
      const rows = await q("select pending_email from users where id=$1",[userId]);
      if (!rows.length || !rows[0].pending_email) throw E(400,"Enter your email address first.");
      await issueCode(userId,rows[0].pending_email);
      return send(200,{message:"A new verification code has been sent."});
    }

    if (R === "POST /auth/email/verify") {
      const userId = me();
      const code = String(body.code || "").trim();
      if (!/^\d{6}$/.test(code)) throw E(400,"Enter the 6-digit verification code.");

      const rows = await q(
        `select pending_email,email_code_hash,email_code_expires,email_code_attempts
         from users where id=$1`,
        [userId]
      );
      const user = rows[0];

      if (!user || !user.pending_email || !user.email_code_hash) {
        throw E(400,"Request a verification code first.");
      }
      if (user.email_code_attempts >= 5) throw E(429,"Too many incorrect codes. Request a new code.");
      if (!user.email_code_expires || new Date(user.email_code_expires).getTime() < Date.now()) {
        throw E(410,"Verification code expired. Request a new one.");
      }

      if (user.email_code_hash !== codeHash(userId,code)) {
        await q("update users set email_code_attempts=email_code_attempts+1 where id=$1",[userId]);
        throw E(400,"Incorrect verification code.");
      }

      await q(
        `update users set email=pending_email,pending_email=null,email_verified=true,
         email_code_hash=null,email_code_expires=null,email_code_sent=null,
         email_code_attempts=0 where id=$1`,
        [userId]
      );

      return send(200,{
        success:true,email_verified:true,
        message:"Your email address has been verified."
      });
    }

    if (R === "POST /auth/logout") {
      return send(200,{},[cookie("sess","",0),cookie("adm","",0)]);
    }

    /* OWNER LOGIN */

    if (R === "POST /admin/login") {
      const key = ip + ":admin";
      await limit(key);

      if (
        !ADMIN_USER || !ADMIN_PASSWORD ||
        !(same(body.username,ADMIN_USER) & same(body.password,ADMIN_PASSWORD))
      ) {
        await fail(key);
        throw E(401,"Wrong owner credentials");
      }

      await q("delete from tries where k=$1",[key]);
      return send(200,{},[cookie("adm",sign({role:"admin",exp:Date.now()+72e5}),7200)]);
    }

    /* CREATE ORDER */

   
/* CREATE ORDER */

if (R === "POST /orders") {
  const userId = await verifiedUser();
  const ids = Object.keys(body.items || {}).map(Number);

  if (!ids.length || ids.length > 50) {
    throw E(400,"Cart is empty");
  }

  const rows = await q(
    "select id,name,price from products where id=any($1)",
    [ids]
  );

  let subtotal = 0;
  const orderItems = [];

  for (const id of ids) {
    const product = rows.find(row => row.id === id);
    const quantity = Number(body.items[id]);

    if (!product || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
      throw E(400,"Invalid cart");
    }

    subtotal += product.price * quantity;

    orderItems.push({
      name: product.name,
      price: product.price,
      quantity
    });
  }

  const discount = body.coupon ? Math.round(subtotal * 0.1) : 0;
 const delivery = 0;
  const total = subtotal - discount + delivery;
  const orderId = rid("ORD-");
  const items = JSON.stringify(body.items);

  let paymentMethod;
  let paymentStatus;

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
      [orderId,userId,total,items,subtotal,discount,delivery]
    );

    if (!result.length) {
      throw E(400,"Not enough deposit balance");
    }

    await q(
      `insert into order_tracking(order_id,status,note)
       values($1,$2,$3)`,
      [orderId,"Payment verified","Paid using store deposit balance"]
    );

    paymentMethod = "Deposit balance";
    paymentStatus = "Paid";

   } else if (body.method === "razorpay") {
    if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
      throw E(500,"Razorpay is not configured");
    }

    const rpResponse = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        "Authorization": "Basic " + Buffer.from(
          RAZORPAY_KEY_ID + ":" + RAZORPAY_KEY_SECRET
        ).toString("base64"),
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        amount: Math.round(total * 100),
        currency: "INR",
        receipt: orderId
      })
    });

    const rpOrder = await rpResponse.json();

    if (!rpResponse.ok || !rpOrder.id) {
      console.error("Razorpay order creation failed:",rpOrder);
      throw E(502,"Unable to start online payment. Please try again.");
    }

    await q(
      `insert into orders(
        id,user_id,items,subtotal,discount,delivery,total,
        method,status,delivery_status,razorpay_order_id
      )
      values($1,$2,$3::jsonb,$4,$5,$6,$7,'razorpay','pending','Order placed',$8)`,
      [orderId,userId,items,subtotal,discount,delivery,total,rpOrder.id]
    );

    await q(
      `insert into order_tracking(order_id,status,note)
       values($1,$2,$3)`,
      [orderId,"Order placed","Online payment initiated"]
    );

    paymentMethod = "Razorpay";
    paymentStatus = "Awaiting payment";

  } else {
    await q(
      `insert into orders(
        id,user_id,items,subtotal,discount,delivery,total,
        method,status,delivery_status
      )
      values($1,$2,$3::jsonb,$4,$5,$6,$7,'upi','pending','Order placed')`,
      [orderId,userId,items,subtotal,discount,delivery,total]
    );

    await q(
      `insert into order_tracking(order_id,status,note)
       values($1,$2,$3)`,
      [orderId,"Order placed","Your order has been received"]
    );

    paymentMethod = "UPI";
    paymentStatus = "Awaiting payment verification";
  }

  // Send confirmation email without interrupting a successful order.
const responseData = {
  id: orderId,
  total,
  email_sent: false
};
  
  if (body.method === "razorpay") {
    const saved = await q(
      "select razorpay_order_id from orders where id=$1 and user_id=$2",
      [orderId,userId]
    );

    responseData.razorpay_order_id = saved[0].razorpay_order_id;
    responseData.key_id = RAZORPAY_KEY_ID;
    responseData.currency = "INR";
    responseData.amount = Math.round(total * 100);
  }

  return send(200,responseData);
}


    /* UPI REFERENCE */

    if (R === "POST /orders/utr") {
      const result = await q(
        `update orders set utr=$1 where id=$2 and user_id=$3
         and status='pending' and utr is null returning id`,
        [UTR(body.utr),str(body.id,20),await verifiedUser()]
      ).catch(error => {
        if (error.code === "23505") throw E(409,"This UTR was already used");
        throw error;
      });

      if (!result.length) throw E(404,"Order not found");
      return send(200,{});
    }
/* RAZORPAY PAYMENT VERIFICATION */

if (R === "POST /razorpay/verify-payment") {
  const userId = await verifiedUser();

  const orderId = str(body.id,20);
  const paymentId = str(body.razorpay_payment_id,100);
  const razorpayOrderId = str(body.razorpay_order_id,100);
  const signature = str(body.razorpay_signature,200);

  if (!orderId || !paymentId || !razorpayOrderId || !signature) {
    throw E(400,"Payment verification details are missing");
  }

  const orders = await q(
    `select id,total,status,razorpay_order_id,razorpay_payment_id
     from orders
     where id=$1 and user_id=$2 and method='razorpay'`,
    [orderId,userId]
  );

  const order = orders[0];

  if (!order) throw E(404,"Order not found");

  if (order.status === "paid" &&
      order.razorpay_payment_id === paymentId) {
    return send(200,{verified:true,message:"Payment already verified"});
  }

  if (order.status !== "pending" ||
      order.razorpay_order_id !== razorpayOrderId) {
    throw E(400,"Invalid or expired payment order");
  }

  const expectedSignature = crypto
    .createHmac("sha256",RAZORPAY_KEY_SECRET)
    .update(razorpayOrderId + "|" + paymentId)
    .digest("hex");

  const signatureBuffer = Buffer.from(signature,"hex");
  const expectedBuffer = Buffer.from(expectedSignature,"hex");

  if (
    signatureBuffer.length !== expectedBuffer.length ||
    !crypto.timingSafeEqual(signatureBuffer,expectedBuffer)
  ) {
    throw E(400,"Payment signature verification failed");
  }

  const paymentResponse = await fetch(
    "https://api.razorpay.com/v1/payments/" + encodeURIComponent(paymentId),
    {
      headers: {
        "Authorization": "Basic " + Buffer.from(
          RAZORPAY_KEY_ID + ":" + RAZORPAY_KEY_SECRET
        ).toString("base64")
      }
    }
  );

  const payment = await paymentResponse.json();

  if (
    !paymentResponse.ok ||
    payment.order_id !== razorpayOrderId ||
    payment.amount !== Math.round(Number(order.total) * 100) ||
    payment.currency !== "INR" ||
    payment.status !== "captured"
  ) {
    throw E(400,"Payment is not captured or does not match this order");
  }

  const updated = await q(
    `update orders
     set status='paid',
         razorpay_payment_id=$1,
         delivery_status='Payment verified'
     where id=$2 and user_id=$3
       and status='pending'
       and razorpay_order_id=$4
       and razorpay_payment_id is null
     returning id`,
    [paymentId,orderId,userId,razorpayOrderId]
  );

  if (!updated.length) {
    throw E(409,"Order payment was already processed");
  }

  await q(
    `insert into order_tracking(order_id,status,note)
     values($1,$2,$3)`,
    [orderId,"Payment verified","Razorpay payment captured successfully"]
  );

  let emailSent = false;

try {
  const mailResult = await sendPaidOrderConfirmation(orderId);
  emailSent = !!mailResult.sent;
} catch (error) {
  console.error("Order confirmation email failed:", error.message);
}

return send(200,{
  verified: true,
  order_id: orderId,
  email_sent: emailSent,
  message: "Payment verified successfully"
});
}
    /* CUSTOMER ORDER HISTORY */

    if (R === "GET /orders") {
      const userId = await verifiedUser();
      const orders = await q(
        `select o.id,o.total,o.method,o.status,o.created,o.delivery_status,
          o.courier,o.tracking_number,o.tracking_url,o.estimated_delivery,o.archived,
          coalesce((
            select json_agg(json_build_object(
              'status',t.status,'note',t.note,'created',t.created
            ) order by t.created asc)
            from order_tracking t where t.order_id=o.id
          ),'[]'::json) as tracking_events
         from orders o where o.user_id=$1 order by o.created desc limit 50`,
        [userId]
      );
      return send(200,orders);
    }

    /* BOOKINGS */

    if (R === "POST /bookings") {
      const userId = await verifiedUser();
      const date = str(body.date,10,10);
      const services = [
        "Bulk printing","Binding / lamination",
        "Custom stationery order","Store pickup slot"
      ];
      const slots = ["10:00-12:00","12:00-14:00","16:00-18:00"];

      if (!/^\d{4}-\d\d-\d\d$/.test(date) || date < new Date().toISOString().slice(0,10)) {
        throw E(400,"Pick a valid future date");
      }
      if (!services.includes(body.service) || !slots.includes(body.slot)) {
        throw E(400,"Invalid input");
      }

      await q(
        `insert into bookings(id,user_id,name,service,date,slot,notes,private)
         values($1,$2,$3,$4,$5,$6,$7,$8)`,
        [
          rid("BK-"),userId,str(body.name,60),body.service,date,body.slot,
          String(body.notes || "").slice(0,300),!!body.private
        ]
      );
      return send(200,{});
    }

    if (R === "GET /bookings") {
      return send(200,await q(
        `select id,service,date,slot,private,status from bookings
         where user_id=$1 order by created desc limit 50`,
        [await verifiedUser()]
      ));
    }

    /* DEPOSITS */

    if (R === "POST /deposits") {
      const userId = await verifiedUser();
      const amount = Number(body.amount);

      if (!Number.isInteger(amount) || amount < 10 || amount > 50000) {
        throw E(400,"Amount must be ₹10 to ₹50,000");
      }

      await q(
        `insert into deposits(id,user_id,amount,utr) values($1,$2,$3,$4)`,
        [rid("DEP-"),userId,amount,UTR(body.utr)]
      ).catch(error => {
        if (error.code === "23505") throw E(409,"This UTR was already used");
        throw error;
      });
      return send(200,{});
    }

    if (R === "GET /deposits") {
      return send(200,await q(
        `select id,amount,status,created from deposits
         where user_id=$1 order by created desc limit 50`,
        [await verifiedUser()]
      ));
    }

    /* ADMIN — CUSTOMER EMAIL UPDATE AND VERIFICATION */

if (R === "POST /admin/customer-email/start") {
  admin();

  const id = str(body.id, 30);
  const email = validEmail(body.email);

  const customer = await q(
    "select id from users where id=$1",
    [id]
  );

  if (!customer.length) throw E(404, "Customer not found");

  const duplicate = await q(
    `select id from users
     where id<>$2
     and (
       lower(coalesce(email,''))=lower($1)
       or lower(coalesce(pending_email,''))=lower($1)
     )`,
    [email, id]
  );

  if (duplicate.length) {
    throw E(409, "This email is already linked to another account.");
  }

  await issueCode(id, email);

  return send(200, {
    success: true,
    message: "Verification code sent to the new email address."
  });
}

if (R === "POST /admin/customer-email/verify") {
  admin();

  const id = str(body.id, 30);
  const code = String(body.code || "").trim();

  if (!/^\\d{6}$/.test(code)) {
    throw E(400, "Enter the 6-digit verification code.");
  }

  const rows = await q(
    `select pending_email,email_code_hash,
            email_code_expires,email_code_attempts
     from users where id=$1`,
    [id]
  );

  const user = rows[0];

  if (!user || !user.pending_email || !user.email_code_hash) {
    throw E(400, "Request a verification code first.");
  }

  if (user.email_code_attempts >= 5) {
    throw E(429, "Too many incorrect codes. Request a new one.");
  }

  if (
    !user.email_code_expires ||
    new Date(user.email_code_expires).getTime() < Date.now()
  ) {
    throw E(410, "Verification code expired. Request a new one.");
  }

  if (user.email_code_hash !== codeHash(id, code)) {
    await q(
      "update users set email_code_attempts=email_code_attempts+1 where id=$1",
      [id]
    );
    throw E(400, "Incorrect verification code.");
  }

  await q(
    `update users
     set email=pending_email,
         pending_email=null,
         email_verified=true,
         email_code_hash=null,
         email_code_expires=null,
         email_code_sent=null,
         email_code_attempts=0
     where id=$1`,
    [id]
  );

  return send(200, {
    success: true,
    message: "Customer email verified successfully."
  });
}
    
    /* OWNER DASHBOARD */

    if (R === "GET /admin/all") {
      admin();

      const [orders,bookings,deposits,users,products] = await Promise.all([
        q(
          `select o.id,o.user_id,u.name as customer_name,
            o.total,o.method,o.utr,o.status,o.created,
            o.delivery_status,o.courier,o.tracking_number,
            o.tracking_url,o.estimated_delivery,o.archived,
            coalesce((
              select json_agg(json_build_object(
                'status',t.status,'note',t.note,'created',t.created
              ) order by t.created asc)
              from order_tracking t where t.order_id=o.id
            ),'[]'::json) as tracking_events
           from orders o left join users u on u.id=o.user_id
           order by o.created desc limit 200`
        ),
        q(
          `select id,user_id,name,service,date,slot,notes,private,status
           from bookings order by created desc limit 200`
        ),
        q("select * from deposits order by created desc limit 200"),
        q(
          `select id,name,phone,wallet,email,email_verified
           from users order by created desc limit 200`
        ),
        q("select * from products order by id")
      ]);

      return send(200,{orders,bookings,deposits,users,products,upi:UPI});
    }

    /* ARCHIVE / RESTORE ORDERS — NO PERMANENT DELETION */

    if (R === "POST /admin/archive-order") {
      admin();

      const id = str(body.id,30);
      const archived = body.archived === true;

      const result = await q(
        `update orders set archived=$2
         where id=$1
         and ($2=true or archived=true)
         and ($2=false or delivery_status='Delivered')
         returning id`,
        [id,archived]
      );

      if (!result.length) {
        throw E(409,"Only delivered orders can be archived, or the order was not found.");
      }

      return send(200,{success:true,archived});
    }

    /* CONFIRM / REJECT */

  /* CONFIRM / REJECT */

if (R === "POST /admin/confirm") {
  admin();

  const type = ["orders","bookings","deposits"].includes(body.type)
    ? body.type : null;

  const id = str(body.id,20);

  if (!type) throw E(400,"Invalid type");

  // Razorpay orders must be verified by Razorpay.
  if (type === "orders" && body.ok) {
    const orderRows = await q(
      "select method from orders where id=$1 and status='pending'",
      [id]
    );

    if (!orderRows.length) throw E(409,"Order already processed");

    if (orderRows[0].method !== "upi") {
      throw E(400,"Only UPI orders can be approved manually. Razorpay payments must be verified by Razorpay.");
    }
  }

  let result;

  if (type === "deposits" && body.ok) {
    result = await q(
      `with d as (
        update deposits set status='credited'
        where id=$1 and status='pending'
        returning user_id,amount
      )
      update users set wallet=users.wallet+d.amount
      from d where users.id=d.user_id
      returning users.id`,
      [id]
    );
  } else {
    const nextStatus = body.ok
      ? {orders:"paid",bookings:"confirmed"}[type]
      : "rejected";

    result = await q(
      `update ${type} set status=$2
       where id=$1 and status='pending'
       returning id`,
      [id,nextStatus]
    );
  }

  if (!result.length) throw E(409,"Already processed");

  let emailSent = false;

  if (type === "orders" && body.ok) {
    try {
      const mailResult = await sendPaidOrderConfirmation(id);
      emailSent = !!mailResult.sent;
    } catch (error) {
      console.error("Order confirmation email failed:",error.message);
    }
  }

  return send(200,{
    success:true,
    email_sent:emailSent,
    message: type === "orders" && body.ok
      ? emailSent
        ? "UPI order approved. Confirmation email sent."
        : "UPI order approved, but confirmation email was not sent."
      : "Updated successfully."
  });
}

    /* DELIVERY TRACKING + AUTOMATIC CUSTOMER EMAIL */

    if (R === "POST /admin/tracking") {
      admin();

      const id = str(body.id,30);
      const status = str(body.delivery_status,40);

      if (!DELIVERY_STATUSES.includes(status)) {
        throw E(400,"Invalid delivery status");
      }

      const courier = optionalText(body.courier,100);
      const trackingNumber = optionalText(body.tracking_number,100);
      const trackingUrl = optionalText(body.tracking_url,500);
      const estimated = optionalText(body.estimated_delivery,10);
      const note = optionalText(body.note,300);

      if (trackingUrl) {
        try {
          const parsed = new URL(trackingUrl);
          if (!["http:","https:"].includes(parsed.protocol)) throw new Error();
        } catch {
          throw E(400,"Tracking link must be a valid HTTP or HTTPS URL");
        }
      }

      if (estimated && !/^\d{4}-\d{2}-\d{2}$/.test(estimated)) {
        throw E(400,"Estimated delivery date must be YYYY-MM-DD");
      }

      // Update order tracking details.
      const updated = await q(
        `update orders
         set delivery_status=$2,courier=$3,
             tracking_number=$4,tracking_url=$5,
             estimated_delivery=$6::date
         where id=$1
         returning id,user_id`,
        [id,status,courier,trackingNumber,trackingUrl,estimated]
      );

      if (!updated.length) throw E(404,"Order not found");

      // Save tracking history.
      await q(
        `insert into order_tracking(order_id,status,note)
         values($1,$2,$3)`,
        [id,status,note || "Order tracking updated by the store"]
      );

      // Find the customer's verified email address.
      const customerRows = await q(
        `select u.name,u.email,u.email_verified
         from users u
         inner join orders o on o.user_id=u.id
         where o.id=$1`,
        [id]
      );

      const customer = customerRows[0];
      let emailSent = false;
      let emailError = null;

      // Send notification without undoing the saved tracking update.
      if (customer && customer.email && customer.email_verified) {
        try {
          await sendTrackingUpdateEmail(customer.email,{
            order_id:id,
            customer_name:customer.name,
            delivery_status:status,
            courier,
            tracking_number:trackingNumber,
            tracking_url:trackingUrl,
            estimated_delivery:estimated,
            note
          });

          emailSent = true;
        } catch (error) {
          emailError = error.message;
          console.error("Order tracking email failed:",error.message);
        }
      } else {
        emailError = "Customer does not have a verified email address.";
      }

      return send(200,{
        success:true,
        tracking_saved:true,
        email_sent:emailSent,
        email_error:emailError,
        message:emailSent
          ? "Tracking updated and customer email sent."
          : "Tracking updated, but customer email could not be sent."
      });
    }

    /* ADD PRODUCT */

 /* PRODUCT MANAGEMENT */

if (R === "POST /admin/product") {
  admin();

  const name = str(body.name,60);
  const category = str(body.category,30);
  const price = Number(body.price);
  const color = /^#[0-9a-f]{6}$/i.test(body.color)
    ? body.color : "#142b50";
  const art = str(body.art || "NEW",8);
  const image = optionalText(body.image,1000);

  if (!name || !category) throw E(400,"Name and category are required");
  if (!Number.isInteger(price) || price < 1) {
    throw E(400,"Enter a valid product price");
  }

  if (image) {
    try {
      const url = new URL(image);
      if (!["http:","https:"].includes(url.protocol)) throw new Error();
    } catch {
      throw E(400,"Image must be a valid HTTP or HTTPS URL");
    }
  }

  await q(
    `insert into products(id,name,price,category,color,art,image)
     select coalesce(max(id),0)+1,$1,$2,$3,$4,$5,$6
     from products`,
    [name,price,category,color,art,image]
  );

  return send(200,{success:true});
}

if (R === "POST /admin/product-update") {
  admin();

  const id = Number(body.id);
  const name = str(body.name,60);
  const category = str(body.category,30);
  const price = Number(body.price);
  const image = optionalText(body.image,1000);

  if (!Number.isInteger(id) || id < 1) throw E(400,"Invalid product ID");
  if (!name || !category) throw E(400,"Name and category are required");
  if (!Number.isInteger(price) || price < 1) {
    throw E(400,"Enter a valid price");
  }

  if (image) {
    try {
      const url = new URL(image);
      if (!["http:","https:"].includes(url.protocol)) throw new Error();
    } catch {
      throw E(400,"Invalid product image URL");
    }
  }

  const result = await q(
    `update products
     set name=$2,price=$3,category=$4,image=$5
     where id=$1 and archived=false
     returning id`,
    [id,name,price,category,image]
  );

  if (!result.length) throw E(404,"Product not found");

  return send(200,{success:true});
}

if (R === "POST /admin/product-archive") {
  admin();

  const id = Number(body.id);

  if (!Number.isInteger(id) || id < 1) {
    throw E(400,"Invalid product ID");
  }

  const result = await q(
    `update products
     set archived=true
     where id=$1 and archived=false
     returning id`,
    [id]
  );

  if (!result.length) throw E(404,"Product not found");

  return send(200,{success:true});
}

    throw E(404,"Not found");

  } catch (error) {
    if (!error.code) console.error(error);

    send(error.code || 500,{
      error:error.code ? error.message : "Server error"
    });
  }
};
