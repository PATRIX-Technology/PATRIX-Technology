/**
 * Hand-written mirror of the Supabase schema (supabase/migrations/*.sql).
 * Once a real Supabase project exists, regenerate with:
 *   npx supabase gen types typescript --project-id <id> > src/types/database.ts
 * and reconcile any drift with this file's domain-level Zod schemas.
 */

export type TenantRole = 'nursery_owner' | 'nursery_admin' | 'nursery_staff';
export type TenantStatus = 'active' | 'suspended' | 'closed';
/** A "family" tenant is an individual parent/guardian account — see
 * docs/DECISIONS.md "Phase 4: families are tenants". */
export type TenantType = 'nursery' | 'family';
export type ReferralStatus = 'pending' | 'rewarded';
export type StorySuggestionStatus = 'new' | 'reviewed' | 'added' | 'declined';
/** Founder decision: every child gets a definite gender, so this is
 * binary only — see docs/DECISIONS.md "Pronoun is binary only (no
 * 'they')". The Postgres enum backing this column (pronoun_type) still
 * technically has a 'they' member for historical reasons (Postgres can't
 * drop an enum value without recreating the type), but nothing in the
 * app will ever read or write it again. */
export type Pronoun = 'she' | 'he';
/** Drives culturally-appropriate illustration only (see
 * src/lib/domain/nationality.ts) -- not used for any legal/compliance
 * purpose. 'other' is a deliberate catch-all, not an omission; see
 * docs/DECISIONS.md "Nationality drives culturally-appropriate
 * illustration, not separate templates". */
export type Nationality =
  | 'emirati' | 'saudi' | 'kuwaiti' | 'qatari' | 'bahraini' | 'omani'
  | 'egyptian' | 'jordanian' | 'lebanese' | 'syrian' | 'palestinian' | 'iraqi'
  | 'iranian' | 'turkish' | 'yemeni' | 'moroccan' | 'algerian' | 'tunisian'
  | 'libyan' | 'sudanese' | 'mauritanian' | 'indian' | 'pakistani' | 'bangladeshi'
  | 'afghan' | 'sri_lankan' | 'nepali' | 'bhutanese' | 'maldivian' | 'kazakh'
  | 'uzbek' | 'turkmen' | 'kyrgyz' | 'tajik' | 'azerbaijani' | 'georgian'
  | 'armenian' | 'filipino' | 'chinese' | 'taiwanese' | 'japanese' | 'south_korean'
  | 'north_korean' | 'mongolian' | 'thai' | 'vietnamese' | 'cambodian' | 'laotian'
  | 'burmese' | 'malaysian' | 'singaporean' | 'indonesian' | 'bruneian' | 'east_timorese'
  | 'british' | 'irish' | 'french' | 'german' | 'spanish' | 'portuguese'
  | 'italian' | 'dutch' | 'belgian' | 'swiss' | 'austrian' | 'swedish'
  | 'norwegian' | 'danish' | 'finnish' | 'icelandic' | 'polish' | 'czech'
  | 'slovak' | 'hungarian' | 'romanian' | 'bulgarian' | 'greek' | 'croatian'
  | 'serbian' | 'bosnian' | 'slovenian' | 'albanian' | 'macedonian' | 'montenegrin'
  | 'kosovar' | 'moldovan' | 'ukrainian' | 'belarusian' | 'russian' | 'lithuanian'
  | 'latvian' | 'estonian' | 'luxembourgish' | 'maltese' | 'cypriot' | 'monacan'
  | 'liechtensteiner' | 'san_marinese' | 'andorran' | 'nigerian' | 'nigerien' | 'chadian'
  | 'senegalese' | 'gambian' | 'guinean' | 'guinea_bissauan' | 'sierra_leonean' | 'liberian'
  | 'ivorian' | 'ghanaian' | 'togolese' | 'beninese' | 'cameroonian' | 'central_african'
  | 'equatorial_guinean' | 'gabonese' | 'congolese_brazzaville' | 'congolese_kinshasa' | 'angolan' | 'zambian'
  | 'malawian' | 'mozambican' | 'zimbabwean' | 'botswanan' | 'namibian' | 'basotho'
  | 'swazi' | 'kenyan' | 'ugandan' | 'tanzanian' | 'rwandan' | 'burundian'
  | 'somali' | 'djiboutian' | 'eritrean' | 'ethiopian' | 'south_sudanese' | 'cape_verdean'
  | 'sao_tomean' | 'comorian' | 'mauritian' | 'seychellois' | 'malagasy' | 'burkinabe'
  | 'malian' | 'south_african' | 'american' | 'canadian' | 'mexican' | 'guatemalan'
  | 'belizean' | 'honduran' | 'salvadoran' | 'nicaraguan' | 'costa_rican' | 'panamanian'
  | 'cuban' | 'jamaican' | 'haitian' | 'dominican_republic' | 'dominica_island' | 'bahamian'
  | 'barbadian' | 'trinidadian' | 'grenadian' | 'vincentian' | 'saint_lucian' | 'antiguan'
  | 'kittitian' | 'brazilian' | 'argentine' | 'chilean' | 'uruguayan' | 'paraguayan'
  | 'bolivian' | 'peruvian' | 'ecuadorian' | 'colombian' | 'venezuelan' | 'guyanese'
  | 'surinamese' | 'australian' | 'new_zealander' | 'fijian' | 'papua_new_guinean' | 'solomon_islander'
  | 'vanuatuan' | 'samoan' | 'tongan' | 'kiribati' | 'tuvaluan' | 'nauruan'
  | 'palauan' | 'marshallese' | 'micronesian' | 'other';
export type AppLocale = 'en' | 'ar';
export type ConsentStatus = 'not_requested' | 'pending' | 'granted' | 'declined' | 'withdrawn';
export type NativeReviewStatus = 'draft' | 'reviewed';
export type StoryStatus =
  | 'DRAFT'
  | 'QUEUED'
  | 'GENERATING'
  | 'GENERATED'
  | 'NEEDS_REVIEW'
  | 'APPROVED'
  | 'REJECTED'
  | 'FAILED';
export type PageImageStatus = 'PENDING' | 'QUEUED' | 'GENERATING' | 'GENERATED' | 'FAILED';
export type JobStatus = 'QUEUED' | 'RUNNING' | 'SUCCEEDED' | 'FAILED';
export type PrintOrderStatus = 'pending' | 'paid' | 'printing' | 'shipped' | 'cancelled';
export type JobType = 'GENERATE_PAGE_IMAGE' | 'RENDER_PDF';
export type SubscriptionStatus =
  | 'pending_approval'
  | 'trialing'
  | 'active'
  | 'past_due'
  | 'canceled'
  | 'incomplete';

export interface AvatarConfig {
  hair: string;
  skinTone: string;
  outfitColor: string;
  accessory: string;
}

export interface Profile {
  id: string;
  full_name: string;
  is_platform_owner: boolean;
  mfa_enrolled: boolean;
  partner_code: string | null;
  partner_code_applied_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Tenant {
  id: string;
  name: string;
  slug: string;
  status: TenantStatus;
  tenant_type: TenantType;
  logo_asset_path: string | null;
  brand_primary_color: string | null;
  default_locale: AppLocale;
  data_retention_days: number;
  photo_personalization_opt_in: boolean;
  /** Shareable code this tenant can hand out to invite others — see
   * docs/DECISIONS.md "Referral program replaces gifting". */
  referral_code: string | null;
  /** Platform-owner-set flag granting the Founding Partner discount
   * automatically at checkout — see docs/DECISIONS.md "Founding Partner
   * flag replaces self-serve coupon code". */
  founding_partner_discount: boolean;
  /** Ad hoc, founder-set percent-off for this tenant specifically — see
   * docs/DECISIONS.md "Special discount percent, independent of Founding
   * Partner". Null means no special discount. */
  special_discount_percent: number | null;
  created_at: string;
  updated_at: string;
}

export interface Referral {
  id: string;
  referrer_tenant_id: string;
  invitee_tenant_id: string;
  status: ReferralStatus;
  reward_stories: number | null;
  created_at: string;
  rewarded_at: string | null;
}

/** Result row of get_referral_summary() — backs the "Invite & earn free
 * stories" settings card. */
export interface ReferralSummary {
  referral_code: string | null;
  pending_count: number;
  rewarded_count: number;
  total_stories_earned: number;
}

export interface StoryTemplateSuggestion {
  id: string;
  tenant_id: string;
  submitted_by: string | null;
  topic: string;
  description: string;
  status: StorySuggestionStatus;
  created_at: string;
}

export interface TenantMember {
  tenant_id: string;
  user_id: string;
  role: TenantRole;
  created_at: string;
}

export interface Child {
  id: string;
  tenant_id: string;
  first_name: string;
  /** Optional English family name — record-keeping only, never used in
   * story generation (which uses first names only). */
  last_name: string | null;
  /** Optional Arabic spelling of the first name, used in place of
   * first_name when generating an Arabic-locale story — see
   * docs/DECISIONS.md "Bilingual name fields for children". */
  arabic_first_name: string | null;
  /** Optional Arabic spelling of the family name — record-keeping only. */
  arabic_last_name: string | null;
  pronoun: Pronoun;
  nationality: Nationality;
  class_name: string | null;
  preferred_language: AppLocale;
  /** Whether this child's stories should default to being generated in
   * both English and Arabic at once — see docs/DECISIONS.md "Bilingual
   * -in-one-book generation". */
  bilingual_stories: boolean;
  avatar_config: AvatarConfig;
  consent_status: ConsentStatus;
  photo_asset_path: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ConsentRequest {
  id: string;
  tenant_id: string;
  child_id: string;
  token_hash: string;
  scope: { story: boolean; photo: boolean };
  status: ConsentStatus;
  requested_by: string | null;
  requested_at: string;
  responded_at: string | null;
  withdrawn_at: string | null;
  expires_at: string;
}

export interface StoryThemeTemplateRow {
  id: string;
  theme_key: string;
  locale: AppLocale;
  title: string;
  synopsis: string;
  mascot_name: string;
  pages: { order: number; text: string; image_prompt: string }[];
  native_review_status: NativeReviewStatus;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Story {
  id: string;
  tenant_id: string;
  child_id: string;
  theme_key: string;
  locale: AppLocale;
  status: StoryStatus;
  avatar_config_snapshot: AvatarConfig;
  pronoun_snapshot: Pronoun;
  rejected_reason: string | null;
  pdf_asset_path: string | null;
  bulk_export_id: string | null;
  created_by: string | null;
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface StoryPage {
  id: string;
  story_id: string;
  page_number: number;
  text: string;
  image_prompt: string;
  image_asset_path: string | null;
  image_status: PageImageStatus;
  provider: string | null;
  cost_usd: number;
  attempts: number;
  regenerate_count: number;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

export interface StoryJob {
  id: string;
  story_id: string;
  page_id: string | null;
  job_type: JobType;
  status: JobStatus;
  attempts: number;
  max_attempts: number;
  next_retry_at: string;
  last_error: string | null;
  claimed_at: string | null;
  created_at: string;
  updated_at: string;
  /** True only for a GENERATE_PAGE_IMAGE job queued by regenerate_story_page
   * (migration 0055) -- never for an original story-creation job. Lets the
   * worker refund the page's regenerate_count if this job ultimately fails. */
  is_regeneration: boolean;
}

export interface Plan {
  id: string;
  key: string;
  name: string;
  price_monthly_cents: number;
  price_annual_cents: number;
  currency: string;
  vat_inclusive: boolean;
  stories_per_month: number;
  /** Fixed number of story-template suggestions a tenant on this plan may
   * submit per billing period — synced into quotas.suggestions_included_this_period
   * at checkout (sync_quota_to_plan, 0038). Not a rate limit; resets with
   * the billing period like stories_per_month does. */
  suggestion_requests_per_month: number;
  seats_included: number;
  stripe_price_id_monthly: string | null;
  stripe_price_id_annual: string | null;
  /** Live-mode counterparts of the two columns above -- see migration
   * 0107 and selectStripePriceId() in src/lib/billing/stripe.ts. Null
   * until the go-live key swap fills them in. */
  stripe_price_id_monthly_live: string | null;
  stripe_price_id_annual_live: string | null;
  is_active: boolean;
  /** Which kind of tenant this plan is priced for — enforced at checkout,
   * a nursery cannot buy a family-priced plan and vice versa. */
  audience: TenantType;
  created_at: string;
}

export interface Subscription {
  id: string;
  tenant_id: string;
  plan_id: string | null;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  status: SubscriptionStatus;
  trial_story_used: boolean;
  current_period_start: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  created_at: string;
  updated_at: string;
}

/** Result row of get_platform_sample_stories() — see docs/DECISIONS.md
 * "Removing the free trial story". Shown on a new family account's
 * dashboard in place of a free trial story. */
export interface PlatformSampleStory {
  story_id: string;
  theme_key: string;
  locale: AppLocale;
  title: string;
  synopsis: string;
  first_page_text: string | null;
  first_page_image_asset_path: string | null;
}

export interface Quota {
  tenant_id: string;
  stories_included_this_period: number;
  stories_used_this_period: number;
  suggestions_included_this_period: number;
  suggestions_used_this_period: number;
  period_start: string;
  period_end: string;
  hard_cap: boolean;
  updated_at: string;
}

export interface AuditLog {
  id: string;
  tenant_id: string | null;
  actor_user_id: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}
