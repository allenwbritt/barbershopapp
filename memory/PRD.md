# The Barbershop Inc. — Product Requirements (MVP)

## Vision
A premium, masculine, frictionless "operating system" mobile app for The Barbershop Inc. — a luxury barbershop brand. Inspired by Uber, Apple Wallet, Starbucks Rewards, Equinox, Tesla and Cash App. Designed for hardworking men 25–45 who value image and routine.

## Tech Stack (MVP, this session)
- **Mobile**: Expo SDK 54, React Native, Expo Router (file-based)
- **Backend**: FastAPI + MongoDB (Motor)
- **Auth**: Email OTP (6-digit) + JWT (HS256, 30-day)
- **Payments**: Stripe Checkout (test mode) for wallet top-ups
- **Storage**: SecureStore (mobile) / localStorage (web)
- **Design**: Gold-on-black luxury theme per `/app/design_guidelines.json`

## Implemented MVP Features
1. **Welcome / Onboarding** — premium hero with masthead, Get Started CTA.
2. **Email OTP Auth** — send OTP, verify, JWT issuance, auto-create user.
   - DEV MODE: dev_otp returned in response & shown to tester. MOCKED email send.
3. **Home Dashboard** — greeting, wallet glance, membership glance, next-appointment QR card, **Barber Availability Radar** (animated pulse rings + status legend), quick actions, barber roster.
4. **Wallet** — Apple-Wallet-styled balance hero, reload tiles with bonuses (+$10 on $100, +$35 on $250, +$100 on $500), Stripe Checkout via expo-web-browser, demo (no-card) reload, transaction history.
5. **Booking** — service → barber → day → time slot → confirm in <30 seconds.
6. **Appointment Detail** — full info + **QR check-in code** (native QR + 7-char fallback), check-in button, cancel.
7. **Memberships** — 4 tiers (Gentleman $49, Executive $99, Black Tie $199, Founders Club $499). Gradient tier cards. Wallet-pay subscription.
8. **Profile** — avatar with initials, tier badge, stats (visits/points/wallet), referral code copy, history, sign out.
9. **Notifications** — feed with unread badge on home, mark-as-read.
10. **Barber Dashboard** — accessible from profile/home. Shows barber identity, earnings today, walk-in queue, today's schedule.

## Backend APIs (`/api` prefix)
- `POST /auth/send-otp`, `POST /auth/verify-otp`
- `GET /me`, `PATCH /me`
- `GET /barbers`, `GET /barbers/{id}`, `GET /services`
- `GET /wallet`, `POST /wallet/topup`, `POST /wallet/topup/verify`, `POST /wallet/topup/simulate` (dev only)
- `GET /bookings`, `POST /bookings`, `GET /bookings/{id}`, `POST /bookings/{id}/cancel`, `POST /bookings/checkin`
- `GET /memberships`, `POST /memberships/subscribe`
- `GET /notifications`, `POST /notifications/{id}/read`
- `GET /barber/dashboard`

## MOCKED / Dev-only
- **Email sending is MOCKED** (logs OTP + returns it in response when DEV_MODE=true). For production: integrate Resend or SendGrid.
- **Demo wallet reload** (`/wallet/topup/simulate`) credits without payment; remove in prod.
- **Push notifications**: in-app feed only. Backend triggers ready; integrate Firebase later for native push.

## Future (architecture-ready)
- Resend/SendGrid email OTP (replace dev mode)
- Firebase Cloud Messaging push
- NFC tap-to-check-in, geofencing, facial recognition
- Apple/Google Wallet pass passes
- Multi-location / franchise (add `location_id` to barbers, bookings)
- Admin dashboard (separate web app)
- AI scheduling and recommendations

## Smart Business Enhancement
The wallet's **tiered reload bonus** drives bigger preloads (+$100 on $500 = 20% boost), and the **Founders Club tier** at $499/mo creates a recurring premium revenue stream — together transforming customers from per-haircut spenders to high-LTV members.
