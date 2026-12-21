// NJ Shopping Cart backend: one Vercel serverless function + Neon Postgres. Same-origin, so no CORS needed.
const crypto = require('crypto');
const { neon } = require('@neondatabase/serverless');
const sql = neon(process.env.DATABASE_URL || process.env.POSTGRES_URL);
const q = (t, p = []) => sql.query(t, p);
const { SESSION_SECRET: SECRET, ADMIN_USER, ADMIN_PASSWORD } = process.env;
const UPI = process.env.UPI_ID || 'nidhishj100@oksbi', SHOP = 'NJ Shopping Cart';
const E = (c, m) => Object.assign(new Error(m), { c });
const rid = p => p + crypto.randomBytes(4).toString('hex').toUpperCase();
const SEED = [[1,'Dot-grid Notebook',120,'Paper','#ffb703','Aa'],[2,'Gel Pen Pack',80,'Writing','#2ec4b6','Pen'],[3,'Desk Lamp',650,'Desk','#ff8fa3','Lux'],[4,'Sticky Notes',60,'Paper','#c3f0ca','Note'],[5,'Highlighter Set',150,'Writing','#ffd6a5','Hi'],[6,'Laptop Stand',899,'Desk','#a0c4ff','Up'],[7,'Cable Organiser',199,'Desk','#bdb2ff','Tidy'],[8,'Zip Pencil Case',249,'Carry','#ffc6ff','Zip'],[9,'Canvas Tote Bag',349,'Carry','#fdffb6','Tote'],[10,'Weekly Planner',299,'Paper','#9bf6ff','7d']];
let ready;
const init = () => ready ??= (async () => {
  for (const t of [
    'create table if not exists users(id text primary key,name text,phone text,pw text,wallet int not null default 0 check(wallet>=0),created timestamptz default now())',
    'create table if not exists products(id int primary key,name text,price int check(price>0),category text,color text,art text)',
    'create table if not exists orders(id text primary key,user_id text,items jsonb,subtotal int,discount int,delivery int,total int,method text,utr text,status text,created timestamptz default now())',
    'create table if not exists bookings(id text primary key,user_id text,name text,service text,date text,slot text,notes text,private bool,status text default \'pending\',created timestamptz default now())',
    'create table if not exists deposits(id text primary key,user_id text,amount int check(amount>0),utr text,status text default \'pending\',created timestamptz default now())',
    'create table if not exists tries(k text primary key,n int,until timestamptz)',
    'create unique index if not exists o_utr on orders(utr) where utr is not null',
    'create unique index if not exists d_utr on deposits(utr)']) await q(t);
  for (const p of SEED) await q('insert into products values($1,$2,$3,$4,$5,$6) on conflict do nothing', p);
})();
// ---- auth helpers ----
const mac = b => crypto.createHmac('sha256', SECRET).update(b).digest('base64url');
const sign = o => { const b = Buffer.from(JSON.stringify(o)).toString('base64url'); return b + '.' + mac(b); };
const verify = t => { try { const [b, s] = t.split('.'); if (!crypto.timingSafeEqual(Buffer.from(s), Buffer.from(mac(b)))) return null; const o = JSON.parse(Buffer.from(b, 'base64url')); return o.exp > Date.now() ? o : null; } catch { return null; } };
const hash = pw => { const s = crypto.randomBytes(16).toString('hex'); return s + ':' + crypto.scryptSync(pw, s, 64).toString('hex'); };
const same = (a, b) => crypto.timingSafeEqual(crypto.createHash('sha256').update(String(a)).digest(), crypto.createHash('sha256').update(String(b)).digest());
const check = (pw, h) => { const [s, k] = h.split(':'); return crypto.timingSafeEqual(crypto.scryptSync(pw, s, 64), Buffer.from(k, 'hex')); };
const cookie = (n, v, sec) => `${n}=${v}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${sec}`;
async function limit(k) { const r = (await q('select n,until from tries where k=$1', [k]))[0]; if (r && r.n >= 5 && new Date(r.until) > new Date()) throw E(429, 'Too many attempts. Try again in 15 minutes.'); }
const fail = k => q("insert into tries values($1,1,now()+interval '15 minutes') on conflict(k) do update set n=case when tries.until<now() then 1 else tries.n+1 end,until=now()+interval '15 minutes'", [k]);
const str = (v, max, min = 1) => { if (typeof v !== 'string' || v.trim().length < min || v.length > max) throw E(400, 'Invalid input'); return v.trim(); };
const UTR = v => { if (!/^\d{12}$/.test(String(v))) throw E(400, 'UTR must be 12 digits'); return String(v); };

module.exports = async (req, res) => {
  const send = (c, o, h = []) => { if (h.length) res.setHeader('Set-Cookie', h); res.status(c).json(o); };
  try {
    if (!SECRET || SECRET.length < 32) throw E(500, 'Server not configured');
    await init();
    const u = new URL(req.url, 'http://x'), route = '/' + (u.searchParams.get('route') || u.pathname.replace(/^\/api\/?/, '')), m = req.method, b = req.body && typeof req.body === 'object' ? req.body : {};
    if (m !== 'GET' && req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) throw E(403, 'Bad origin');
    const ck = Object.fromEntries((req.headers.cookie || '').split(';').map(s => s.trim().split('=')).filter(a => a[0]));
    const sess = verify(ck.sess), isAdmin = verify(ck.adm)?.role === 'admin';
    const me = () => { if (!sess) throw E(401, 'Please login first'); return sess.sub; };
    const admin = () => { if (!isAdmin) throw E(403, 'Owner only'); };
    const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    const R = m + ' ' + route.replace(/\/$/, '');

    if (R === 'GET /products') return send(200, await q('select * from products order by id'));
    if (R === 'GET /config') return send(200, { shop: SHOP, upi: UPI });
    if (R === 'GET /me') { if (!sess) return send(200, { admin: isAdmin }); const r = (await q('select id,name,wallet from users where id=$1', [sess.sub]))[0]; return send(200, { ...(r || {}), admin: isAdmin }); }
    if (R === 'POST /auth/register') {
      const name = str(b.name, 60), phone = str(b.phone, 10, 10), pw = str(b.password, 100, 8); if (!/^\d{10}$/.test(phone)) throw E(400, 'Phone must be 10 digits');
      const id = rid('USR-'); await q('insert into users(id,name,phone,pw) values($1,$2,$3,$4)', [id, name, phone, hash(pw)]);
      return send(200, { id }, [cookie('sess', sign({ sub: id, exp: Date.now() + 6048e5 }), 604800)]);
    }
    if (R === 'POST /auth/login') {
      const id = String(b.id || '').trim().toUpperCase().slice(0, 20), k = ip + ':' + id; await limit(k);
      const r = (await q('select id,pw from users where id=$1', [id]))[0];
      if (!r || !check(String(b.password || ''), r.pw)) { await fail(k); throw E(401, 'Wrong User ID or password'); }
      await q('delete from tries where k=$1', [k]);
      return send(200, { id }, [cookie('sess', sign({ sub: id, exp: Date.now() + 6048e5 }), 604800)]);
    }
    if (R === 'POST /auth/logout') return send(200, {}, [cookie('sess', '', 0), cookie('adm', '', 0)]);
    if (R === 'POST /admin/login') {
      const k = ip + ':admin'; await limit(k);
      if (!ADMIN_USER || !ADMIN_PASSWORD || !(same(b.username, ADMIN_USER) & same(b.password, ADMIN_PASSWORD))) { await fail(k); throw E(401, 'Wrong owner credentials'); }
      await q('delete from tries where k=$1', [k]);
      return send(200, {}, [cookie('adm', sign({ role: 'admin', exp: Date.now() + 72e5 }), 7200)]);
    }
    // ---- orders: totals always recomputed from DB prices ----
    if (R === 'POST /orders') {
      const uid = me(), ids = Object.keys(b.items || {}).map(Number);
      if (!ids.length || ids.length > 50) throw E(400, 'Cart is empty');
      const rows = await q('select id,price from products where id=any($1)', [ids]); let sub = 0;
      for (const id of ids) { const p = rows.find(r => r.id === id), n = Number(b.items[id]); if (!p || !Number.isInteger(n) || n < 1 || n > 99) throw E(400, 'Invalid cart'); sub += p.price * n; }
      const disc = b.coupon ? Math.round(sub * 0.1) : 0, del = sub < 500 ? 40 : 0, total = sub - disc + del, id = rid('ORD-'), items = JSON.stringify(b.items);
      if (b.method === 'wallet') {
        const r = await q("with w as(update users set wallet=wallet-$3 where id=$2 and wallet>=$3 returning id) insert into orders(id,user_id,items,subtotal,discount,delivery,total,method,status) select $1,$2,$4::jsonb,$5,$6,$7,$3,'wallet','paid' from w returning id", [id, uid, total, items, sub, disc, del]);
        if (!r.length) throw E(400, 'Not enough deposit balance'); return send(200, { id, total });
      }
      await q("insert into orders(id,user_id,items,subtotal,discount,delivery,total,method,status) values($1,$2,$3::jsonb,$4,$5,$6,$7,'upi','pending')", [id, uid, items, sub, disc, del, total]);
      return send(200, { id, total });
    }
    if (R === 'POST /orders/utr') {
      const r = await q("update orders set utr=$1 where id=$2 and user_id=$3 and status='pending' and utr is null returning id", [UTR(b.utr), str(b.id, 20), me()]).catch(e => { throw e.code === '23505' ? E(409, 'This UTR was already used') : e; });
      if (!r.length) throw E(404, 'Order not found'); return send(200, {});
    }
    if (R === 'GET /orders') return send(200, await q('select id,total,method,status,created from orders where user_id=$1 order by created desc limit 50', [me()]));
    // ---- bookings: always filtered by owner id ----
    if (R === 'POST /bookings') {
      const uid = me(), date = str(b.date, 10, 10), svc = ['Bulk printing', 'Binding / lamination', 'Custom stationery order', 'Store pickup slot'], slots = ['10:00-12:00', '12:00-14:00', '16:00-18:00'];
      if (!/^\d{4}-\d\d-\d\d$/.test(date) || date < new Date().toISOString().slice(0, 10)) throw E(400, 'Pick a valid future date');
      if (!svc.includes(b.service) || !slots.includes(b.slot)) throw E(400, 'Invalid input');
      await q('insert into bookings(id,user_id,name,service,date,slot,notes,private) values($1,$2,$3,$4,$5,$6,$7,$8)', [rid('BK-'), uid, str(b.name, 60), b.service, date, b.slot, String(b.notes || '').slice(0, 300), !!b.private]); return send(200, {});
    }
    if (R === 'GET /bookings') return send(200, await q('select id,service,date,slot,private,status from bookings where user_id=$1 order by created desc limit 50', [me()]));
    // ---- deposits: credited only when the owner confirms ----
    if (R === 'POST /deposits') {
      const amt = Number(b.amount); if (!Number.isInteger(amt) || amt < 10 || amt > 50000) throw E(400, 'Amount must be ₹10 to ₹50,000');
      await q('insert into deposits(id,user_id,amount,utr) values($1,$2,$3,$4)', [rid('DEP-'), me(), amt, UTR(b.utr)]).catch(e => { throw e.code === '23505' ? E(409, 'This UTR was already used') : e; }); return send(200, {});
    }
    if (R === 'GET /deposits') return send(200, await q('select id,amount,status,created from deposits where user_id=$1 order by created desc limit 50', [me()]));
    // ---- owner only ----
    if (R === 'GET /admin/all') { admin(); const [orders, bookings, deposits, users, products] = await Promise.all([q('select id,user_id,total,method,utr,status,created from orders order by created desc limit 200'), q('select id,user_id,name,service,date,slot,notes,private,status from bookings order by created desc limit 200'), q('select * from deposits order by created desc limit 200'), q('select id,name,phone,wallet from users order by created desc limit 200'), q('select * from products order by id')]); return send(200, { orders, bookings, deposits, users, products, upi: UPI }); }
    if (R === 'POST /admin/confirm') {
      admin(); const type = ['orders', 'bookings', 'deposits'].includes(b.type) ? b.type : null, id = str(b.id, 20); if (!type) throw E(400, 'Invalid type');
      let r;
      if (type === 'deposits' && b.ok) r = await q("with d as(update deposits set status='credited' where id=$1 and status='pending' returning user_id,amount) update users set wallet=wallet+d.amount from d where users.id=d.user_id returning users.id", [id]);
      else r = await q(`update ${type} set status=$2 where id=$1 and status='pending' returning id`, [id, b.ok ? { orders: 'paid', bookings: 'confirmed' }[type] : 'rejected']);
      if (!r.length) throw E(409, 'Already processed'); return send(200, {});
    }
    if (R === 'POST /admin/product') { admin(); const p = Number(b.price); if (!Number.isInteger(p) || p < 1) throw E(400, 'Bad price'); await q('insert into products select coalesce(max(id),0)+1,$1,$2,$3,$4,$5 from products', [str(b.name, 60), p, str(b.category, 30), /^#[0-9a-f]{6}$/i.test(b.color) ? b.color : '#ffb703', str(b.art || 'New', 8)]); return send(200, {}); }
    throw E(404, 'Not found');
  } catch (e) { if (!e.c) console.error(e); send(e.c || 500, { error: e.c ? e.message : 'Server error' }); }
};
