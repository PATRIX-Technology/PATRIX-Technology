/**
 * The illustration prompt sent to Gemini. For English pages, asks for
 * artwork only — English captions are drawn afterwards by our own code
 * with the embedded Latin font (that path was never broken; Latin text
 * needs no contextual shaping). For Arabic pages, asks Gemini to bake
 * the exact caption text into the image itself as a caption band.
 *
 * This split exists because no PDF text-drawing approach this project
 * tried correctly shaped Arabic script from the embedded font — verified
 * repeatedly by rendering to an actual PDF, rasterising it, and comparing
 * pixel-for-pixel against real shaping engines (see docs/DECISIONS.md
 * "Arabic PDF text shaping" for the full history). Gemini's own image
 * model, asked directly, renders correctly joined, legible Arabic
 * typography — confirmed the same way, by generating a real image and
 * inspecting the pixels. See docs/DECISIONS.md "Arabic captions baked
 * into the illustration".
 */

// Deliberately NOT "culturally appropriate for a UAE/Gulf audience" (the
// original wording) -- a founder-reported real render showed Gemini
// reading that as "dress every character in a kandura/ghutra by
// default," on a theme (a birthday party) with no reason to be
// nationality-specific at all. The product serves every nationality in
// the UAE, not just Emiratis, so the default has to be neutral; a theme
// that genuinely IS cultural (Eid, Ramadan, National Day) still gets
// that from its own scene description, which this doesn't override.
export const BRAND_STYLE_PROMPT =
  'Warm, premium children\'s storybook illustration, soft rounded shapes, gentle consistent ' +
  'lighting, cozy detailed background, an anime-influenced but wholesome children\'s-book art ' +
  'style. Characters wear simple, everyday modern clothing -- never a specific region\'s ' +
  'traditional or national dress (e.g. no kandura, ghutra, abaya, or similar) unless the scene ' +
  'description below explicitly calls for it -- so every child feels represented regardless of ' +
  'nationality or background. Portrait orientation, centred composition.';

/** Founder directive: the nursery/organisation's or family's real name must
 * never appear inside a generated image, as a name, sign, or logo of any
 * kind. Nothing currently feeds that name into a prompt (see
 * docs/DECISIONS.md "Organisation/family name must never reach a generated
 * image" — template captions that used to reference it were rewritten to a
 * generic "nursery"/"الحضانة"), but this stays as an explicit, unconditional
 * instruction to Gemini itself, appended to every prompt regardless of
 * locale, so it holds even if a future template or scene description ever
 * reintroduces one. */
const NO_ORGANISATION_NAME_INSTRUCTION =
  'Under no circumstances render the nursery\'s, school\'s, organisation\'s, or family\'s real ' +
  'name anywhere in the image — not as text, not on a sign, book cover, uniform, or logo. If a ' +
  'name like that appears anywhere in this prompt or the caption text below, treat it as ' +
  'forbidden and omit it entirely; it must never appear as pixels in the image.';

/** Founder directive from a real nursery call: regardless of a child's
 * nationality (see {family_dress} in templates.ts, which only ever
 * varies surface-level dress, never this), every generated illustration
 * must stay appropriate for an Islamic-values UAE nursery/family
 * audience. Unconditional and applied to every prompt, not tied to any
 * specific template or nationality — see docs/DECISIONS.md "Nationality
 * drives culturally-appropriate illustration, not separate templates".
 * Backed up, not duplicated, by an explicit rejection category in the
 * post-generation moderation check (safety.ts). */
/** Confirmed real bug (founder-reported, Kaden's "My First Day at Nursery"
 * sample): a scene naming a single mascot ("cartoon fox mascot smiling
 * nearby") rendered as TWO foxes in one frame — nothing in the prompt told
 * Gemini a named secondary character should appear only once. Unconditional
 * and applied to every prompt, the same way NO_ORGANISATION_NAME_INSTRUCTION
 * and ISLAMIC_CONTENT_SAFETY_INSTRUCTION are, since any template's mascot or
 * named secondary character can hit this, not just this one theme. */
const SINGLE_INSTANCE_CHARACTER_INSTRUCTION =
  'If the scene description names a secondary character or mascot (an animal companion, a ' +
  'classmate, a sidekick), render exactly one instance of that character in the frame. Never ' +
  'depict the same named character twice, as a duplicate, a mirror copy, or in more than one pose ' +
  'within a single illustration.';

const ISLAMIC_CONTENT_SAFETY_INSTRUCTION =
  'This illustration is for a children\'s storybook used by nurseries and families in the UAE, ' +
  'for every nationality and background represented on the roster. Regardless of the scene or any ' +
  'character\'s nationality, never depict: nudity, romantic or sexual content of any kind; ' +
  'Christmas (no Christmas tree, Santa, or related imagery), Halloween (no costumes, pumpkins, or ' +
  'jack-o-lanterns), or a clearly identifiable symbol of another specific non-Islamic religious ' +
  'holiday (e.g. a crucifix, a menorah, a Star of David); alcohol, gambling, or dating. Generic, ' +
  'non-religious party or home decor -- balloons, streamers, confetti, string lights, bunting, or ' +
  'a plain wreath/garland with no holiday-specific ornament on it -- is completely fine and must ' +
  'NOT be avoided as holiday imagery; only avoid decor that unmistakably signals one specific ' +
  'non-Islamic holiday. Keep all clothing modest and all content appropriate for an Islamic-values ' +
  'audience.';

export interface IllustrationPromptInput {
  sceneDescription: string;
  avatarConfig: { hair?: string; skinTone?: string; outfitColor?: string; accessory?: string };
  /** The child's pronoun (stories.pronoun_snapshot) — only used in the
   * avatar-config character description below (no reference photo); see
   * docs/DECISIONS.md "Gender in the illustration prompt" for why this
   * has to be spelled out explicitly rather than left for Gemini to
   * infer, and why a reference photo doesn't need it (the photo already
   * carries this visually). */
  pronoun: 'she' | 'he';
  hasReferencePhoto: boolean;
  hasReferenceImage: boolean;
  captionText: string;
  locale: 'en' | 'ar';
  /** See GenerateImageRequest.bilingual — forces the text-free image
   * branch below even when locale is 'ar', since a bilingual story draws
   * both captions afterwards via pdf-lib instead of baking either into
   * the illustration. */
  bilingual?: boolean;
}

const GENDER_DESCRIPTOR: Record<'she' | 'he', string> = {
  she: 'a girl',
  he: 'a boy',
};

export function buildIllustrationPrompt(input: IllustrationPromptInput): string {
  const parts = [
    BRAND_STYLE_PROMPT,
    NO_ORGANISATION_NAME_INSTRUCTION,
    ISLAMIC_CONTENT_SAFETY_INSTRUCTION,
    SINGLE_INSTANCE_CHARACTER_INSTRUCTION,
    `Scene: ${input.sceneDescription}`,
  ];

  if (input.hasReferencePhoto) {
    parts.push(
      'A reference photo of the real child is attached — illustrate a warm, cartoon/anime-style ' +
        'character clearly inspired by their likeness (hair, skin tone, general look), NOT a photo-realistic ' +
        'rendering — this must read as a storybook illustration, not a photo edit.',
    );
  } else {
    const { hair, skinTone, outfitColor, accessory } = input.avatarConfig;
    parts.push(
      `The child character is ${GENDER_DESCRIPTOR[input.pronoun]}, with: ${hair ?? 'curly black'} hair, ` +
        `${skinTone ?? 'medium'} skin tone, wearing an outfit in colour ${outfitColor ?? '#2FBFA6'}` +
        (accessory && accessory !== 'none' ? `, with a ${accessory}.` : '.'),
    );
  }

  if (input.hasReferenceImage) {
    parts.push(
      'A reference image of this same character from an earlier page in the story is attached — ' +
        'keep the character\'s face, hair, and outfit exactly consistent with that reference.',
    );
  }

  if (input.locale === 'ar' && !input.bilingual) {
    parts.push(
      'Render this exact Arabic caption directly in the image yourself, as a soft pastel rounded ' +
        'banner across the bottom of the frame (covering roughly the bottom 15-20%): right-to-left, ' +
        'correctly joined Arabic calligraphy, perfectly legible, like real printed book typography. ' +
        `The caption text is: "${input.captionText}". ` +
        'Reproduce it exactly, word for word, in plain undiacritized script exactly as given — do ' +
        'NOT add tashkeel or harakat (fatha, damma, kasra, shadda, tanwin, or any vowel marks), and ' +
        'do not paraphrase, translate, shorten, or add to it. Do not render any other text, letters, ' +
        'words, numbers, logos, or writing anywhere else in the image — no signs, labels, book covers, ' +
        'clothing text, or watermarks — only this one caption band.',
    );
  } else if (input.bilingual) {
    // A bilingual page's overlay stacks English above Arabic in ONE
    // banner, noticeably taller than a single-language caption band —
    // see render.ts's bilingual caption-drawing branch. A founder-
    // reported real render showed a mascot cropped/hidden right where
    // this band sits, because the single-language 15% clearance below
    // wasn't enough room for it. 30% matches render.ts's own actual
    // (now-tightened) bilingual band height with real margin to spare.
    parts.push(
      'Absolutely no text, letters, words, numbers, logos, or writing anywhere in the image — no ' +
        'signs, labels, book covers, clothing text, or watermarks. Both an English and an Arabic ' +
        'caption are added separately afterwards, stacked together in one noticeably tall banner ' +
        'across the bottom of the frame — leave the very bottom 30% of the frame clearly free of ' +
        'important detail for that overlay: no character faces, mascots, or key story objects down ' +
        'there, even partially cropped. Keep every character and the mascot fully visible, well ' +
        'composed, and comfortably inside the upper 70% of the frame instead.',
    );
  } else {
    // Confirmed real bug (all-templates audit): render.ts's English caption
    // band grows with wrapped line count, and a real page's text commonly
    // wraps to 3+ lines at print size -- measured against every English
    // page across every template with the actual embedded font, 98 of 108
    // pages produce a band taller than a 15% clearance, worst case 29.3%
    // (donut_maker page 3, a 6-line wrap). 30% matches the bilingual
    // branch's own already-tuned value above, which was raised for this
    // exact failure (a mascot cropped behind the band) -- same fix, same
    // number, since the single-language band is drawn by the same
    // grows-with-line-count logic and reaches the same range in practice.
    parts.push(
      'Absolutely no text, letters, words, numbers, logos, or writing anywhere in the image — no ' +
        'signs, labels, book covers, clothing text, or watermarks. The caption is added separately ' +
        'afterwards and can wrap to several lines; leave the very top and very bottom 30% of the ' +
        'frame free of important detail for that text overlay.',
    );
  }

  return parts.join(' ');
}
