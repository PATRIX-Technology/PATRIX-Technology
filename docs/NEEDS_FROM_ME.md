# What I need from you

Everything in this file is something I genuinely cannot do myself —
either because it requires an account only you can create, a payment
method, a legal/commercial decision, or a physical action. Everything
else has already been built and is documented in `docs/HANDOFF.md`.

## To go from "runs on a laptop" to "a real nursery can use it"

1. **Create a Supabase project** (free tier is fine to start) at
   https://supabase.com. I need:
   - Project URL and anon key → `NEXT_PUBLIC_SUPABASE_URL`,
     `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - Service role key (keep this secret — never share it in chat/email) →
     `SUPABASE_SERVICE_ROLE_KEY`
   - Once created, tell me and I will run the migrations in
     `supabase/migrations/` against it and seed the story templates.

2. **Confirm the brand name.** Renamed twice per your requests: "Khayali"
   → "TooniX" → now "Ownly" (see `docs/DECISIONS.md`). The informal
   search I ran before this second rename found a real prior-use
   conflict for "TooniX" (Cartoon Network's own "Toonix" brand, used for
   children's content) — worth remembering that an *informal* search
   like the ones I can run is not a substitute for the formal UAE/GCC
   trademark screening this still needs before "Ownly" appears on
   anything public. My own check on "Ownly" came back clean, but I
   cannot register a domain or file a trademark myself — that needs your
   payment method, identity, and (given what happened with the last two
   names) genuinely worth paying for a real trademark lawyer's opinion
   this time rather than relying on my searches alone. Also check
   `ownly.com` / `.ae` domain availability.

3. **A domain name and hosting decision.** I'd recommend Vercel (built
   for Next.js) or a similar host — but creating that account and
   connecting billing is yours to do.

3a. **An SMS provider, for phone-number sign-in/sign-up to actually send
   codes.** The sign-in, nursery sign-up, and family sign-up pages all
   now have a "Phone" tab (alongside the existing email/password option)
   that sends a 6-digit code via SMS, with a country picker so it works
   for any country's number, not just the UAE — the code (server actions
   in `src/lib/actions/auth.ts` and `src/lib/actions/family.ts`, using
   Supabase's built-in phone-auth methods) is fully built and can't be
   tested further from my side, but it will not send a single real SMS
   until Supabase itself has an SMS provider configured. In your
   Supabase project: **Authentication → Providers → Phone**, then add a
   provider — Twilio is the one Supabase's own docs walk through, and
   needs its own Twilio account, a phone number purchased through
   Twilio, and its Account SID/Auth Token entered into Supabase. This
   costs real money per SMS sent — Twilio's rates vary by destination
   country (UAE is usually a few cents per message; some countries cost
   noticeably more) — budget for it the same way as the Gemini spend cap
   below, and expect to test this live yourself once it's configured,
   since I have no way to receive an SMS to confirm it end-to-end. Until
   this is configured, the Phone tab's "Send code" button will fail with
   a Supabase error, not send anything.

3b. **A Google OAuth client, for "Continue with Google" to actually
   work.** Sign-in, organisation sign-up, and family sign-up all now
   have a "Continue with Google" button (`src/components/auth/GoogleAuthButton.tsx`,
   landing in `src/app/api/auth/callback/route.ts` afterwards) — fully
   built and, unlike phone SMS, this one I *could* partially test myself
   (the button, the redirect construction, the callback's tenant-creation
   logic all ran real code paths in a live browser), but the actual
   "click it and land back signed in" round-trip needs your own Google
   Cloud OAuth client, which I cannot create. Two things to set up:
   - **Google Cloud Console**: create a project (or use an existing
     one), go to **APIs & Services → Credentials → Create Credentials →
     OAuth client ID**, type "Web application." Add
     `https://<your-supabase-project-ref>.supabase.co/auth/v1/callback`
     as an Authorized redirect URI (Supabase's own callback, not this
     app's). You'll get a Client ID and Client Secret.
   - **Supabase dashboard**: **Authentication → Providers → Google**,
     paste in that Client ID/Secret, enable the provider. Then in
     **Authentication → URL Configuration → Redirect URLs**, add
     `${NEXT_PUBLIC_APP_URL}/api/auth/callback` (both your local
     `http://localhost:3000/api/auth/callback` for testing and your real
     production domain's once you have one) — Supabase refuses to
     redirect anywhere not on this list, so a missing entry here is the
     most likely first failure you'll hit.
   Until both of those are done, clicking the button will fail with a
   Supabase error (not a crash) rather than send you anywhere.

3c. **Forgot/reset password now exists and needs no extra setup from
   you** — it reuses Supabase's own built-in email sending
   (`resetPasswordForEmail`), the same thing every Supabase project has
   working out of the box for auth emails, no SMTP account needed. One
   thing worth knowing: Supabase's default sender has a low rate limit
   (fine for real usage volumes at pilot scale, not fine for load
   testing) and the email itself carries Supabase's own branding, not
   Ownly's — if that matters before a real pilot, Supabase supports
   plugging in your own SMTP provider under **Authentication → Settings
   → SMTP Settings**, but that's a nice-to-have, not a blocker.

3d. **A free Resend account, so "Book a demo" notifies you by email.**
   The new "Book a demo" section on the landing page and dashboard home
   tab (`src/components/marketing/DemoRequestForm.tsx`) always saves
   the submission to the database first — nothing is ever lost even
   without this — but to also get pinged by email the moment someone
   submits, sign up free at **resend.com** (no credit card needed for
   the free tier — 3,000 emails/month), go to **API Keys → Create API
   Key**, and give me the key (or set it yourself as `RESEND_API_KEY`
   in Vercel's environment variables). Every notification goes to
   `yousefhawwari@gmail.com` (`src/lib/notifications/email.ts`) — tell
   me if you'd rather it go somewhere else. Until this key is set, the
   button still works and every submission is still saved — you'd just
   need to check the `demo_requests` table directly (via Supabase's
   table editor) instead of getting an email. There's also a "WhatsApp
   us directly" link right next to the form, using the same number
   already on the Contact page — that one needs no setup at all.

## Before enabling real (paid) AI image generation

4. **Provide a Gemini API key.** Google Gemini is now the wired-up image
   vendor (`GeminiImageProvider` — see `docs/DECISIONS.md` "Real image
   generation: Google Gemini"), so the vendor choice itself is already
   made; what's left is: get an API key from
   https://aistudio.google.com (you mentioned you already have a Pro
   subscription — that's what you'll use to generate it), give it to me
   so I can set it as `GEMINI_API_KEY`, and confirm the per-image cost
   you're seeing so I can set `GEMINI_COST_PER_IMAGE_USD` accurately
   (defaults to $0.02/image, which is an estimate, not your actual
   billed rate). I'll also need you to flip
   `FEATURE_REAL_IMAGE_PROVIDER` to `on` once you're ready to stop using
   the free mock illustrations.
4a. **Choose a content moderation approach** for generated images —
   Gemini has some built-in safety filtering, but
   `VendorModerationSafetyChecker` (`src/lib/providers/image/safety.ts`)
   is still an unconfigured stub for an independent check. Until this is
   configured, every real-generated image is blocked by default (fails
   closed) — see `docs/DECISIONS.md` "Image safety checks fail closed".

4b. **Two GitHub repository secrets, for the story-generation safety
   net** (`.github/workflows/story-worker-cron.yml`). A real (non-mock)
   multi-page story's image generation can run long enough to hit
   Vercel's own function time limit mid-request — that used to crash
   the page outright; it no longer does, but the story can still end
   up stuck "generating" until something re-runs the job queue. This
   workflow does that automatically every 5 minutes, but only once
   both secrets exist. I checked directly (via the GitHub Actions and
   Vercel connectors you added): neither secret has ever been set, so
   this workflow has never actually run — every stuck story until now
   sat there until the app itself happened to get used again. Add
   these two (Settings → Secrets and variables → Actions, on the
   GitHub repo → New repository secret):
   - `APP_URL` — `https://patrix-technology.vercel.app` (no trailing
     slash — this is your project's real stable domain, confirmed via
     the Vercel connector).
   - `CRON_SECRET` — I generated a new value and already set it as
     `CRON_SECRET` in Vercel's own project environment variables (via
     the Vercel connector), so GitHub just needs the *same* value —
     I've given it to you directly in chat rather than writing it into
     this file, since a secret committed to the repo stops being a
     secret. Copy it from there.
   Once both are saved, the workflow will start succeeding on its next
   5-minute tick — no redeploy or further action needed. See
   `docs/DECISIONS.md` "Defending against a mid-generation function
   timeout" for why this exists instead of Vercel's own Cron. **Update,
   December 2026:** that entry's original reason (Hobby plan restricts
   Vercel Cron to once a day) no longer applies — the Vercel team is
   confirmed on Pro, which supports 1-minute Cron precision. See the
   December 2026 "GitHub repository privacy + Vercel Cron migration"
   plan in `docs/DECISIONS.md` for the current plan to move this job
   (and the other scheduled jobs) onto Vercel Cron instead.

   These same two secrets now also drive
   `.github/workflows/retention-sweep-cron.yml` (daily, see
   `docs/DECISIONS.md` "Retention sweep: enforcing
   data_retention_days") — if you've already added them for the story
   worker, the retention sweep starts working automatically too, no
   separate setup. If you haven't added them yet, both workflows are
   blocked the same way until you do.
   Until you add these, stuck-page recovery still happens, just only
   when someone creates or regenerates a story in the app (that
   synchronously triggers the same worker) — see `docs/DECISIONS.md`
   "Stale RUNNING job reclaim" for the bigger fix that made this
   matter less urgently than it used to.

5. **Confirm your monthly AI spend cap.** You told me $500/month is fine
   — that's a safety switch in the database, not a bill I can generate on
   your behalf (see `docs/DECISIONS.md` for how `global_spend_cap` works).
   Right now it defaults to **on** (blocked) specifically so nothing can
   spend money until it's set intentionally; once I have your Supabase
   project (item 1 above), I'll set `global_spend_cap.monthly_cap_usd` to
   500 for you — just confirming here in writing since it's real money.

## Photo-based personalisation — enabled for pilot without legal review (your explicit decision)

5a. **Status: live as of 2026-10-11, on your explicit instruction, without
   a qualified legal review ever happening.** This item originally asked
   for a UAE/GCC lawyer to review child-data/biometric-adjacent handling,
   consent wording, and retention before either feature flag turned on.
   That review didn't happen — you were shown an unattributed AI-written
   compliance memo, told plainly that it isn't a legal review, and
   instructed to proceed anyway, citing it being an early MVP and not
   wanting to hire counsel right now. Both flags are now `true` in
   Vercel. See `docs/DECISIONS.md` "Photo personalisation: founder-
   accepted risk, no counsel review" for the full record and the
   residual gaps that decision leaves open (cross-border transfer via
   Supabase/Gemini, the nursery-vs-family consent distinction, the
   unreviewed checkbox wording) — nothing below is resolved by this
   change, only unblocked.

   The consent mechanism itself is unchanged and still fully enforced:
   tenant opt-in, per-child consent requests, phone-OTP verification for
   nursery-requested photo consent, and the family single-checkbox-at-
   upload flow. See `docs/DECISIONS.md` "Family photo consent: a single
   checkbox at upload time" for how that one works.

   Worth revisiting before this scales past a handful of pilot nurseries:
   a real UAE PDPL opinion gets cheaper to ignore the smaller you are,
   and more expensive to have skipped the bigger you get — particularly
   once nursery staff (not parents) are routinely the ones requesting
   consent for children who aren't their own.

## Before enabling billing

6. **A Stripe account** (test mode to start — nothing here should ever
   go live without your explicit say-so). I need:
   - Publishable + secret **test** keys → `STRIPE_PUBLISHABLE_KEY`,
     `STRIPE_SECRET_KEY`
   - A webhook endpoint configured in the Stripe dashboard pointing at
     `<your-app-url>/api/billing/webhook`, and its signing secret →
     `STRIPE_WEBHOOK_SECRET`
   - Price objects created in Stripe for each plan (Starter/Growth/
     Network, monthly + annual), with their IDs added to the `plans`
     table (`stripe_price_id_monthly` / `stripe_price_id_annual`) —
     once you have test keys, run `scripts/setup-stripe-plans.mjs`
     (see its header comment) to create these automatically and save
     the IDs for you; it's safe to re-run

   The checkout session creation, customer portal redirect, and webhook
   handler (with signature verification and idempotency) are fully
   implemented and unit/integration tested — see `docs/DECISIONS.md`
   "Phase 3 additions". Set `FEATURE_BILLING=on` once the above exists;
   until then the billing section on the settings page stays hidden
   behind the same flag. (The invite-and-earn-free-stories card is not
   gated by this flag — it needs no Stripe checkout of its own, only
   the referred person's own subscription checkout, which already is.)

6b. **Pick the two sample stories** shown on the dashboard Home tab —
   for a family account this replaced the free trial story you asked
   me to remove (see `docs/DECISIONS.md` "Removing the free trial
   story"); a nursery account now sees the same two samples on its own
   Home tab too, above its usual stats. This is a taste call, so I
   didn't pick for you: choose one already-approved English story and
   one already-approved Arabic story you're happy to show off (they
   can be from any tenant, including your own test account), then run
   this in the Supabase SQL editor (replace the two IDs — find them
   from the Stories list, or `select id, theme_key, locale from
   stories where status = 'APPROVED' and locale = 'en'`, swapping
   `'en'` for `'ar'` too):

   ```sql
   update stories set is_platform_sample = true where id = '<your english story id>';
   update stories set is_platform_sample = true where id = '<your arabic story id>';
   ```

   Until you run this, the Home tab shows a plain "coming soon" card
   instead of a broken one — safe to leave for now, but the whole
   point of removing the free trial was to show these instead, so
   don't leave it too long. You can swap either one for a different
   story later the same way (just flip the old one back to `false`
   first, or the unique-per-locale check will refuse the new one).

## Before family accounts feel complete (Phase 4)

Gifting (buy a story pack, redeem a code) has been removed and
replaced with a referral program — every tenant now has an invite
link on their Settings page, and earns free stories when someone who
signs up with it subscribes. No transactional email provider is
needed for this: nothing is emailed to a recipient, the referrer just
shares their own link directly. See `docs/DECISIONS.md` "Referral
program replaces gifting".

## Telegram notification for story-idea suggestions — removed, one cleanup step left for you

6c. **One small thing only you can do.** Per your explicit request,
   the Telegram integration (`src/lib/notifications/telegram.ts`,
   `sendTelegramMessage()`, its call from `suggestStoryTemplateAction`)
   has been removed from the code entirely — see `docs/DECISIONS.md`
   "Telegram notification removed". Story suggestions are still fully
   covered without it: saved to the database, visible on your Owner
   dashboard, and shareable by the submitter straight to your own
   WhatsApp (+971 55 599 0694) via the wa.me link already in the
   suggestion dialog. The only follow-up: `TELEGRAM_BOT_TOKEN` is
   still sitting in your Vercel project's environment variables,
   unread by any code now — delete it there whenever convenient
   (Project Settings → Environment Variables); harmless if left, but
   nothing uses it anymore.

## Legal / compliance (do not treat any of this as done)

7. **A lawyer's review of the UAE PDPL posture.** I've designed for
   data-minimisation, tenant isolation, signed URLs, consent tracking,
   and configurable retention — all *engineering* best practice — but I
   am not a lawyer and none of this constitutes legal compliance advice.
   Anything marked `PENDING LEGAL REVIEW` in this repo needs a real
   review before you rely on it commercially, especially given this
   product handles children's data. This now includes a materially
   bigger question than originally scoped: Supabase has no UAE or GCC
   region at all (confirmed by checking the actual list of regions it
   offers — the closest is Mumbai), so the *entire* database, not only
   the Gemini photo calls, is a cross-border transfer, for every tenant,
   all the time. Counsel needs to assess that, not just the AI piece.
7a. **Supabase's and Google's own standard Data Processing Addenda
    (DPA) — resolved by default, no action taken.** Neither vendor's
    dashboard exposes a separate "accept the DPA" toggle for an
    account at our tier (confirmed by checking both — there's nothing
    to click). For both, the DPA (supabase.com/legal/dpa;
    cloud.google.com/terms/data-processing-addendum) is incorporated
    by reference into the Terms of Service every account holder
    already agreed to on sign-up — so it already applies, without a
    separate action. You judged a written support-confirmation email
    from each vendor unnecessary on top of that; that's a reasonable
    call for this stage, not a compliance gap. If a diligence partner
    (e.g. a safeguarding reviewer) ever asks for a vendor's signed DPA
    specifically rather than a reference to their standard terms, that
    email is still available as a next step then.
8. **Confirmation of VAT treatment** for the displayed plan prices
   (`plans.vat_inclusive`) — this depends on your business registration
   and is a decision for your accountant, not me.
9. **A native Arabic speaker to review every Arabic template and UI
   string.** I wrote reasonable Modern Standard Arabic, but none of it
   has had native review yet. Story templates are properly access-
   controlled while unreviewed — see `docs/DECISIONS.md` "Arabic content
   gating" — the system will not let a real family receive a story
   generated from an unreviewed Arabic template, and the owner dashboard
   (`/owner`) shows exactly which templates are still pending. UI chrome
   strings (`src/messages/ar.json`) have no such gate - they already
   ship - so the pending ones are tracked in
   `docs/ar/NATIVE_REVIEW_CHECKLIST.md` instead (28 strings as of this
   writing). That list used to be a `[NEEDS NATIVE REVIEW]` suffix
   rendered right on the live page; see `docs/DECISIONS.md` "Dark-first
   design system" for why that changed.

9a. **Done — nothing left for you here.** You caught a real bug:
   several Arabic story templates used a hardcoded masculine
   verb/pronoun for the child instead of one that changes with the
   child's actual gender ("قالت بيسان وهو ينظر" instead of "وهي تنظر"
   for a girl). I found and fixed about 30 instances of this across
   all 8 themes — see `docs/DECISIONS.md` "Arabic gender-agreement
   audit of the story templates". Once you connected the Supabase and
   Vercel connectors, I applied the whole fix directly against your
   live project myself, rather than just handing you commands to run:
   pushed the corrected templates, then found and corrected all 37
   already-wrong pages across your 13 existing Arabic stories (not
   only Bisan's) and queued each one to have its illustration redrawn
   with the corrected caption — see `docs/DECISIONS.md` "Fixing every
   already-generated Arabic story, live" for exactly what changed.
   Those redraws finish gradually through the job queue; see item 4b
   for the one thing that's still genuinely yours to do (two GitHub
   secrets) so that queue keeps draining automatically even when
   nobody's actively using the app.

   Going forward, hitting "Regenerate this page" on any single page
   now automatically re-checks its caption against the current
   template first, so a future template fix like this one won't need
   a repeat of this every time — only genuinely new bugs will.

## Not a decision I need from you, but you should know about it

10. **A Next.js major-version upgrade (14 → 16) is required to close
    several high/critical dependency vulnerabilities** (cache poisoning,
    SSRF, DoS — see `docs/DECISIONS.md` "Dependency audit"). This isn't
    something I need a decision on — it's engineering work I couldn't
    safely rush through in the same session as feature work, since it
    touches how almost every page in the app reads its URL parameters
    and needs a real regression test against a live Supabase project.
    Flagging it here so it's on your radar before you commit to a launch
    date: budget a dedicated session for this, ideally right after a
    Supabase project exists (item 1) so it can be tested against the
    real thing.

## Physical / one-time actions

11. **A print proof of at least one Arabic and one English PDF** from an
    actual print vendor before promising print-ready output to a
    customer. The PDF architecture (A5, 3mm bleed, 300 DPI target,
    embedded fonts, preflight validation) is built and automatically
    tested, but a physical proof is the only way to catch anything a
    screen can't show you (see `docs/DECISIONS.md` "Arabic PDF text
    shaping" for the one known nuance to check first).

12. **Choose and contract an actual print/logistics partner** before the
    "Order a printed copy" feature (migration `0037_print_orders.sql`,
    `src/components/stories/PrintOrderDialog.tsx`) goes live for real
    customers. Right now a customer can pay for a printed book — the
    Stripe checkout, order record, and shipping-address capture are all
    real and tested — but nothing automatically sends that order to a
    printer afterward; `print_orders.status` sits at `'paid'` until a
    human (you, or whoever runs fulfilment) manually moves it to
    `'printing'`/`'shipped'`, since there's no vendor API to call yet.
    `contracts/Logistics_Agreement.md` and `contracts/DPA_Schedule.md`
    are ready-to-send templates for this — have a UAE lawyer review them,
    fill in the bracketed terms with your chosen vendor (a local UAE
    print shop, or a courier like Aramex/DHL for the delivery leg), and
    get both signed before taking a real paying order. The fixed prices
    in `src/lib/domain/print-orders.ts` (`PRINT_ORDER_PRICE_MINOR`) are
    placeholders too — set them against your actual vendor cost once you
    have a quote, not before.

13. **Have a UAE lawyer review and have each partner sign
    `contracts/Partner_Agreement.md`** before relying on the Partner
    Program commercially at any real volume. It's a ready-to-send draft
    (same stance as `Logistics_Agreement.md`) covering the commission
    rates, the $50/AED 184 minimum payout, the hold period, and what
    happens on a refund or chargeback — but that refund clause is
    currently a *paper* policy only: there is no webhook handling for
    `charge.refunded`/a dispute against `partner_orders`, so if a
    customer is refunded after a partner was already paid commission on
    that order, nothing claws it back automatically today. Tell me if
    you want that automated (deduct from the partner's next payout
    batch) before this goes live with real partners and real money.

---

Nothing above blocks the rest of the product from working. Everything
that doesn't need one of these has been built and can be demoed today
with `npm run dev` using the mock image provider and a local/demo
Supabase project — see `docs/HANDOFF.md`.
