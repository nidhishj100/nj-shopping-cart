# NJ Shopping Cart
Stationery shop: cart, UPI checkout, user-ID deposits, bookings (incl. private), owner dashboard (`/admin.html`).

## Setup (about 10 minutes)
1. Upload ALL these files to your GitHub repo (replace the old ones, keep the `api` folder).
2. Vercel > Add New Project > import the repo (no build command).
3. Vercel project > **Storage** > create **Neon Postgres** and connect it (adds `DATABASE_URL`).
4. Settings > Environment Variables: `SESSION_SECRET` (64 random chars), `ADMIN_USER`, `ADMIN_PASSWORD` (long), `UPI_ID=nidhishj100@oksbi`. See `.env.example`.
5. Redeploy. Tables and products are created automatically on the first request.
6. Open `/admin.html` and log in with your ADMIN_USER / ADMIN_PASSWORD.

## How payments work
Customer pays by UPI QR/link, enters the 12-digit UTR. You check your UPI app, then press Confirm. Deposits credit the wallet only on your confirm. Duplicate UTRs are rejected. Fully automatic confirmation needs a payment gateway such as Razorpay.
