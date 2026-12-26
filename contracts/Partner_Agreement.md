# Partner (Referral Commission) Agreement (Template)

**Status: DRAFT TEMPLATE — not a signed contract.** This is a reusable
agreement for the Ownly Partner Program (referral-commission affiliates,
not a print/logistics vendor — see `Logistics_Agreement.md` for that), to
be reviewed by qualified UAE counsel and completed with each partner's
details before either party signs it. Bracketed fields (`[ ]`) must be
filled in; anything not bracketed is proposed standard language, still
subject to negotiation and legal review. The commercial terms below
(commission rates, minimum payout, hold period) mirror what the live
product actually enforces as of this draft — see
`src/lib/domain/partner-commission.ts` and
`supabase/migrations/0063_partner_portal.sql`/`0070_*.sql` — so if either
changes, this document must be updated to match, not the other way round.

---

**This Agreement** is made on **[Date]** between:

**(1) Ownly**, [legal entity name — free zone and trade license number to
be confirmed on incorporation; as of this draft the founder is pursuing
registration via a Sharjah free zone], of Sharjah, United Arab Emirates
("**Ownly**", "**we**", "**us**"); and

**(2) [Partner legal name]**, [an individual / a company incorporated in
[jurisdiction], trade license number **[ ]**], of **[address]**
("**the Partner**"),

each a "**Party**" and together the "**Parties**".

## 1. Purpose and scope

Ownly operates a Partner Program under which an approved Partner is given
a unique referral code/link to promote Ownly's personalised storybook
subscriptions and single-story purchases, in exchange for a commission on
resulting paid orders. This Agreement governs that relationship. It does
not make the Partner an employee, agent, or reseller of Ownly, and the
Partner has no authority to bind Ownly to anything.

## 2. Referral code and promotion

1. Ownly issues the Partner a unique referral code (shown in the
   Partner's own dashboard). The Partner may promote Ownly only using
   honest, non-misleading marketing, and must not: make claims about
   Ownly's product Ownly hasn't authorised, imply an employment or
   partnership relationship beyond this Agreement, or use paid search
   advertising on Ownly's own brand terms without written permission.
2. A customer order is attributed to the Partner only when the referral
   code is applied at checkout and recorded against that order — Ownly
   does not backfill or manually attribute an order after the fact.

## 3. Commission structure

1. The Partner earns commission on every order attributed to their
   referral code as follows, calculated on the **net amount actually paid
   by the customer** (after any discount, e.g. a Founding Member
   promotional price — the commission is never calculated on a list price
   the customer didn't pay):
   - **12%** on a new subscription or a single-story purchase.
   - **6%** on every subsequent renewal of that same subscription.

   (These rates are fixed platform policy, not negotiated per partner —
   see `PARTNER_COMMISSION_RATE_NEW_OR_SINGLE_STORY`/`_RENEWAL` in
   `src/lib/domain/partner-commission.ts` — so they are deliberately
   *not* bracketed, unlike the figures below that are still open for
   counsel/founder decision.)
2. These rates may be changed by Ownly for **future** orders only, with
   **[30] days'** notice to the Partner; a rate change never applies
   retroactively to an order already placed.
3. No commission is earned, and none becomes payable, on an order that is
   refunded, charged back, or disputed, in whole or in part — see clause 5
   (Refunds and chargebacks).

## 4. Payout terms

1. **Hold period.** Commission from an order only becomes payable once the
   **calendar month in which the order was placed has fully ended** — for
   example, commission from an order placed on 10 January becomes payable
   from 1 February, not before. This exists so a refund or chargeback
   within that same month (clause 5) is deducted before any payout is
   requested, not clawed back afterward.
2. **Minimum payout threshold.** Ownly batches a payout to the Partner
   only once their payable (hold-period-cleared) commission reaches at
   least **USD 50 (or the AED equivalent, currently AED 184, at Ownly's
   prevailing conversion rate)** ["**the $50 lockdown**"]. Commission
   below this threshold is not forfeited — it carries forward and
   accumulates until the threshold is reached in a later month.
3. **Currency.** Where a Partner has payable commission in more than one
   currency, Ownly combines it into a single total in the Partner's chosen
   payout currency (AED or USD) at a fixed conversion rate (the UAE
   Central Bank's AED/USD peg, currently 1 USD = 3.6725 AED) before
   paying out — never a floating market rate.
4. **Method and timing.** Ownly pays the batched amount by bank transfer
   to the payout details the Partner has on file in their dashboard,
   within **[14] business days** of the batch being created. Ownly bears
   no liability for a delayed or failed payout caused by incorrect payout
   details the Partner provided.
5. The Partner is solely responsible for any tax obligations arising from
   commission received; Ownly does not withhold tax on the Partner's
   behalf unless UAE law requires it.

## 5. Refunds and chargebacks

1. If an order Ownly already paid commission on is later refunded (in
   full or in part) or successfully charged back by the customer's bank,
   the corresponding commission — in full, or the proportional share for
   a partial refund — is **not earned** and Ownly may deduct it from the
   Partner's next payout batch, or invoice the Partner directly for it if
   no future payout is expected within **[60] days**.
2. A refund or chargeback on an order still within its hold period
   (clause 4.1) is simply excluded from that order ever becoming payable
   — no deduction is needed since nothing was paid out yet.
3. Ownly will note the reason for any such deduction in the Partner's
   dashboard order history.

## 6. Partner Program status and approval

Ownly may approve, pause, or reject any partner application at its sole
discretion. A paused Partner's existing referral code stops attributing
new orders, but does not affect commission already earned on orders
placed before the pause.

## 7. Confidentiality

Each Party will keep the other's confidential business information
(commission rates not publicly disclosed, order volumes, and this
Agreement's terms) confidential, using it only to perform this Agreement,
for **[2] years** after termination.

## 8. Term and termination

This Agreement begins on the date above and continues until terminated by
either Party on **[14] days'** written notice, or immediately by Ownly for
the Partner's breach of clause 2 (honest promotion) or fraudulent referral
activity. On termination, any commission already earned (clause 3) and
past its hold period (clause 4.1) remains payable per clause 4; commission
from an order placed after the termination date is not earned.

## 9. Independent contractor

The Partner is an independent contractor, not an employee, agent, or
partner of Ownly. Nothing in this Agreement creates a partnership, joint
venture, agency, or employment relationship.

## 10. Governing law and disputes

This Agreement is governed by the laws of the United Arab Emirates as
applied in the Emirate of Sharjah. The Parties will first attempt to
resolve any dispute by good-faith negotiation; failing resolution within
**[30] days**, the dispute will be referred to **[the courts of Sharjah /
an arbitration forum — to be confirmed with counsel]**.

## 11. Notices

Notices under this Agreement must be in writing and sent to the addresses
above (or an updated address notified in writing), by email with
confirmed receipt.

---

**Signed for and on behalf of Ownly:**
Name: _______________________  Title: _______________________  Date: _______

**Signed by the Partner:**
Name: _______________________  Title: _______________________  Date: _______
