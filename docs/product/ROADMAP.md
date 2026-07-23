# SmartCatalogue AI — Development Roadmap

> **Phase:** 9 of 10 — Development Roadmap
> **Status:** DRAFT — awaiting stakeholder approval
> **Depends on:** [FEATURE_BREAKDOWN.md](FEATURE_BREAKDOWN.md) (Blocks B0–B4) · [FOLDER_STRUCTURE.md](../architecture/FOLDER_STRUCTURE.md) (approved)
> **Scope:** MVP delivery (Blocks B0–B4) to GA, with parallel workstreams, gates, long-lead items, and release plan. P2/FUT sequencing previewed.

---

## 1. Planning assumptions (state so you can adjust)

- **Cadence:** 2-week sprints. Estimates are **relative effort**, not fixed calendar dates — the elapsed time scales with team size (§3).
- **Baseline team:** ~8 people (§3). A leaner team stretches the timeline roughly linearly on the critical path; more engineers compress the *parallel* tracks, **not** the critical path (Brooks's law — adding people to feed→notifications doesn't make catalogue finish faster).
- **Reference timeline (baseline team):** **~32 weeks (~16 sprints) to GA.** This is a genuinely large product (4 surfaces, 1 backend); this is a realistic MVP-to-GA, not a demo.
- **Approach:** build **bottom-up along the flywheel critical path** (Phase 3), each milestone independently demoable, feature-flagged, with tests + security gates as Definition-of-Done (not a phase at the end).

---

## 2. Workstreams (parallel tracks)

| WS | Track | Primary owner(s) |
|---|---|---|
| **WS-P** | Platform/Backend (NestJS, DB, APIs, workers) | Backend eng ×2 |
| **WS-M** | Mobile (Flutter shared packages + Admin & Customer apps) | Flutter eng ×2 |
| **WS-W** | Web (dashboard + super-admin) | Frontend eng ×1 |
| **WS-I** | Infra/DevOps (Terraform, CI/CD, envs, observability) | DevOps ×1 (shared) |
| **WS-D** | Design (design system, screens, handoff, QA) | Designer ×1 (front-loaded) |
| **WS-Q** | QA & Security (test automation, RBAC/negative suites, load, pen test) | QA ×1 (ramps up) + Lead |

API-first contracts (Phase 6) + generated SDKs (Phase 8) are what let WS-P, WS-M, WS-W run in parallel against the same spec instead of serially.

---

## 3. Team shape & scaling

**Baseline (~8):** 1 Tech Lead/Architect · 2 Backend · 2 Flutter · 1 Web · 1 DevOps (shared) · 1 Designer (front-loaded) · 1 QA (ramps) — plus PM/Product (you). Design front-loads in M0–M1 then supports; QA ramps from M1.

| Scenario | Team | GA (approx) | Notes |
|---|---|---|---|
| **Lean** | ~5 (1 lead, 2 BE, 1 Flutter, 1 fullstack/DevOps) | ~44–48 wks | Serial pressure on mobile + web; designer contract |
| **Baseline** | ~8 | **~32 wks** | The plan below |
| **Funded** | ~12 (+1 BE, +1 Flutter, +1 Web, dedicated DevOps) | ~24–26 wks | Compresses parallel tracks; critical path floor ~22 wks |

---

## 4. Milestones (M0–M6)

Each milestone lists scope (feature IDs from Phase 3), the workstreams engaged, and a hard **exit gate** (no gate = no progression).

### M0 — Foundation & Walking Skeleton · Sprints 1–2 (wks 1–4) · Block B0
**Scope:** infra baseline (Terraform: VPC, Aurora, Redis, S3, ECS; Cloudflare) · CI/CD with test+lint+security gates · `common/` (auth, RBAC, tenancy+RLS, DB, cache, queue, events, http envelope, observability) · DB migration framework · **design system v1** (tokens→theme, core components) · Flutter app shells + web shell · generated-SDK pipeline.
**WS:** I, P, D, M, W. **Long-lead kickoff:** WhatsApp BSP + Razorpay applications started now (§6).
**Exit gate:** ✅ a `CUSTOMER` token → `403` on a stub admin endpoint (RBAC negative suite runs in CI) · ✅ signed-URL upload works · ✅ a job runs on the queue · ✅ an event lands in the pipeline · ✅ blue/green deploy to `staging` is green · ✅ local `docker-compose` stack boots.

### M1 — Catalogue & QR (first shippable) · Sprints 3–5 (wks 5–10) · Block B1
**Scope:** F-BIZ (profile/onboarding), F-TEAM, F-CAT-1..5 (categories, collections, products, media, specs, flags), F-OFFER-1, F-QR-1/2 (permanent QR + **deferred deep linking** via Branch/Install-Referrer), F-SEARCH-1/2 (+ global search start). Admin app + web catalogue management; Customer app browse/scan.
**WS:** P, M, W, D, Q. **Play Console + app identities** set up now.
**Exit gate:** ✅ end-to-end **scan QR → deep-link into business → browse → filter/search → download brochure → contact** on a device · ✅ product plan-cap enforced · ✅ deferred deep link verified on fresh install · ✅ **Internal Alpha** build distributed (internal testers).

### M2 — Engagement I: Feed & Follow · Sprints 6–8 (wks 11–16) · Block B2 (part 1)
**Scope:** F-FOLLOW-1, F-FEED-1..5 (composer, lifecycle draft/schedule/pin/archive, auto-post, engagement like/comment/share/bookmark/report, home feed), realtime feed deltas (WS gateway).
**WS:** P, M, W, Q.
**Exit gate:** ✅ **follow → home feed → like/comment/share/bookmark** works across apps · ✅ scheduled post publishes via scheduler · ✅ realtime engagement counts update · ✅ optimistic like/follow with offline retry.

### M3 — Engagement II: Community & CRM · Sprints 9–10 (wks 17–20) · Block B2 (part 2)
**Scope:** F-COMM-1/2 (threads/replies/reactions/mentions/report + moderation: hide/delete/pin/mute/ban + queue), F-CRM-1..3 (records, consent, VIP/segments), F-CUST-1/2 (profile, favourites, share, **inquiry/quote**).
**WS:** P, M, W, Q.
**Exit gate:** ✅ community post→reply→moderate (ban blocks writes) · ✅ consent-gated CRM fills from real events · ✅ consent revoke + data export/delete works · ✅ **Closed Beta** with a handful of friendly real businesses (content side of the loop live).

### M4 — Communication: Notifications (flywheel closed) · Sprints 11–13 (wks 21–26) · Block B3
**Scope:** F-NOTIF-1..7 — targeting (Everyone/Followers/Category/VIP/None), **async fan-out engine** (queue, retries, DLQ, idempotent dedup), channels **Push (FCM) · Email (SES) · WhatsApp (official API + approved templates)** · In-app center, preferences+consent enforcement, delivery/open/CTR tracking, scheduled sends, trigger hooks from publish.
**WS:** P (heavy), M, W, Q. **WhatsApp templates submitted for approval early in M4** (approval latency).
**Exit gate:** ✅ **publish post → target followers → async fan-out on 4 channels honoring per-channel consent/prefs → deep-link back → open/CTR recorded** · ✅ idempotent (retry never double-sends) · ✅ load test: 100k-recipient fan-out completes within SLO without impacting API p95 · ✅ **Public Beta** opens.

### M5 — Monetize & Operate · Sprints 14–15 (wks 27–30) · Block B4
**Scope:** F-ANALYTICS-1 (dashboard from rollups), F-BILLING-1/2 (plans, server-enforced limits end-to-end, Razorpay/Stripe subscription + webhooks), F-SET-1 (settings), F-PLAT-1 (super-admin: verification, moderation, flags, audit, billing oversight).
**WS:** P, M, W, Q.
**Exit gate:** ✅ owner sees analytics + usage-vs-limits, upgrades plan, payment lifecycle via webhook · ✅ limits enforced across catalogue/notifications · ✅ super-admin can verify/moderate/flag · ✅ **GA candidate**.

### M6 — Hardening & Launch · Sprint 16 (wks 31–32)
**Scope:** external **security review / pen test** + fixes, **performance/load** pass against all SLOs, **accessibility** audit (WCAG 2.2 AA), observability/alerting/runbooks, DR/backup drill, **Play Store production submission** (customer app; review lead time), docs finalization, compliance sign-off (DPDP/GDPR, WhatsApp policy).
**WS:** Q (heavy), P, I, all.
**Exit gate:** ✅ no critical/high vulns open · ✅ SLOs met under load · ✅ a11y AA · ✅ Play approval · ✅ **GA**.

---

## 5. Timeline (Gantt)

```mermaid
gantt
    dateFormat  YYYY-MM-DD
    axisFormat  W%W
    title SmartCatalogue AI — MVP to GA (baseline ~8-person team, 2-wk sprints)

    section Foundation
    M0 Foundation + skeleton        :m0, 2026-08-01, 4w
    section Catalogue
    M1 Catalogue & QR (Alpha)       :m1, after m0, 6w
    section Engagement
    M2 Feed & Follow                :m2, after m1, 6w
    M3 Community & CRM (Closed Beta) :m3, after m2, 4w
    section Communication
    M4 Notifications (Public Beta)  :m4, after m3, 6w
    section Monetize
    M5 Billing/Analytics/Admin      :m5, after m4, 4w
    section Launch
    M6 Hardening & GA               :m6, after m5, 2w

    section Long-lead (parallel)
    WhatsApp BSP + template approval :lead1, 2026-08-01, 20w
    Razorpay/Stripe KYC & setup      :lead2, 2026-08-01, 8w
    Play Console + review buffer     :lead3, 2026-08-15, 6w
```
*(Start date illustrative; the sequence and durations are the plan.)*

---

## 6. Long-lead items — start in M0/M1, not when first needed

A classic delivery failure is discovering third-party onboarding latency at the moment you need the feature. We front-load:
- **WhatsApp Business API:** BSP selection, Meta business verification, phone number, **template approval** — weeks of latency. Start M0; have templates approved before M4.
- **Payments (Razorpay/Stripe):** KYC/business verification. Start M0; ready by M5.
- **Google Play Console:** developer account, app identities, data-safety declarations, **production review lead time**. Start M1; submit early in M6.
- **Apple (deferred):** not on MVP path; noted for iOS fast-follow.

---

## 7. Critical path & parallelization

**Critical path (cannot be parallelized away):** `M0 Auth/RBAC/DB → M1 Catalogue → M2 Feed/Follow → M4 Notifications → M6 GA`. This is the flywheel; it sets the timeline floor.
**Parallel around it:** Web dashboard (WS-W) trails backend by ~1 sprint per module using the shared SDK; Design (WS-D) runs a sprint ahead of build; Community/CRM (M3) can partially overlap M2 with a second backend pair; Analytics (M5) can start ingesting events as soon as the pipeline exists (M0) even though the dashboard ships later.
**Adding people helps the parallel tracks, not the critical path** — hence the funded scenario floors at ~22 weeks.

---

## 8. Release strategy

| Stage | When | Audience | Purpose / gate |
|---|---|---|---|
| **Internal Alpha** | end M1 | team + internal testers | catalogue + QR works on device |
| **Closed Beta** | end M3 | ~5–15 friendly real businesses | validate engagement loop content side; gather feedback |
| **Public Beta** | end M4 | invited/waitlist businesses + public Customer app (beta track) | flywheel closed; measure activation + return-visit (North Star inputs) |
| **GA** | end M6 | open | hardened, compliant, Play production |

Feature flags decouple deploy from release throughout (each milestone ships dark, enabled per cohort).

---

## 9. Delivery gates (Definition of Done, every milestone)

Nothing is "done" until: code + **unit + integration tests** green in CI · **RBAC negative tests** pass · input validation · analytics events emitted · a11y baseline on customer surfaces · design-QA vs Figma · security notes reviewed (OWASP checklist) · docs updated · feature-flagged · observability in place. (Per your Phase-10 rules — QA is continuous, M6 is *additional* hardening, not the first time we test.)

---

## 10. Risk management & buffers

| Risk | Mitigation in the plan |
|---|---|
| WhatsApp/template approval slips | Front-loaded in M0; M4 can ship Push+Email first, WhatsApp enabled by flag when approved |
| Notification scale surprises | Dedicated load-test gate in M4; fan-out isolated in worker tier |
| Scope creep (50-feature brief) | Strict MVP cut + flags; P2/FUT explicitly out (Phase 2 §18) |
| Beta feedback forces rework | Closed beta at M3 (before communication build) surfaces UX issues early |
| Team ramp / key-person | Shared SDK + docs + CODEOWNERS reduce bus factor; ~10% sprint buffer assumed |
| Play review rejection | Submit early in M6 with buffer; data-safety prepped in M1 |

A ~10% buffer is baked into milestone durations; unplanned work and beta fixes draw from it.

---

## 11. Metrics watched *during* the build

Instrument from M0 so we're not flying blind at launch: activation funnel (business setup → publish → QR), scan→follow rate, feed engagement, notification delivery/open/CTR, crash-free sessions, API p95, error budgets. These feed the PRD's North Star (MAEB) the day beta opens.

---

## 12. Post-MVP preview (P2 → FUT, sequenced)

After GA, in rough priority (detailed in a future planning cycle):
1. **iOS Customer app** (Flutter → low marginal cost), variants/stock, reviews, campaign builder, AI/semantic search, rich post types, announcement channels, auto-segments, deeper analytics.
2. **Commerce fork** (Inventory → Orders → Payments → Shipping) as its **own bounded context/service** — the biggest post-MVP initiative; seams already in place (Phase 4 §9).
3. AI (descriptions, chatbot, ranked feed), Loyalty/Affiliate, Marketplace, live/video commerce, AR, full multi-language, SMS/Telegram channels.

---

## 13. Traceability & Next Phase

- Milestones consume Phase-3 blocks/features, build on the Phase-8 skeleton, and are gated by Phase-2 acceptance criteria + Phase-10 quality rules.
- **Phase 10 (Implementation)** starts at **M0 / Block B0**: infra + `common/` foundation + design system + app shells + CI, before any feature module.

**This document is the approval gate.** On approval I proceed to **Phase 10 — Implementation**, beginning with M0 (Foundation). Because Phase 10 is large and continuous, I'll also propose *how* we run it (increment size, review rhythm) when you approve. I won't proceed until you say so.

---

*End of Phase 9 — Development Roadmap (Draft v0.1).*
