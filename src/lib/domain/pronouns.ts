import type { Locale } from '@/i18n/config';

/** Binary only — see docs/DECISIONS.md "Pronoun is binary only (no
 * 'they')". */
export type Pronoun = 'she' | 'he';

/** English pronoun forms. */
const EN_FORMS: Record<Pronoun, { subject: string; possessive: string; object: string }> = {
  she: { subject: 'she', possessive: 'her', object: 'her' },
  he: { subject: 'he', possessive: 'his', object: 'him' },
};

export function englishPronoun(pronoun: Pronoun, form: 'subject' | 'possessive' | 'object'): string {
  return EN_FORMS[pronoun][form];
}

/**
 * Arabic verb/phrase conjugations are gendered throughout MSA, unlike
 * English. Rather than a blunt word-for-word translation, each Arabic
 * template references a small fixed vocabulary of narrative verb-phrases
 * (see ArabicVerbKey) and this dictionary supplies the correct form for
 * she/he — see docs/DECISIONS.md "Pronoun is binary only (no 'they')" for
 * why a third, plural/neutral form isn't offered.
 */
export const ARABIC_VERB_KEYS = [
  'felt_happy',
  'felt_worried',
  'felt_proud',
  'felt_scared',
  'felt_grateful',
  'said',
  'decided',
  'smiled',
  'learned',
  'promised',
  'went',
  'washed_hands',
  'brushed_teeth',
  'tried',
  'ate',
  'wanted',
  'hugged',
  'saved',
  'counted',
  'shared',
  'sang',
  'waved',
  'celebrated',
  'subject_pronoun',
  // Added to close a class of gender-agreement bugs where a template
  // hardcoded a masculine verb/phrase for the CHILD's own action instead
  // of using a token — see docs/DECISIONS.md "Arabic gender-agreement
  // audit of the story templates".
  'told',
  'fills',
  'looked',
  'did_not_find',
  'asked_for_more',
  'ignored_teeth',
  'warned_the_child',
  'saw',
  'never_stopped_brushing',
  'stood',
  'while_holding_bag',
  'did_not_want',
  'made_new_friends',
  'could_not',
  'feels_present',
  'was_not_sure',
  'knew',
  'learns_present',
  'older_sibling_copula',
  'older_sibling_noun',
  'showed_toy',
  'helped_choose',
  'accidentally_dropped',
  'thought_to_hide',
  'took_deep_breath',
  'imagined',
  'discovers_present',
  'emptied',
  'saved_it_up',
  'while_looking',
  'while_humming',
  'sat_down',
  'true_bubble_hero',
  'thought',
  'called_it_home',
  'heard',
  'went_together_dual',
  'clean_imperative',
  'opened_water',
  'put_soap',
  'to_eat_snack',
  // Added for the Ramadan/Eid/birthday/graduation templates (Phase D) —
  // see docs/DECISIONS.md.
  'gave',
  'helped',
  'woke_up',
  'wore',
  'opened_gift',
  'played',
  'blew_out_candles',
  'made_a_wish',
  'felt_excited',
  'walked_proudly',
  'received_certificate',
  // Added for the 8-page extension (pages 5-6 on every theme) — see
  // docs/DECISIONS.md "8-page structure: extending every template".
  'chose',
  'placed',
  'visited',
  'got',
  'taught',
  'noticed',
  'remembered',
  'holds_baby_carefully',
  'realized',
  'felt_light',
  'did_it_before',
  'was_first_member',
  'carried_tray',
  'asked',
  'beamed_with_pride',
  'made_it',
  'filled_jar',
  'did_them',
  'continues_kindness',
  'shares_on_eid',
  'found_card',
  'collects_artwork',
  'felt_brave_again',
  // Added for the "Being Kind to Others" / "Keep Smiling" educational
  // templates — see docs/DECISIONS.md.
  'felt_sad',
  'to_smile',
  'succeeded',
  // Added for the bedtime-fears, tidying-up and sharing/frustration
  // educational templates (everyday-habit catalogue gap-fill) — see
  // docs/DECISIONS.md.
  'slept_peacefully',
  'tidied_up',
  'felt_frustrated',
  'breathed_out',
] as const;

export type ArabicVerbKey = (typeof ARABIC_VERB_KEYS)[number];

export const ARABIC_CONJUGATIONS: Record<ArabicVerbKey, Record<Pronoun, string>> = {
  subject_pronoun: { she: 'هي', he: 'هو' },
  felt_happy: { she: 'شعرت بالسعادة', he: 'شعر بالسعادة' },
  felt_worried: { she: 'شعرت بالقلق', he: 'شعر بالقلق' },
  felt_proud: { she: 'شعرت بالفخر', he: 'شعر بالفخر' },
  felt_scared: { she: 'شعرت بالخوف قليلا', he: 'شعر بالخوف قليلا' },
  felt_grateful: { she: 'شعرت بالامتنان', he: 'شعر بالامتنان' },
  said: { she: 'قالت', he: 'قال' },
  decided: { she: 'قررت', he: 'قرر' },
  smiled: { she: 'ابتسمت', he: 'ابتسم' },
  learned: { she: 'تعلمت', he: 'تعلم' },
  promised: { she: 'وعدت', he: 'وعد' },
  went: { she: 'ذهبت', he: 'ذهب' },
  washed_hands: { she: 'غسلت يديها', he: 'غسل يديه' },
  brushed_teeth: { she: 'نظفت أسنانها', he: 'نظف أسنانه' },
  tried: { she: 'حاولت', he: 'حاول' },
  ate: { she: 'أكلت', he: 'أكل' },
  wanted: { she: 'أرادت', he: 'أراد' },
  hugged: { she: 'عانقت', he: 'عانق' },
  saved: { she: 'ادخرت', he: 'ادخر' },
  counted: { she: 'عدت', he: 'عد' },
  shared: { she: 'شاركت', he: 'شارك' },
  sang: { she: 'غنت', he: 'غنى' },
  waved: { she: 'لوحت', he: 'لوح' },
  celebrated: { she: 'احتفلت', he: 'احتفل' },
  told: { she: 'أخبرت', he: 'أخبر' },
  fills: { she: 'تملأ', he: 'يملأ' },
  looked: { she: 'نظرت', he: 'نظر' },
  did_not_find: { she: 'لم تجد', he: 'لم يجد' },
  asked_for_more: { she: 'وطلبت', he: 'وطلب' },
  ignored_teeth: {
    she: 'أن تتجاهل تنظيف أسنانها',
    he: 'أن يتجاهل تنظيف أسنانه',
  },
  warned_the_child: { she: 'فحذرتها', he: 'فحذرته' },
  saw: { she: 'رأت', he: 'رأى' },
  never_stopped_brushing: {
    she: 'لم تتوقف عن تنظيف أسنانها',
    he: 'لم يتوقف عن تنظيف أسنانه',
  },
  stood: { she: 'وقفت', he: 'وقف' },
  while_holding_bag: {
    she: 'وهي تمسك حقيبتها',
    he: 'وهو يمسك حقيبته',
  },
  did_not_want: { she: 'ترغب', he: 'يرغب' },
  made_new_friends: { she: 'كونت', he: 'كون' },
  could_not: { she: 'تستطع', he: 'يستطع' },
  feels_present: { she: 'تشعر', he: 'يشعر' },
  was_not_sure: {
    she: 'لم تكن متأكدة',
    he: 'لم يكن متأكدا',
  },
  knew: { she: 'عرفت', he: 'عرف' },
  learns_present: { she: 'تتعلم', he: 'يتعلم' },
  older_sibling_copula: { she: 'تكون', he: 'يكون' },
  older_sibling_noun: {
    she: 'أختا كبيرة وحنونة',
    he: 'أخا كبيرا وحنونا',
  },
  showed_toy: { she: 'أرته', he: 'أراه' },
  helped_choose: { she: 'وحتى ساعدت', he: 'وحتى ساعد' },
  accidentally_dropped: { she: 'أسقطت', he: 'أسقط' },
  thought_to_hide: {
    she: 'وفكرت أن تخفي ما حدث وألا تخبر أحدا',
    he: 'وفكر أن يخفي ما حدث وألا يخبر أحدا',
  },
  took_deep_breath: { she: 'أخذت', he: 'أخذ' },
  imagined: { she: 'تخيلت', he: 'تخيل' },
  discovers_present: { she: 'تكتشف', he: 'يكتشف' },
  emptied: { she: 'أفرغت', he: 'أفرغ' },
  saved_it_up: { she: 'ادخرتها', he: 'ادخرها' },
  while_looking: { she: 'وهي تنظر', he: 'وهو ينظر' },
  while_humming: { she: 'وهي تدندن', he: 'وهو يدندن' },
  sat_down: { she: 'جلست', he: 'جلس' },
  true_bubble_hero: {
    she: 'بطلة فقاعات حقيقية',
    he: 'بطل فقاعات حقيقي',
  },
  thought: { she: 'فكرت', he: 'فكر' },
  called_it_home: { she: 'سمته', he: 'سماه' },
  heard: { she: 'سمعت', he: 'سمع' },
  went_together_dual: { she: 'ذهبتا', he: 'ذهبا' },
  clean_imperative: { she: 'نظفي', he: 'نظف' },
  opened_water: { she: 'فتحت', he: 'فتح' },
  put_soap: { she: 'ووضعت', he: 'ووضع' },
  to_eat_snack: { she: 'لتأكل', he: 'ليأكل' },
  gave: { she: 'أعطت', he: 'أعطى' },
  helped: { she: 'ساعدت', he: 'ساعد' },
  woke_up: { she: 'استيقظت', he: 'استيقظ' },
  wore: { she: 'ارتدت', he: 'ارتدى' },
  opened_gift: { she: 'فتحت هديتها', he: 'فتح هديته' },
  played: { she: 'لعبت', he: 'لعب' },
  blew_out_candles: { she: 'نفخت على الشموع', he: 'نفخ على الشموع' },
  made_a_wish: { she: 'تمنت أمنية', he: 'تمنى أمنية' },
  felt_excited: { she: 'شعرت بالحماس', he: 'شعر بالحماس' },
  walked_proudly: { she: 'مشت بفخر', he: 'مشى بفخر' },
  received_certificate: {
    she: 'استلمت شهادتها',
    he: 'استلم شهادته',
  },
  chose: { she: 'اختارت', he: 'اختار' },
  placed: { she: 'وضعت', he: 'وضع' },
  visited: { she: 'زارت', he: 'زار' },
  got: { she: 'حصلت', he: 'حصل' },
  taught: { she: 'علمت', he: 'علم' },
  noticed: { she: 'لاحظت', he: 'لاحظ' },
  remembered: { she: 'تذكرت', he: 'تذكر' },
  holds_baby_carefully: {
    she: 'تحمله بعناية وتدعم رأسه',
    he: 'يحمله بعناية ويدعم رأسه',
  },
  realized: { she: 'أدركت', he: 'أدرك' },
  felt_light: { she: 'شعرت بالخفة', he: 'شعر بالخفة' },
  did_it_before: { she: 'فعلت', he: 'فعل' },
  was_first_member: {
    she: 'كانت أول عضو فيه',
    he: 'كان أول عضو فيه',
  },
  carried_tray: { she: 'حملت', he: 'حمل' },
  asked: { she: 'سألت', he: 'سأل' },
  beamed_with_pride: {
    she: 'أشرق وجهها فخرا',
    he: 'أشرق وجهه فخرا',
  },
  made_it: { she: 'صنعتها', he: 'صنعها' },
  filled_jar: { she: 'ملأت', he: 'ملأ' },
  did_them: { she: 'قامت', he: 'قام' },
  continues_kindness: {
    she: 'تستمر باللطف',
    he: 'يستمر باللطف',
  },
  shares_on_eid: { she: 'تشارك في العيد', he: 'يشارك في العيد' },
  found_card: { she: 'وجدت', he: 'وجد' },
  collects_artwork: { she: 'تجمع', he: 'يجمع' },
  felt_brave_again: {
    she: 'شعرت بالشجاعة مجددا',
    he: 'شعر بالشجاعة مجددا',
  },
  // Added for the "Being Kind to Others" / "Keep Smiling" educational
  // templates — see docs/DECISIONS.md "Category cards + popup template
  // picker" (same decision entry covers the new-templates work).
  felt_sad: { she: 'شعرت بالحزن', he: 'شعر بالحزن' },
  to_smile: { she: 'أن تبتسم', he: 'أن يبتسم' },
  succeeded: { she: 'نجحت', he: 'نجح' },
  slept_peacefully: { she: 'نامت بهدوء', he: 'نام بهدوء' },
  tidied_up: { she: 'رتبت', he: 'رتب' },
  felt_frustrated: {
    she: 'شعرت بشعور ساخن من الإحباط',
    he: 'شعر بشعور ساخن من الإحباط',
  },
  breathed_out: { she: 'زفرت الهواء ببطء', he: 'زفر الهواء ببطء' },
};

/**
 * Arabic possessive/object pronoun suffixes ("his"/"her" when fused onto
 * a noun, or "him"/"her" when fused onto a verb — the same two suffixes
 * cover both in MSA). Used via the {ps} token directly appended to a
 * word stem in template text (e.g. "عائلت{ps}"), unlike {v:...} keys
 * which supply a whole conjugated word.
 */
export const ARABIC_POSSESSIVE_SUFFIX: Record<Pronoun, string> = {
  she: 'ها',
  he: 'ه',
};

export function arabicVerb(key: ArabicVerbKey, pronoun: Pronoun): string {
  return ARABIC_CONJUGATIONS[key][pronoun];
}

export function isArabicVerbKey(key: string): key is ArabicVerbKey {
  return (ARABIC_VERB_KEYS as readonly string[]).includes(key);
}

export function pronounLabel(locale: Locale, pronoun: Pronoun): string {
  if (locale === 'ar') return ARABIC_CONJUGATIONS.subject_pronoun[pronoun];
  return EN_FORMS[pronoun].subject;
}
