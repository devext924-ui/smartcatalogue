# SmartCatalogue AI — UI/UX Design

> **Phase:** 7 of 10 — UI/UX
> **Status:** DRAFT — awaiting stakeholder approval
> **Depends on:** [USER_STORIES.md](../product/USER_STORIES.md) · [API_DESIGN.md](../architecture/API_DESIGN.md) (approved)
> **Scope:** Design system + IA/navigation + key screens + journeys for the three human surfaces (Customer app, Admin app, Web dashboard) and a note on Super-admin. High-fidelity visual mockups are an optional add-on (§16).

---

## 1. Design philosophy

The product is **"Instagram meets LinkedIn for businesses, with the reach of WhatsApp."** The UX must resolve a tension: **effortless for non-technical owners** (Rajesh) *and* **engaging enough that customers return** (Priya). Five principles:

1. **Content is the hero.** Products and posts are visual; chrome recedes. Big imagery, generous whitespace, minimal borders.
2. **One-tap to value.** The two money-moments — customer *scan→follow* and admin *create→notify* — are each ≤ 2 taps from anywhere. Nothing important is buried.
3. **Progressive disclosure.** An owner sees "Add product / Post / Send" first; power features (segments, analytics depth, bulk ops) reveal on demand. The web dashboard carries the heavy tooling; the app carries capture + quick actions.
4. **Trust by design.** Verification badges, clear consent prompts, visible unsubscribe, honest empty states. Trust is a UI feature (PRD §13).
5. **Fast and forgiving.** Skeleton loaders, optimistic actions (like/follow), offline tolerance, undo over confirm-dialogs where reversible.

---

## 2. Brand & visual identity

- **Personality:** modern, credible, energetic — premium enough that an SMB looks as good as a big brand, friendly enough not to intimidate.
- **Logomark direction:** a QR-derived glyph fused with a "catalogue card" — a single mark that reads at 24px (app icon) and on a printed QR frame.
- **Voice:** plain, encouraging, action-oriented. "Post your new arrival" not "Create content entity." Localized first-language friendly (D8).

---

## 3. Design tokens

Tokens are the single source of truth, mapped 1:1 into Flutter `ThemeData`/Material 3 and the web CSS variables (§17). Both **light and dark** themes are first-class.

### 3.1 Color — semantic tokens (light / dark)

| Token | Light | Dark | Use |
|---|---|---|---|
| `brand/primary` | `#4F46E5` | `#8B85F0` | primary actions, active nav |
| `brand/primary-container` | `#EEF0FF` | `#2A2A55` | selected states, tonal buttons |
| `accent/offer` | `#F97316` | `#FB923C` | offers, sale badges (energy) |
| `success/price` | `#059669` | `#34D399` | prices, in-stock, positive metrics |
| `warning` | `#D97706` | `#FBBF24` | limits nearing, drafts |
| `danger` | `#DC2626` | `#F87171` | destructive, errors, over-limit |
| `bg/base` | `#FFFFFF` | `#0E0E12` | app background |
| `bg/subtle` | `#F7F7FB` | `#17171F` | cards, sections |
| `border` | `#E6E6EF` | `#26263200` | hairlines |
| `text/primary` | `#14141B` | `#F4F4F8` | headings/body |
| `text/secondary` | `#5B5B6B` | `#A6A6B4` | captions, meta |
| `verified` | `#2563EB` | `#60A5FA` | verification badge |

Palette validated for **WCAG AA** contrast on text/background pairs; offer/success/danger never rely on hue alone (icons + labels accompany color — §14).

### 3.2 Typography
- **Family:** Inter (UI) + a rounded display face for headings; system fallback. Full multi-script support (Latin + Devanagari etc.) for D8.
- **Scale (dp):** Display 28/34 · H1 22/28 · H2 18/24 · Body 15/22 · Label 13/18 · Caption 12/16. Weights 400/500/600/700.

### 3.3 Spacing, radius, elevation, motion
- **Spacing:** 4-pt base → 4/8/12/16/20/24/32/40. Screen padding 16.
- **Radius:** `sm 8` (chips) · `md 12` (cards/inputs) · `lg 20` (sheets) · `full` (avatars/FAB).
- **Elevation:** flat by default; shadow only for floating (FAB, sheets, menus). Cards use `bg/subtle` + hairline, not heavy shadows.
- **Motion:** 150ms micro (taps/toggles), 250ms standard (nav/sheet), 400ms emphasized (hero). Easing standard/decelerate. Reduced-motion respected.
- **Touch targets:** ≥ 48×48dp.

---

## 4. Component library (shared, themed)

Atoms → organisms, one library reused across both Flutter apps (and mirrored on web):
- **Atoms:** Button (primary/tonal/text/danger), Chip/Filter, Input, Badge (verified/flag/offer), Avatar, Skeleton, Toast/Snackbar (with Undo), IconButton, Switch.
- **Molecules:** ProductCard, PostCard (media + engagement bar), OfferBanner, BusinessHeader (logo/cover/follow), StatTile, EmptyState, ListItem, BottomSheet, SegmentedControl, SearchBar+Filters, MediaGallery, CTAButtonBlock.
- **Organisms:** FeedList (home + business), Catalogue grid + filter bar, PostComposer, NotificationComposer (audience+channel picker), CommentThread, CRM table, AnalyticsDashboard, PlanUsageMeter.
- **Global patterns:** loading skeletons per screen, error card with retry, offline banner, permission/consent sheets, bottom-sheet action menus, pull-to-refresh, infinite scroll (cursor pagination from API §2).

---

## 5. Information architecture — cross-surface map

```
CUSTOMER APP (Flutter, bottom-nav, consume-only)
 ├─ Home (aggregated feed of followed businesses)
 ├─ Discover (global search, categories, scan QR)
 ├─ [Scan]  (center action — camera)
 ├─ Saved (favourites + bookmarks)
 └─ Profile (me, notifications, consents, prefs, settings)
      └─ Business Profile (from scan/search) → Catalogue · Feed · Offers · Community · Follow · Contact

ADMIN APP (Flutter, capture + quick actions)
 ├─ Home (today: stats snapshot, quick actions, recent activity)
 ├─ Catalogue (products, categories, collections, offers)
 ├─ [Create]  (center FAB — Product | Post | Offer | Notify)
 ├─ Engage (Feed, Community moderation, Notifications)
 └─ More (CRM, Analytics, Team, QR, Settings, Subscription)

WEB DASHBOARD (responsive, power tooling)
 └─ Left nav: Dashboard · Catalogue · Feed · Notifications · CRM · Analytics ·
              Community · Campaigns · Team · QR · Billing · Settings
 (Everything the app does + bulk import, deep analytics, campaign builder)

SUPER-ADMIN (web) — Businesses/Verification · Moderation · Flags · Billing · Audit
```

**Parity with intent (PRD §7):** app = fast capture on the go; web = heavy lifting. Same capabilities, ergonomics tuned per surface.

---

## 6. Customer app — screens & flows

### Screen inventory
- **Onboarding/Auth:** splash → value carousel (skippable) → phone/Google → OTP. *Browsing never requires login;* auth prompted only at follow/favourite/comment.
- **Home:** aggregated feed (PostCards), pull-to-refresh, empty state → "Discover businesses to follow."
- **Discover:** global search (business/product tabs), category browse, trending, **Scan** entry.
- **Scan:** camera + torch; resolves via `/public/resolve` → Business Profile (deferred-link on install, US-QR-2).
- **Business Profile:** header (logo/cover/verify/follow), tabs — Catalogue · Feed · Offers · Community · About/Contact.
- **Catalogue:** grid, filter bar (category/price/flags), sort; ProductCard → **Product Detail** (media gallery, specs table, price/discount, favourite, share, **Request Quote**, contact, related).
- **Post Detail:** media, like/comment/share/bookmark/report, attached product/offer CTA.
- **Community:** threads/replies, react, image reply, mention; report.
- **Saved:** favourites + bookmarks tabs.
- **Profile & Settings:** edit profile, **Notifications center**, **Notification preferences** (per business/channel), **Consents** (view/revoke), data export/delete, language, theme.

### Key journeys (annotated)
**J1 — Scan → Browse → Follow (the wedge, ≤ 30s, PRD G3)**
`Scan QR → Business Profile (no login) → browse Catalogue → tap Follow → auth prompt (first time) → Followed ✓ → consent sheet ("Get updates from Rajesh Electronics? Push/WhatsApp") → done.` Follow is optimistic; consent is explicit and granular (never pre-checked dark patterns).

**J2 — Discover → Favourite → Notified → Return**
`Discover search → Product Detail → Favourite (auth) → later: push "Price drop on your saved item" → deep-link back to Product Detail.` Closes the flywheel on the customer side.

**J3 — Ask in Community**
`Business Profile → Community → New question (auth) → business replies → notification → thread.`

---

## 7. Admin app — screens & flows

### Screen inventory
- **Auth/Onboarding:** register business → guided setup checklist (logo, first category, first product, get QR) → "You're live" with QR share. Targets PRD G1 (< 15 min to publish).
- **Home (Today):** stat snapshot (views/followers/engagement), **quick actions** (Add product, New post, Send update), recent activity, plan-usage nudge.
- **Catalogue:** product list (search/filter), Product editor (media-first, price/discount, specs, flags, status), Categories & Collections managers, Offers.
- **Create (center FAB):** action sheet → Product / Post / Offer / Notification.
- **Post Composer:** media/text/link blocks, attach product/collection/offer, add CTA, then **Publish** with an inline **Notify** step (audience + channels + WhatsApp template) — the flywheel in one screen (API §8).
- **Engage:** Feed (published/scheduled/drafts/pinned), Community moderation (queue, mute/ban/pin), Notifications (list, status, stats).
- **More:** CRM (contacts, segments, VIP tag), Analytics dashboard, Team (invite/roles), QR (view/download/print frame), Settings (branding, notif policy, auto-post defaults), Subscription (plan, usage vs limits, upgrade).

### Key journeys (annotated)
**J4 — First-run to live (< 15 min, PRD G1)**
`Register → setup checklist → add product (photo → title → price) → "Generate my QR" → share/print → live.` Checklist gives momentum; each step is skippable but nudged.

**J5 — Create → Notify (the flywheel, ≤ 2 taps, PRD G2)**
`Create (FAB) → Post → compose → Publish → Notify sheet: audience "Followers" + channels [Push, WhatsApp] → estimated reach shown → Send.` Fan-out is async; a toast confirms "Sending to ~8,400 followers." Status visible under Notifications.

**J6 — Plan limit hit**
`Add product beyond cap → inline PlanUsageMeter turns amber → block sheet "You've reached 50 products on Free — upgrade to add more" → Subscription.` Never destructive, always an upgrade path (US-BILLING-1).

---

## 8. Web dashboard — layout & responsive

- **Shell:** persistent left nav + top bar (business switcher, search, notifications, account). Content area with page-level tabs.
- **Power surfaces only web has (or does better):** **bulk product import** (upload → column map → validation preview → commit), **deep analytics** (funnels, cohorts, exports), **campaign builder**, large CRM tables with filters/segments, multi-select moderation.
- **Responsive breakpoints:** `≥1280` full (nav + content + side panel) · `768–1279` collapsible nav · `<768` mobile-web (nav → drawer, tables → cards) so an owner can also manage from a phone browser.
- Uses the **same design tokens & component semantics** as the apps (one design language, three surfaces).

---

## 9. Super-admin (internal, web)

Utilitarian, dense, audited. Businesses & verification queue, platform moderation, feature-flag console (with rollout controls), billing oversight, audit-log viewer. Visually differentiated (distinct top-bar) so staff never confuse it with a tenant dashboard.

---

## 10. States: every screen designs four extra states

For each list/detail screen we specify: **Loading** (skeletons matching final layout, no spinners-on-blank), **Empty** (illustration + one clear primary action, e.g. "No products yet — Add your first"), **Error** (inline card + retry, uses API `error.message`), **Offline** (banner + cached content where possible; queued writes for like/follow retried on reconnect). This is a Definition-of-Done checklist item, not an afterthought.

---

## 11. Accessibility (WCAG 2.2 AA target)

- Contrast AA on all text/interactive pairs; never color-only meaning (offer/price/danger pair icon+label).
- Touch targets ≥ 48dp; focus-visible on web; full screen-reader labels (TalkBack) on customer surfaces (NFR-23).
- Dynamic type / text scaling supported without clipping; RTL-ready layouts (D8 future locales).
- Motion respects reduced-motion; no essential info conveyed by motion alone.

---

## 12. Internationalization

- All strings externalized (i18n scaffolding, NFR-19); no hardcoded copy. Locale switch in profile/settings.
- Numbers, dates, currency formatted per locale; money rendered from `{amount_minor, currency}` (API §2).
- Layouts tolerate ~30% text expansion and RTL mirroring from day one, even if launch is `en-IN`/`hi-IN`.

---

## 13. Motion & micro-interactions

- Optimistic like/follow with subtle spring; skeleton→content cross-fade; FAB action-sheet expansion; pull-to-refresh with brand loader; toast with Undo for reversible actions; shimmer only on media placeholders. Restrained — motion guides, never decorates.

---

## 14. Content & merchandising rules (so businesses look good by default)

- Enforced image aspect guidance + auto-cropping so a catalogue looks consistent even with uneven owner photos.
- Price/discount rendered with a struck MRP + save% badge automatically.
- Offer banners use the `accent/offer` token + countdown when near expiry.
- Verified badge and follower count as trust signals on the profile header.

---

## 15. Design ops & handoff

- **Figma structure:** Foundations (tokens) → Components (library, variants, auto-layout) → Patterns → Flows (per journey) → per-surface Screens. Tokens exported to code (§17).
- **Handoff:** components annotated with the API endpoint(s) they consume (traceability to Phase 6) and the story ID; states documented per component.
- **Design QA** is a Definition-of-Done gate in Phase 10 (matches Figma at agreed breakpoints).

---

## 16. Optional next step — high-fidelity visual mockups

This document is the *design spec*. If you want, before or after approval I can produce **high-fidelity visuals** of the design system + the hero screens (Customer Business Profile, Home feed, Admin Create→Notify, Web dashboard) — either as a **Figma file** (via the Figma integration, editable/handoff-ready) or as an **interactive HTML artifact** (clickable preview). Tell me which and I'll generate them.

---

## 17. Design-to-code (Flutter + web)

- **Flutter:** tokens → a generated `AppTheme` (Material 3 `ColorScheme`, `TextTheme`, spacing/radius constants); the shared component library is a Flutter package consumed by both apps; light/dark via `ThemeMode`.
- **Web:** same tokens → CSS custom properties + component library; `prefers-color-scheme` + explicit toggle.
- **Single token source** (e.g., a `tokens.json`) generates both, so a color change ships once to all three surfaces.

---

## 18. Traceability & Next Phase

- Every screen maps to `US-*` stories and consumes documented API §6 endpoints; components carry those references for handoff.
- Navigation structure + component packaging inform **Phase 8 — Folder Structure** (Flutter feature modules, shared design-system package, web app structure).

**This document is the approval gate.** On approval I proceed to **Phase 8 — Folder Structure** (repo/monorepo layout, module boundaries in code, shared packages), and not before.

---

*End of Phase 7 — UI/UX Design (Draft v0.1).*
