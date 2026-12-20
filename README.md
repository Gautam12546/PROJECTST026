# Restro: a restaurant platform with table QR ordering

Any restaurant owner can open a shop on the platform for the configured plan price and period (defaults: **₹99 per 30 days**). Each restaurant gets its own page, menu, tables, QR codes, kitchen board, reviews and AI assistant. Guests order from a restaurant by scanning that restaurant's table QR code (or from its page, for takeaway).

Client and server are two independent apps that only talk over HTTP:

```
restro-ai/
├── client/   React + Vite + Tailwind web app      (port 3000)
├── server/   Express + MongoDB REST API           (port 5000)
└── docker-compose.yml   local MongoDB
```

## How it works

| Who | What they do |
| --- | --- |
| Restaurant owner | Signs up at `/register?as=owner`, creates a restaurant, is sent to its subscription screen, pays, then manages the activated restaurant. Can run up to 5 restaurants from one account (each has its own plan). |
| Guest | Scans a table QR (`/r/<restaurant>/table/<n>`) or opens `/r/<restaurant>`, orders dine-in or takeaway, follows the order, rates it afterwards. |
| Platform admin | Sees every restaurant and account, can suspend or restore a restaurant, uploads documents shared by all assistants. |

Plan rules (all enforced by the server):
- A new restaurant is **hidden** until payment is confirmed by the backend. Unpaid owners can only select a restaurant, view billing, retry payment, or sign out; management APIs independently enforce the active subscription.
- One payment keeps it live for `PLAN_PERIOD_DAYS` (30). Renewing adds time to what is left.
- When the plan ends, public pages show an unavailable message and new ordering stops. Restaurant data is kept; owners and staff lose management access until renewal is verified.
- Each restaurant has an independent plan. A payment for one restaurant never activates another.
- The platform charges owners only. Guests pay the restaurant at the table or counter, and the platform takes no commission.

## Table QR codes

The restaurant's permanent, globally unique slug is also its public restaurant ID. Owner > Table QR codes creates links in the form `/menu/<restaurant-slug>/<table-number>?token=<random-table-token>`. The slug and number identify the table; the random token is separately validated by the API and is required for table-specific actions such as Wi-Fi access and waiter/bill requests. The browser removes the token from the visible URL after reading it, and the app sends it in request bodies or headers rather than API URLs.

QR codes keep working after normal restaurant or menu edits and subscription renewal. Deactivating a table blocks new QR access and orders without deleting historical orders. Regenerating a token intentionally invalidates the previous printed code. Existing `/t/<token>` and legacy `/r/<slug>/table/<number>` QR links remain supported. Tables are isolated by restaurant and protected by a unique `{ restaurantId, number }` database index.

The QR manager supports individual and bulk table creation (up to 60 tables per restaurant), duplicate reporting, active-state filtering, search, table name/seat editing, PNG and PDF downloads, printable multi-card PDFs, print, and token rotation. Set `VITE_PUBLIC_URL` to the canonical frontend origin before printing codes.

## Owner workspace and staff access

The homepage is focused on restaurant onboarding: owners can open an account, create a restaurant, review the plan and learn how table QR ordering works. Use **Owner Login** or **Owner Signup** to reach the owner flow. Owner dashboard routes require authentication and are scoped to restaurants owned by that account.

Owners can invite staff from **Owner > Staff access**. Each invitation is single-use and expires after seven days. Staff sign in to the assigned restaurant only:

- **Manager** can manage menu, tables, restaurant details, analytics, kitchen orders and table-service requests.
- **Kitchen** can view orders and advance them through the kitchen workflow.
- **Floor** can view and resolve waiter calls and bill requests.

Staff permissions do not include restaurant payments, publishing, staff administration or restaurant-wide settings. Revoking access disables the account and its active sessions. Owner authentication and controls remain separate from staff access.

## Quick start

Requirements: Node 22.16+ and MongoDB 7 (Docker is the easiest way).

```bash
npm install                 # root helper (concurrently)
npm run install:all         # installs client and server
npm run db:up               # starts MongoDB in Docker (or use your own / Atlas)

cp server/.env.example server/.env
cp client/.env.example client/.env

npm run dev                 # API on :5000, web app on :3000
```

Open http://localhost:3000. In development the API adds a free sample restaurant, `spice-route`, on first start (`AUTO_SEED=true`). Payments run in **test mode** (nobody is charged) until you add Razorpay keys.

**Just want to see the design, with no database?** `npm run demo` starts the client alone with three sample restaurants kept in your browser. Sign in with the Guest, Owner or Admin buttons, or register a new owner and open a restaurant. Never enable demo mode on a real deployment.

### Create the platform admin

Put these in `server/.env`, restart the API, then clear the password again:

```
ADMIN_EMAIL=you@example.com
ADMIN_PASSWORD=a-unique-password-12+chars
```

Owners and guests register themselves. (`OWNER_EMAIL`/`OWNER_PASSWORD` can still pre-create an owner, which also becomes the owner of the sample restaurant.)

## Taking real payments (Razorpay)

1. Create a Razorpay account and copy the **Key ID** and **Key Secret** into `server/.env` (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`). Use test keys first.
2. In the Razorpay dashboard add a webhook to `https://YOUR-API/api/billing/webhook` for `payment.captured`, set a secret, and put it in `RAZORPAY_WEBHOOK_SECRET`. This activates the plan even if the owner closes the tab right after paying.
3. Restart the API. Owners now pay through Razorpay Checkout (UPI, cards, netbanking).

How it is protected: the server creates the Razorpay order and fixes the amount (`PLAN_PRICE_INR`); the browser cannot change the price. Checkout verification validates the signature and confirms the captured payment, amount, INR currency and associated order with Razorpay. The signed `payment.captured` webhook performs the same association checks and can recover activation if the owner closes Checkout. Payment references are recorded and duplicate events cannot extend a plan twice.

Without keys: development uses a clearly labelled test mode. In production, with no keys, owners see "Payments are not set up" and no plan can be activated. Test mode cannot be switched on in production.

## Guest payments: money goes to the restaurant that took the order

Two separate payments exist, and they use different Razorpay accounts:

| Payment | Who pays | Whose Razorpay account receives it |
| --- | --- | --- |
| Owner plan (₹99 / 30 days) | Restaurant owner | **The platform's** (the keys in `server/.env`) |
| Food order | Guest | **That restaurant's own** (keys the owner saves in Owner > Online payments) |

So an order at restaurant B settles only in B's Razorpay account and bank, an order at C only in C's. The platform never holds guests' money.

Guests can scan a table QR code and order without registering. The browser automatically receives a 30-day, HttpOnly guest-session cookie. Each order has a random ID and a separate high-entropy tracking token; only a hash of the token is stored on the server, while the browser keeps the token locally to authorize order details and payments. The guest session scopes **My orders** and real-time updates to that browser. Owner and staff sign-in is unchanged.

Scanning a table QR opens a restaurant-branded guest experience with the table preselected, search and dietary filters, a persistent cart, order tracking, waiter/bill requests, and restaurant-scoped Restro AI help. Guest navigation stays within that restaurant; the mobile bottom bar provides Menu, Cart, My Orders and Help. Order details can be printed or saved as a receipt.

How it works:

1. The owner opens **Owner > Online payments** and pastes their Razorpay Key ID and Secret (optionally a webhook secret). The server checks the keys with Razorpay, then stores them AES-256-GCM encrypted. The secret is never sent back to the browser.
2. Guests of that restaurant then see **Pay online** at checkout. The server creates the Razorpay order with *that restaurant's* keys and the total it calculates itself, so the browser cannot change the price.
3. The order stays **Awaiting payment** and is hidden from the kitchen until the payment is confirmed (checkout signature, or the restaurant's signed webhook). A confirmed payment from another restaurant's keys is rejected. If the guest closes the window they can pay or cancel from the order page.
4. Each confirmed payment creates one credit entry in that restaurant's wallet ledger, visible only to its owner in **Online payments**. This ledger records transactions; it does not hold or route funds. Razorpay settles directly to the restaurant's account.
5. Paid orders show **PAID ONLINE** on the kitchen board. Online payment is optional: restaurants without keys keep "pay at the counter / at the table".

Setup notes:

- Set `SECRETS_KEY` in `server/.env` (for example `openssl rand -base64 32`) and **never change it**, or saved keys cannot be decrypted. It is required in production.
- Optional webhook, per restaurant: `https://YOUR-API/api/billing/webhook/RESTAURANT-SLUG` for `payment.captured` (shown on the Online payments page). It confirms payments even if the guest closes the page.
- Refunds are made from the restaurant's own Razorpay dashboard. Paid orders cannot be cancelled in the app.
- Start with Razorpay **test** keys.
- Possible upgrade: Razorpay Route (linked accounts) lets the platform collect and split payments, but needs Razorpay approval and KYC for every restaurant. The current design avoids that.

## The built-in assistant ("Ask Restro")

It runs inside the server: **no API key, no OpenAI, no outside service, no cost per question.** It answers from the restaurant being asked about:

- **Menu**: diet (vegetarian, vegan, Jain, gluten-free, spicy, non-veg), budget ("under ₹300", "between 100 and 200"), category, price and prep time of a dish, cheapest or priciest, comparisons as a table, recommendations, most ordered dishes.
- **Restaurant details**: hours, address, phone, cuisine, how to pay, how to cancel.
- **Guest orders**: status of their own orders only.
- **Owners**: the live kitchen queue, today's orders and sales, best sellers, and how-to help (QR codes, adding dishes, Razorpay, plan renewal).
- **Documents** the owner uploads in AI studio (policies, FAQs, house rules, staff guidelines): found by keyword, answered with the source. "Owners only" documents are never shown to guests, and a restaurant never sees another restaurant's documents.
- **Pages and tickets**: "open the kitchen board" gives a link; a support ticket is only drafted and is sent after the person confirms.

It is rule-based, not a language model: it handles clear questions well and says "I couldn't find that" instead of guessing. Dietary tags are a guide, and it always tells guests with allergies to confirm with the staff. To use OpenAI instead, set `ASSISTANT_MODE=openai` and `OPENAI_API_KEY`.

## Configuration

| File | Variable | Meaning |
| --- | --- | --- |
| `server/.env` | `APP_ORIGIN` | Exact browser origin(s) of the client, comma separated. Used for CORS and CSRF checks. |
| | `MONGODB_URI` | Database connection string. |
| | `PLAN_PRICE_INR`, `PLAN_PERIOD_DAYS` | Price (default 99) and length (default 30 days) of one plan period. |
| | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Platform account for the owner plan. See above. |
| | `SECRETS_KEY` | Encrypts restaurants' saved Razorpay keys. Required in production; never change it. |
| | `COOKIE_SAMESITE` | `lax` when client and API share a site; `none` when they are on different sites (needs HTTPS). |
| | `TRUST_PROXY_HOPS` | Set to `1` behind one reverse proxy (Render, Railway, Nginx). |
| | `ASSISTANT_MODE` | `local` (default): the built-in assistant, no API key, nothing leaves your server. `openai`: OpenAI writes the answers (needs `OPENAI_API_KEY`). |
| | `OPENAI_API_KEY` | Only used with `ASSISTANT_MODE=openai`. Ignored otherwise. |
| `client/.env` | `VITE_API_URL` | Full API URL including `/api`. |
| | `VITE_PUBLIC_URL` | Public address of the site. Printed on the table QR codes, so set it before printing. |

### Deploying separately

1. **API on Render**: run the server start command (`npm start`). Set `NODE_ENV=production`, the Vercel origin in `APP_ORIGIN`, `MONGODB_URI`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `SECRETS_KEY`, and `TRUST_PROXY_HOPS=1`. Set `PLAN_PRICE_INR` and `PLAN_PERIOD_DAYS` if changing the defaults. Keep `SEED_SAMPLE_MENU` unset or `false`. If the API and web app are on different sites, set `COOKIE_SAMESITE=none`.
2. **Web app on Vercel**: set the project root to `client`, `VITE_API_URL=https://your-api.onrender.com/api` and `VITE_PUBLIC_URL=https://your-site.vercel.app`, then build with `npm run build`. `client/vercel.json` rewrites direct SPA routes, including scanned `/menu/<slug>/<table>?token=...` links, to `index.html`. Do not set `VITE_DEMO_MODE` in production; production builds disable browser-only demo mode.
3. In Razorpay, configure the webhook URL `https://your-api.onrender.com/api/billing/webhook` for `payment.captured` and use the same secret as `RAZORPAY_WEBHOOK_SECRET`.

### Upgrading an existing single-restaurant database

On start the API converts the old single restaurant into the first shop (same address, `spice-route` for the sample), attaches its menu, orders, staff and uploaded documents to it, and grants it one free plan period. Existing restaurant plan records and successful payment history are preserved; settled payment references are migrated for replay protection. If you use MongoDB Atlas vector search, recreate the `restro_chunks` index from `server/src/atlas-index.json` (it gained a `restaurantId` filter).

## API summary

```
GET  /api/plan                                     price, period, payment mode
GET  /api/restaurants?q=                           public directory (live restaurants only)
POST /api/restaurants                              owner: create a restaurant (hidden until paid)
GET  /api/my/restaurants                           owner: my restaurants
GET  /api/me/overview                              me, my orders, (admin: all restaurants and accounts)
POST /api/auth/guest-session                       create or renew an anonymous guest session
GET  /api/restaurants/:slug/state                  storefront data (owners also get orders and staff)
GET  /api/restaurants/:slug/reviews                real guest reviews
POST /api/restaurants/:slug/orders                 place an order (dine-in with table, or takeaway)
GET  /api/restaurants/:slug/orders/:id             customer: view own order with guest tracking token
PATCH /api/restaurants/:slug/orders/:id            kitchen status (owner) / rating (guest) / cancel
PUT  /api/restaurants/:slug, /tables               owner: details and categories, number of tables
POST|PATCH|DELETE /api/restaurants/:slug/menu...   owner: dishes
POST /api/restaurants/:slug/subscription           owner: start a plan payment
POST /api/restaurants/:slug/subscription/verify    owner: confirm the payment
POST /api/billing/webhook                          Razorpay webhook (owner plan)
POST /api/billing/webhook/:slug                    Razorpay webhook (that restaurant's orders)
PUT/DELETE /api/restaurants/:slug/payments         owner: connect / remove the restaurant's Razorpay keys
GET  /api/restaurants/:slug/payments/ledger        owner: that restaurant's guest payment ledger
POST /api/restaurants/:slug/orders/:id/pay         guest: start or restart payment of an order
POST /api/restaurants/:slug/orders/:id/pay/verify  guest: confirm the payment
PATCH /api/admin/restaurants/:slug                 admin: suspend or restore
POST /api/ai/chat                                  assistant, scoped to one restaurant (body.slug)
```

Every owner route checks that the signed-in user owns that restaurant, and every query is filtered by restaurant, so one restaurant can never read or change another's data.

## Tests

```bash
npm test             # server (no database needed) + client tests
npm run test:all     # also runs the API integration tests against MongoDB
```

`server/tests/platform.test.js` covers the multi-restaurant rules (hidden until paid, plan expiry, payment verification and webhook, isolation between restaurants, upgrade of old data) using an in-memory database stand-in. `integration.test.js` and `setup.test.js` need a real MongoDB (they start an in-memory one, which downloads MongoDB once).

## Notes

- Dish photos are not bundled. Add a photo link per dish in Owner > Menu, or keep the drawn plates.
- Sample contact details on the demo and sample restaurants are placeholders.
- Guests pay in the restaurant, or online if the restaurant connected Razorpay. The app never sees card details.
- Real Razorpay and MongoDB were not available where this was built. The payment logic is tested against an in-memory database and a stand-in gateway, so try it with Razorpay test keys before going live.
