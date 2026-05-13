# The Barbershop Inc. — Product Requirements

## Vision
A premium, masculine, frictionless "operating system" for The Barbershop Inc. — a luxury barbershop brand. Inspired by Uber, Apple Wallet, Starbucks Rewards, Equinox, Tesla, Cash App. Designed for hardworking men 25–45.

## Stack
- **Mobile**: Expo SDK 54, React Native, Expo Router (file-based)
- **Admin**: Same Expo app, web target only, routes under `/admin/*` (web responsive sidebar)
- **Backend**: FastAPI + MongoDB (Motor) — **modular structure** (`core/` + `routers/`)
- **Auth**: Email OTP (6-digit) + JWT (HS256, 30-day) + role-based access (`customer`, `barber`, `manager`, `admin`, `owner`)
- **Payments**: Stripe Checkout (test mode) for wallet top-ups
- **Email**: Pluggable provider (`EMAIL_PROVIDER=dev|resend|sendgrid`) — currently `dev` (logs OTP).
- **Design**: Gold-on-black luxury theme (`/app/design_guidelines.json`)

## Backend layout (after Iteration 3 refactor)
```
backend/
├── server.py                # thin FastAPI entrypoint + router mounting
├── seed.py                  # first-run seed data (barbers/services/admin)
├── core/
│   ├── config.py            # env loading + constants
│   ├── db.py                # Mongo client + helpers (uuid/utc/otp/referral)
│   ├── security.py          # JWT, auth deps (get_current_user / get_current_admin), write_audit
│   ├── email.py             # EmailSender abstraction (Dev/Resend/SendGrid)
│   ├── serializers.py       # serialize_user, serialize_booking
│   └── plans.py             # MEMBERSHIP_PLANS, RELOAD_BONUSES
└── routers/
    ├── auth.py              # /auth/send-otp, /auth/verify-otp, /me
    ├── barbers.py           # /barbers/*, /barber/dashboard
    ├── services.py          # /services
    ├── wallet.py            # /wallet/*, Stripe Checkout + simulate
    ├── bookings.py          # /bookings (CRUD + cancel)
    ├── checkins.py          # /bookings/checkin (NFC/geofence-ready)
    ├── memberships.py       # /memberships, /memberships/subscribe
    ├── notifications.py     # /notifications/*
    └── admin.py             # /admin/*
```

## Iteration 1 (Customer + Barber view)
1. Welcome / Email OTP / JWT auth
2. Home dashboard with animated Barber Availability Radar, wallet/membership glance, next-appointment QR
3. Wallet with reload bonuses ($100→$110, $250→$285, $500→$600), Stripe Checkout + Demo simulate
4. Booking flow (service → barber → day → time → confirm)
5. Appointment + QR check-in code
6. 4-tier Memberships (Gentleman $49, Executive $99, Black Tie $199, Founders Club $499)
7. Profile, Notifications feed, Barber dashboard mode

## Iteration 2 (Admin Web Dashboard — current)
Available at `/admin/*` on the web target. Sidebar nav on desktop, chip nav on mobile.

### Admin Auth
- Same Email OTP flow; backend checks role ∈ {admin, owner, manager}
- Default admin seeded: `admin@bbs.com` (change via ADMIN_EMAIL env)
- After OTP, admin users auto-route to `/admin`; non-admins blocked.

### Admin Screens
1. **Overview** — KPIs (customers, members, today bookings, today revenue, MRR, ARR, wallet float, month revenue) + 7-day revenue bar chart + membership tier breakdown.
2. **Bookings** — filter by status, change status (check-in / complete / cancel) with audit.
3. **Customers** — search by email/name, view, **wallet-adjust modal** (delta + required reason → audit).
4. **Barbers** — full CRUD with availability status, walk-in toggle, rating, specialties.
5. **Services** — full CRUD with pricing in USD, duration, description.
6. **Memberships** — list of active subscribers + MRR / ARR / ARPU KPIs and per-tier breakdown.
7. **Wallet activity** — all transactions with user attribution.
8. **Broadcast** — send notification to all/members/non-members with live preview.
9. **Reports** — 30-day revenue line chart, 30-day bookings bar chart, top barbers, tier breakdown.
10. **Staff & roles** — promote any signed-up user to manager; change role inline; admin/owner only can grant admin/owner.
11. **Audit log** — every sensitive action logged with admin email, action, target, details, timestamp.

### Audit-tracked actions
`booking.update`, `wallet.adjust`, `barber.create/update/delete`, `service.create/update/delete`, `broadcast.send`, `role.change`

## MOCKED / Dev-only
- 📧 **Email OTP send** — MOCKED via `DevEmailSender` (logs OTP, frontend reads `dev_otp` from response). Swap by setting `EMAIL_PROVIDER=resend` or `EMAIL_PROVIDER=sendgrid` in `/app/backend/.env` and providing the matching API key — skeletons live in `core/email.py`.
- 💳 **Stripe API key** — placeholder `sk_test_emergent`. Replace with real Stripe test key.
- 🔔 **Push notifications** — in-app feed only. Firebase wiring deferred.
- ⚡ `/api/wallet/topup/simulate` — dev-only instant-credit path; remove in prod.

## Smart Business Enhancements
1. **Wallet float + tiered reload bonuses** convert one-off spenders into prepaid members.
2. **MRR-visible Admin KPIs** make membership tier optimization data-driven (ARPU, tier breakdown).
3. **Audit log** unlocks safe delegation to managers — the founder can grant staff access without losing oversight.

## Next phases (architecture-ready)
- Firebase Cloud Messaging push (next priority)
- Resend/SendGrid wired into `core/email.py` (skeleton present)
- Apple/Google Wallet passes
- NFC tap-to-check-in (extend `routers/checkins.py`)
- Multi-location / franchise (`location_id` on barbers, bookings, transactions)
- Customer profile drill-down from admin Customers table
- Reports CSV export
