import 'server-only';
import { whatsappLink } from '@/lib/config/contact';

/** Where every notification email goes -- currently just the founder's
 * own inbox; see docs/DECISIONS.md "Book-a-demo section". Also the
 * default reply_to for every automated email sendEmail sends (see
 * below) -- so a partner or customer who replies to a "noreply@"
 * address lands in this real inbox at zero mailbox cost, instead of
 * needing an actual noreply@ mailbox set up anywhere. */
const NOTIFICATION_RECIPIENT = 'yousefhawwari@gmail.com';

/**
 * The sender address for every automated transactional email. Defaults
 * to the verified ownlystories.com domain (see docs/DECISIONS.md
 * "Resend custom domain + reply-to routing"); overridable via
 * RESEND_FROM_EMAIL so sending can fall back to Resend's shared
 * onboarding@resend.dev domain with zero code change if the custom
 * domain's DNS records aren't verified yet in a given environment.
 */
const FROM_ADDRESS = process.env.RESEND_FROM_EMAIL || 'Ownly <noreply@ownlystories.com>';

/** Same derivation as src/app/[locale]/layout.tsx, robots.ts, sitemap.ts,
 * and lib/seo/* -- never hardcode the domain directly in an email body,
 * or it silently goes stale if the domain is ever repointed in Vercel. */
const BASE_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://ownlystories.com';

/**
 * Sends a plain-text email via Resend's HTTP API directly (no SDK — a
 * single fetch call, so this needed no new npm dependency). Same
 * "best-effort, never blocks the caller" shape as sendTelegramMessage:
 * silently a no-op if RESEND_API_KEY isn't set yet, and swallows any
 * send failure — a notification is a nice-to-have on top of an
 * already-saved database row, never a reason to fail the action that
 * triggered it. See docs/NEEDS_FROM_ME.md for what a free Resend
 * account needs. The single-recipient `to` string also accepts a
 * comma-separated list, matching Resend's own API.
 *
 * Every send carries a reply_to -- the founder's own inbox by default,
 * since the `from` address above isn't a real monitored mailbox (so a
 * reply to a customer/partner-facing email still reaches a human, at
 * zero mailbox-hosting cost); callers that want replies routed
 * somewhere else (e.g. the contact form routing a visitor's reply back
 * to the visitor) pass `replyTo` explicitly.
 */
export async function sendEmail(
  to: string,
  subject: string,
  body: string,
  options?: { replyTo?: string },
): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return;

  try {
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: FROM_ADDRESS,
        to,
        subject,
        text: body,
        reply_to: options?.replyTo ?? NOTIFICATION_RECIPIENT,
      }),
    });
  } catch {
    // Best-effort — see module comment above.
  }
}

/** Always goes to the founder's own inbox — see module comment above
 * NOTIFICATION_RECIPIENT. Every pre-existing call site (book-a-demo,
 * paid print orders) keeps using this; new code that needs to email
 * someone else (e.g. a customer) calls sendEmail directly. */
export async function sendNotificationEmail(subject: string, body: string): Promise<void> {
  await sendEmail(NOTIFICATION_RECIPIENT, subject, body);
}

/**
 * A brand new tenant just signed up -- fires once, right after
 * create_family_tenant / create_tenant succeeds, from every signup path
 * (password, phone OTP, Google) for both account types. See the Owner
 * Portal's "Family Users" / "Nursery Users" tabs. Deliberately scoped to
 * a brand new tenant, not every new user -- a staff member accepting an
 * invite into an *existing* nursery isn't a new customer and doesn't
 * need its own email.
 *
 * Carries the signer's own contact details (email or phone, whichever
 * that signup path actually collected) so this email alone is enough to
 * reach out -- previously it said only "X just signed up" with nothing
 * to contact them on. See docs/DECISIONS.md "Nursery contact info on
 * sign-up notification".
 */
export async function notifyOwnerOfNewSignup(
  tenantType: 'family' | 'nursery',
  tenantName: string,
  contact: { fullName: string; email?: string | null; phone?: string | null },
): Promise<void> {
  const label = tenantType === 'family' ? 'Family' : 'Nursery';
  const contactLines = [
    `Contact: ${contact.fullName}`,
    contact.email ? `Email: ${contact.email}` : null,
    contact.phone ? `Phone: ${contact.phone}` : null,
  ]
    .filter(Boolean)
    .join('\n');
  await sendNotificationEmail(
    `New ${label.toLowerCase()} sign-up: ${tenantName}`,
    `${tenantName} just signed up as a ${tenantType} account.\n\n${contactLines}\n\nSee the Owner Portal's "${label} Users" tab.`,
  );
}

/**
 * A family tenant just claimed a Founding Member spot (reserved the free
 * story + discount, migration 0049) -- distinct from
 * notifyOwnerOfFoundingMemberStoryCreated below, which fires once they
 * actually create the story. See the Owner Portal's "Founding Spots" tab.
 */
export async function notifyOwnerOfFoundingMemberClaim(tenantName: string): Promise<void> {
  await sendNotificationEmail(
    `Founding Member spot claimed: ${tenantName}`,
    `${tenantName} just claimed a Founding Member spot (1 free story + the program's annual discount).\n\n` +
      `This reserves their spot but doesn't count against the public 20-spot counter yet -- that only moves once ` +
      `they actually create their free story. See the Owner Portal's "Founding Spots" tab.`,
  );
}

/**
 * The actual "spot used" event: a Founding Member's free story was just
 * created -- this is what the public 20-spot counter counts (migration
 * 0058), not the earlier claim. See the Owner Portal's "Founding Spots" tab.
 */
export async function notifyOwnerOfFoundingMemberStoryCreated(tenantName: string): Promise<void> {
  await sendNotificationEmail(
    `Founding Member spot used: ${tenantName}`,
    `${tenantName} just created their free Founding Member story.\n\n` +
      `See the Owner Portal's "Founding Spots" tab.`,
  );
}

/**
 * Fires once, the moment claim_free_trial_story() reports cap_just_reached
 * -- i.e. the 20th (or whatever the cap is set to) free-trial story was
 * just created, so the public counter just flipped to "closed" and every
 * new family checkout now gets the standing post-cap rate instead of the
 * founding one (both already automatic -- see resolveDiscountPercent in
 * src/lib/domain/billing.ts). Nothing on the landing page or in pricing
 * needs a manual flip; this email is purely a heads-up so the founder
 * knows to review the marketing copy/CTAs and, when ready, trigger the
 * one-click go-live email via the Owner Portal's "Founding Spots" tab.
 */
export async function notifyOwnerOfFoundingMemberCapReached(cap: number): Promise<void> {
  await sendNotificationEmail(
    `All ${cap} Founding Member spots are claimed`,
    `The last Founding Member spot was just used -- the public counter now shows the program as closed.\n\n` +
      `Nothing needs to change in code: every family checkout now automatically gets the standing post-cap ` +
      `discount instead of the founding rate (see /owner/subscriptions), and the landing page's counter/CTA ` +
      `already reflects "closed" live.\n\n` +
      `Worth doing manually: skim the marketing copy/CTAs for anything that still implies spots are open, and ` +
      `when real launch happens, trigger the "Send go-live email to founding members" button on the Owner ` +
      `Portal's "Founding Spots" tab so everyone who locked in the discount knows they can now pay and subscribe.`,
  );
}

/**
 * Customer-facing "we're live" email to a family tenant that already
 * locked in a Founding Member discount (tenants.founding_member_discount)
 * -- fired only from the owner-triggered sendFoundingMemberLaunchEmailAction
 * (src/lib/actions/owner-founding-members.ts), never automatically, per
 * founder request to review/time this at real launch. States their exact
 * locked-in rate so there's no ambiguity about what they're coming back to.
 */
export async function sendFoundingMemberLaunchEmail(
  to: string,
  params: { annualPercent: number; monthlyPercent: number },
): Promise<void> {
  await sendEmail(
    to,
    "Ownly is live — your Founding Member discount is ready",
    `Good news -- Ownly is officially live, and your Founding Member discount is locked in and ready to use.\n\n` +
      `As a Founding Member you get ${params.annualPercent}% off your first annual payment, or ` +
      `${params.monthlyPercent}% off your first monthly payment, on Family or Family Plus.\n\n` +
      `Head to ${BASE_URL}/dashboard/billing to subscribe -- the discount applies automatically at checkout, ` +
      `no code needed.`,
  );
}

/**
 * Customer-facing "we're live" email to a family tenant that claimed any
 * plan pre-launch via PlanClaimCard -- fired only from the owner-triggered
 * sendPlanClaimLaunchEmailAction (src/lib/actions/owner-plan-claims.ts),
 * never automatically. Broader audience than sendFoundingMemberLaunchEmail
 * above: covers every plan_claims row, not just locked-in Founding
 * Members, so it deliberately doesn't restate a specific rate -- whatever
 * discount applied (if any) is still recorded on their claim and honored
 * manually by the founder at activation.
 */
export async function sendPlanClaimLaunchEmail(to: string): Promise<void> {
  await sendEmail(
    to,
    "Ownly is live — activate the plan you chose",
    `Good news -- Ownly is officially live.\n\n` +
      `You chose a plan with us before launch, and it's ready for you to activate now.\n\n` +
      `Head to ${BASE_URL}/dashboard/billing to subscribe -- any discount you locked in still applies.`,
  );
}

/**
 * Customer-facing "we're live" email to EVERY registered tenant (family
 * or nursery), regardless of plan/claim status -- fired only from the
 * owner-triggered sendLaunchAnnouncementEmailAction
 * (src/lib/actions/owner-launch-announcement.ts), never automatically.
 * Broadest of the three launch emails: sendFoundingMemberLaunchEmail only
 * covers founding_member_discount tenants, sendPlanClaimLaunchEmail only
 * covers plan_claims rows -- this one also reaches a tenant that signed
 * up but never claimed anything, so it states no specific rate (whatever
 * discount applies, if any, is still honored at checkout/manually).
 */
export async function sendLaunchAnnouncementEmail(to: string): Promise<void> {
  await sendEmail(
    to,
    'Ownly is officially live 🎉',
    `Good news -- Ownly is officially live.\n\n` +
      `Thank you for being with us early. Come take a look at your plan options -- ` +
      `any offer or discount you're eligible for is ready and waiting.\n\n` +
      `Head to ${BASE_URL}/dashboard/billing whenever you're ready.`,
  );
}

/**
 * At most one automated reminder per tenant/offer, fired by
 * src/lib/jobs/offer-countdown-reminders.ts when a real, DB-persisted
 * offer countdown (offer_countdowns, migration 0115) is about to
 * expire unclaimed. Deliberately generic across both offer types rather
 * than restating a specific rate, since the two have different rates
 * (founding_phase: 40% annual / 10% monthly; partner_post_founding: 10%)
 * and the live founding_member_program numbers aren't looked up here.
 */
export async function notifyOfferCountdownReminder(
  to: string,
  offerType: 'founding_phase' | 'partner_post_founding',
  expiresAt: string,
): Promise<void> {
  const hoursLeft = Math.max(1, Math.round((new Date(expiresAt).getTime() - Date.now()) / (60 * 60 * 1000)));
  const offerLabel =
    offerType === 'founding_phase' ? 'your Founding Member rate' : 'your partner-referred discount';
  await sendEmail(
    to,
    `Your Ownly offer expires in about ${hoursLeft} hour${hoursLeft === 1 ? '' : 's'}`,
    `A quick reminder -- ${offerLabel} is still waiting for you to claim on your dashboard home, and the ` +
      `window closes in about ${hoursLeft} hour${hoursLeft === 1 ? '' : 's'}.\n\n` +
      `Head to ${BASE_URL}/dashboard to lock it in before it closes.`,
  );
}

/**
 * A family tenant tapped to claim a plan from their dashboard home
 * (PlanClaimCard, migration 0057) -- pre-Stripe, so this is intent to
 * follow up on, not a real subscription yet. See the Owner Portal's
 * "Plans Chosen" tab.
 */
export async function notifyOwnerOfPlanClaim(params: {
  tenantName: string;
  planKey: string;
  billingInterval: 'monthly' | 'annual';
  discountPercent: number | null;
}): Promise<void> {
  const discountLine = params.discountPercent ? ` (${params.discountPercent}% off)` : '';
  await sendNotificationEmail(
    `Plan claimed: ${params.tenantName}`,
    `${params.tenantName} tapped to claim ${params.planKey.replace(/_/g, ' ')} -- ${params.billingInterval}${discountLine}.\n\n` +
      `Follow up to complete onboarding -- see the Owner Portal's "Plans Chosen" tab.`,
  );
}

/**
 * A new story idea suggestion was just submitted -- reinstates an
 * automatic notification at the founder's later, explicit request ("get
 * an email once anything is added/changed in the Owner Portal"). See
 * docs/DECISIONS.md "Telegram notifications for story suggestions" for
 * why an earlier automatic notification (Telegram) was deliberately
 * removed in favour of the dashboard list alone -- this reuses the same
 * Resend path already wired up for print orders/demo requests, not a
 * new system, so it carries none of that removed integration's cost or
 * setup burden.
 */
export async function notifyOwnerOfNewStorySuggestion(params: {
  tenantName: string;
  topic: string;
  description: string;
}): Promise<void> {
  await sendNotificationEmail(
    `New story suggestion: ${params.topic}`,
    `${params.tenantName} suggested a new story idea.\n\n` +
      `Topic: ${params.topic}\nWhy it matters: ${params.description}\n\n` +
      `See the Owner Portal's "Story Suggestions" tab.`,
  );
}

export interface PaidPrintOrderBatchItem {
  childName: string;
  storyTitle: string;
  locale: string;
}

/**
 * Notifies the founder a bulk print-order batch was just paid for, so it
 * can be forwarded to the print vendor -- see docs/DECISIONS.md "Bulk
 * print ordering, paid online, replaces the WhatsApp no-payment bypass".
 *
 * There is no WhatsApp Business API account configured (that needs a
 * Twilio WhatsApp sender or a Meta Cloud API app -- a real "need from
 * you" item, not something this can fabricate), so a server process
 * cannot push a message into WhatsApp on its own. What this *can* do
 * truthfully: send the order automatically and reliably by email (this
 * already works, same as the book-a-demo notification), with a
 * pre-filled wa.me link in the body addressed to Ownly's own number --
 * one tap from the phone this email is read on opens WhatsApp with the
 * whole order ready to forward to the printer, rather than requiring it
 * to be retyped.
 */
export async function notifyOwnerOfPaidPrintOrderBatch(params: {
  batchId: string;
  tenantName: string;
  currency: string;
  /** Copies subtotal + deliveryFeeMinor -- what Stripe actually charged. */
  totalAmountMinor: number;
  /** 0 once the order reached the 100+ free-delivery tier. */
  deliveryFeeMinor: number;
  shippingName: string;
  shippingPhone: string;
  shippingAddress: string;
  items: PaidPrintOrderBatchItem[];
}): Promise<void> {
  const currencyLabel = params.currency.toUpperCase();
  const copiesSubtotal = `${((params.totalAmountMinor - params.deliveryFeeMinor) / 100).toFixed(2)} ${currencyLabel}`;
  const delivery = params.deliveryFeeMinor > 0 ? `${(params.deliveryFeeMinor / 100).toFixed(2)} ${currencyLabel}` : 'Free';
  const total = `${(params.totalAmountMinor / 100).toFixed(2)} ${currencyLabel}`;
  const itemLines = params.items.map(
    (item, i) => `  ${i + 1}. ${item.storyTitle} (for ${item.childName}, ${item.locale.toUpperCase()})`,
  );

  const summary = [
    'PAID print order — Ownly',
    `Batch: ${params.batchId}`,
    `Organisation: ${params.tenantName}`,
    `Copies: ${params.items.length}`,
    ...itemLines,
    `Copies subtotal: ${copiesSubtotal}`,
    `Delivery (UAE): ${delivery}`,
    `Total paid: ${total}`,
    `Ship to: ${params.shippingName} — ${params.shippingPhone}`,
    `Address: ${params.shippingAddress}`,
  ].join('\n');

  const forwardLink = whatsappLink(`${summary}\n\nForward this to the print vendor.`);

  await sendNotificationEmail(
    `Paid print order (${params.items.length} ${params.items.length === 1 ? 'copy' : 'copies'}) — ${params.tenantName}`,
    [summary, '', forwardLink ? `Tap to open this order in WhatsApp and forward it to the printer:\n${forwardLink}` : '']
      .filter(Boolean)
      .join('\n'),
  );
}

/** Mirrors print_order_status (migration 0037) minus 'pending'/'cancelled'
 * -- a customer is only ever notified once their order is real (paid),
 * and a cancellation gets its own distinct message below. */
export type NotifiablePrintOrderStatus = 'paid' | 'printing' | 'shipped';

const CUSTOMER_STATUS_LINE: Record<'printing' | 'shipped' | 'cancelled', string> = {
  printing: 'Your order is now being printed.',
  shipped: 'Your order has shipped and is on its way.',
  cancelled: 'Your order has been cancelled. If you were charged, you will be refunded -- contact us if you have any questions.',
};

/**
 * Notifies the customer (the staff member or family who placed the
 * order) by email when the owner moves their order to a new status in
 * the owner dashboard's Orders tab -- see docs/DECISIONS.md "Order
 * tracking: owner Orders tab + status notifications". Best-effort, same
 * no-op-without-key shape as every other function in this module: an
 * order's real status is always the database row, this is just a
 * courtesy heads-up.
 */
export async function notifyCustomerOfOrderStatusChange(params: {
  to: string;
  tenantName: string;
  batchId: string;
  status: 'printing' | 'shipped' | 'cancelled';
  items: PaidPrintOrderBatchItem[];
}): Promise<void> {
  const itemLines = params.items.map(
    (item, i) => `  ${i + 1}. ${item.storyTitle} (for ${item.childName}, ${item.locale.toUpperCase()})`,
  );
  const body = [
    CUSTOMER_STATUS_LINE[params.status],
    '',
    `Order: ${params.batchId}`,
    `Organisation: ${params.tenantName}`,
    `Copies: ${params.items.length}`,
    ...itemLines,
  ].join('\n');

  const subjectVerb = params.status === 'printing' ? 'is printing' : params.status === 'shipped' ? 'has shipped' : 'was cancelled';
  await sendEmail(params.to, `Your Ownly print order ${subjectVerb}`, body);
}

/**
 * Notifies the founder the moment any tenant actually pays -- a new
 * subscription, a renewal, or a Single Story purchase -- so he can reach
 * out to the customer directly while Ownly is still pre-stable (founder's
 * own framing: "I want to track everything now ... to contact them
 * directly until we have a stable project"). Distinct from
 * notifyOwnerOfPaidPrintOrderBatch (a physical book order) and from
 * notifyOwnerOfNewSignup (account creation, no payment yet) -- this is
 * the actual revenue event. Fires from the Stripe webhook for
 * checkout.session.completed (single_story, subscription_new) and
 * invoice.paid (subscription_renewal).
 */
export async function notifyOwnerOfPaidOrder(params: {
  tenantName: string;
  orderType: 'single_story' | 'subscription_new' | 'subscription_renewal';
  amountMinor: number;
  currency: string;
  customerEmail?: string | null;
  customerPhone?: string | null;
  referralCode?: string | null;
}): Promise<void> {
  const orderTypeLabel = {
    single_story: 'Single Story purchase',
    subscription_new: 'New subscription',
    subscription_renewal: 'Subscription renewal',
  }[params.orderType];
  const amount = `${(params.amountMinor / 100).toFixed(2)} ${params.currency.toUpperCase()}`;

  const body = [
    `${orderTypeLabel}: ${amount}`,
    `Organisation: ${params.tenantName}`,
    params.customerEmail ? `Email: ${params.customerEmail}` : null,
    params.customerPhone ? `Phone: ${params.customerPhone}` : null,
    params.referralCode ? `Referred by partner code: ${params.referralCode}` : null,
  ]
    .filter(Boolean)
    .join('\n');

  await sendNotificationEmail(`${orderTypeLabel} — ${params.tenantName} (${amount})`, body);
}

/**
 * Notifies the founder a new Partner Program application just landed in
 * partner_applications as 'pending' (submitPartnerApplicationAction,
 * 0063_partner_portal.sql) -- same "new thing awaiting you" pattern as
 * notifyOwnerOfNewSignup/notifyOwnerOfNewStorySuggestion. Before this,
 * a pending application was invisible until the founder happened to open
 * the Owner Portal's Partners tab and check.
 */
export async function notifyOwnerOfNewPartnerApplication(params: {
  fullName: string;
  email: string;
  desiredUsername: string;
  /** Advisory only -- see desired_referral_code's column comment
   * (0090_partner_application_desired_code.sql). */
  desiredReferralCode?: string | null;
  pitch?: string | null;
}): Promise<void> {
  const body = [
    `${params.fullName} just applied to the Ownly Partner Program.`,
    '',
    `Name: ${params.fullName}`,
    `Email: ${params.email}`,
    `Desired username: ${params.desiredUsername}`,
    params.desiredReferralCode ? `Desired referral code: ${params.desiredReferralCode} (not yet active -- pre-fills the Approve input)` : null,
    params.pitch ? `Pitch: ${params.pitch}` : null,
    '',
    `Review and approve or reject it in the Owner Portal's "Partners" tab.`,
  ]
    .filter(Boolean)
    .join('\n');

  await sendNotificationEmail(`New partner application: ${params.fullName}`, body);
}

/**
 * Notifies an applicant their Partner Program application was approved,
 * with the referral code the owner just issued (approve_partner_application,
 * 0063) -- the only place a partner first learns their own code, since
 * there's no other onboarding flow yet. Best-effort, same shape as every
 * other function here: the approval itself already happened in the
 * database; this is just the heads-up.
 */
export async function notifyPartnerOfApproval(to: string, referralCode: string): Promise<void> {
  // ?partner= -- NOT ?ref=, which is a different code space entirely
  // (tenants.referral_code, family-refers-family via InviteLinkBox/
  // record_referral()). This is partners.referral_code, resolved via
  // set_partner_code() -- /family/sign-up, its Google and phone paths,
  // and /family/sign-up/complete all read ?partner= and prefill the
  // visible "Partner / Referral Code" field with it. See
  // docs/DECISIONS.md "Partner referral links actually prefill the
  // partner code field".
  const referralLink = `${BASE_URL}/en/family/sign-up?partner=${encodeURIComponent(referralCode)}`;
  await sendEmail(
    to,
    'Your Ownly Partner Program application was approved',
    `Good news -- you're in.\n\n` +
      `Your referral code: ${referralCode}\n\n` +
      `Your referral link: ${referralLink}\n\n` +
      `Share your code at checkout, or share the link directly -- it signs someone straight into sign-up with ` +
      `your code already filled in. Family/Family Plus subscribers who use it get 10% off their first billing ` +
      `period; you earn 12% commission on every new subscription or Single Story purchase you refer, and 6% on ` +
      `every renewal.\n\n` +
      `Sign in at ${BASE_URL}/partner to see your dashboard, track referred customers, and manage your payout details.`,
  );
}

/**
 * Approved, but no Ownly account exists yet for this applicant's email --
 * applying never required one (just name/email). Sent instead of
 * notifyPartnerOfApproval in that case: a one-time link that sets up a
 * bare partner login directly (no family/nursery signup involved), per
 * accept_partner_invite (0113). Expires in 14 days, same as the link itself.
 */
export async function notifyPartnerOfInvite(to: string, inviteUrl: string): Promise<void> {
  await sendEmail(
    to,
    'Your Ownly Partner Program application was approved',
    `Good news -- you're in.\n\n` +
      `Set up your Partner account here (this link expires in 14 days): ${inviteUrl}\n\n` +
      `No separate sign-up needed -- this link creates your partner login directly and shows you your referral ` +
      `code and dashboard.`,
  );
}

/** Notifies an applicant their Partner Program application was rejected,
 * with the owner's reason if one was given. */
export async function notifyPartnerOfRejection(to: string, reason: string | null): Promise<void> {
  await sendEmail(
    to,
    'Your Ownly Partner Program application',
    `Thanks for applying to the Ownly Partner Program. We're not able to approve your application at this time` +
      (reason ? `.\n\nReason: ${reason}` : '.') +
      `\n\nYou're welcome to apply again later at ${BASE_URL}/partner/apply.`,
  );
}

/**
 * Notifies the founder of a client-side crash a real user just hit --
 * see docs/DECISIONS.md "Client-side crashes notify the founder instead
 * of showing the user a raw error". [locale]/error.tsx and
 * global-error.tsx both POST here (via /api/report-client-error) the
 * moment their boundary catches something, so the founder finds out
 * automatically instead of needing a screenshot from whoever hit it.
 */
export async function notifyOwnerOfClientError(params: {
  message: string;
  digest?: string;
  stack?: string;
  url: string;
  locale?: string;
}): Promise<void> {
  const body = [
    `URL: ${params.url}`,
    params.locale ? `Locale: ${params.locale}` : null,
    `Message: ${params.message}`,
    params.digest ? `Digest: ${params.digest}` : null,
    params.stack ? `\nStack:\n${params.stack.slice(0, 4000)}` : null,
  ]
    .filter(Boolean)
    .join('\n');

  await sendNotificationEmail(`Client-side error on Ownly: ${params.message.slice(0, 80)}`, body);
}

/**
 * The one-time "welcome, create your first free story" email to a brand
 * new family tenant -- sent once from sendWelcomeEmailIfDueAction
 * (src/lib/actions/welcome-email.ts) on first authenticated dashboard
 * load, never at signup itself, so it never lands alongside Supabase's
 * own signup-confirmation email. Deliberately carries no pricing,
 * founding discounts, or countdown urgency -- single goal: get them to
 * create their child's first free personalized story. First bilingual
 * email in this file (every other one above is English-only); still
 * plain text, same as every other sendEmail call here.
 */
export async function sendWelcomeEmail(to: string, locale: 'en' | 'ar', firstName: string): Promise<void> {
  const ctaUrl = `${BASE_URL}/${locale}/dashboard/children`;
  const name = firstName.trim();

  if (locale === 'ar') {
    await sendEmail(
      to,
      name ? `مرحبًا بك في Ownly يا ${name} 🎉` : 'مرحبًا بك في Ownly 🎉',
      `${name ? `أهلًا ${name}،` : 'أهلًا بك،'}\n\nيسعدنا انضمامك إلى Ownly!\n\nالخطوة التالية هي إنشاء أول قصة شخصية مجانية لطفلك.\n\nابدأ الآن: ${ctaUrl}`,
    );
    return;
  }

  await sendEmail(
    to,
    name ? `Welcome to Ownly, ${name} 🎉` : 'Welcome to Ownly 🎉',
    `${name ? `Hi ${name},` : 'Hi there,'}\n\nWelcome to Ownly! We're so glad you're here.\n\nThe next step is to create your child's first free personalized story.\n\nGet started: ${ctaUrl}`,
  );
}
