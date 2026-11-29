/**
 * The landing page's data source.
 *
 * `getLanding()` returns exactly the shape `handoff/next/lib/sanity/queries.ts`
 * promises, built from `content/landing.ts`. The page component does not know
 * or care where the data came from.
 *
 * THE SWAP POINT IS HERE. When the Sanity project exists, drop in
 * `lib/sanity/client.ts` and `lib/sanity/queries.ts` from the handoff and make
 * the body of `getLanding()` below `return client.fetch(landingQuery, ...)`.
 * Nothing in `app/page.tsx` or any component changes: same field names, same
 * types, same async signature. Keep `content/landing.ts` until that swap has
 * been verified against real documents, per docs/03 step 4.
 *
 * Every value below is read from `content/landing.ts`. Nothing is invented
 * here, and nothing should be. Two strings come from the design spec rather
 * than the chapter, and both are marked at their use site.
 */
import {
  board,
  candids,
  community,
  contact,
  channels,
  getInTouch,
  hero,
  inTheRoom,
  mission,
  programs as programsContent,
  stats as statsContent,
  statsAside,
  testimonials as testimonialsContent,
  voices,
  whatWeDo,
  type BoardMember,
  type Channel,
} from '@/content/landing';
import { JOIN_PATH } from '@/content/join';

export type Photo = {
  /**
   * Present on photos that live in a list rather than a fixed slot, which today
   * means the candids. FloatingCards keys and targets its lightbox by it, so
   * the same file can appear twice without the two entries colliding.
   */
  id?: string;
  src: string;
  alt: string;
  width: number;
  height: number;
  /** CSS object-position, tuned per photo in the design reference. */
  objectPosition?: string;
  /**
   * An unposed moment. Mirrors the `candid` boolean on Sanity's `chapterPhoto`
   * document, default false, and it is what `candids` below is filtered on.
   */
  candid?: boolean;
  event?: string;
  caption?: string;
};

export type Landing = {
  /**
   * Present because Sanity's landingPage document carries it and the Astro
   * content file carries it. Nothing renders it: the hero is exactly four
   * elements (wordmark, lede, one gold pill, photo) per DESIGN.md.
   */
  heroEyebrow: string;
  heroWordmark: string;
  heroLede: string;
  heroPrimaryCta: string;
  heroPhoto: Photo;

  missionHeadline: string;
  missionBody: string[];
  missionRotatorPrefix: string;
  missionRotator: string[];

  programsHeadline: string;
  programs: { title: string; body: string; pullQuote?: string; order: number; photo: Photo }[];

  stats: { value: string; label: string; confirmedOn: string }[];
  statsAside?: string;

  communityHeadline: string;
  communityBody: string[];
  communityRoll: Photo[];

  roomHeadline: string;
  marginalia?: string;
  /**
   * "In the Room". The candids that float as rotating planes (handoff/docs/07).
   * Replaced `roomGrid`, the four photos the retired 2x2 hover-duotone grid
   * read, on 2026-09-06.
   *
   * EVERY PHOTO IN HERE HAS `candid: true`, and that is a guarantee this
   * function makes rather than one the gallery checks. In Sanity it becomes the
   * `chapterPhoto` documents matching `candid == true`, which is the same
   * filter one layer further out; until then it is the `.filter` below.
   */
  candids: Photo[];

  /**
   * "Meet the board". The roster rendered by the layered stack intro and the
   * carousel that follows it. Names come from the supplied headshot filenames;
   * role and bio are lorem ipsum placeholders pending confirmed chapter info.
   */
  board: BoardMember[];

  voicesHeadline: string;
  testimonials: { quote: string; name: string; role?: string }[];

  /** For the alternate CardDeck play component. Unused on this page. */
  deckPhotos: Photo[];

  mailingListUrl: string;

  /** Get in Touch and the footer. Straight from the content file. */
  contactEmail: string;
  channels: Channel[];
  getInTouchHeadline: string;
  getInTouchBody: string;
  getInTouchFieldLabel: string;
  getInTouchPlaceholder: string;

  /**
   * The sliding-puzzle sentence. DESIGN.md: "Placeholder sentence until the
   * e-board writes theirs". Eight words for eight tiles. Design copy, not a
   * chapter claim, so it states nothing about the chapter that could be wrong.
   */
  puzzleSentence: string;
};

/**
 * `2026-08-12` is the date `content/landing.ts` records for the chapter
 * confirming both numbers. The spec sheet renders only stats that carry one,
 * and only when there are two or more of them.
 */
const STATS_CONFIRMED_ON = '2026-08-12';

/**
 * The pull quote between programs 2 and 3. It is the chapter's own sentence,
 * lifted from the Leadership program body in `content/landing.ts`, not a
 * testimonial and not attributed to a person. Specified verbatim in DESIGN.md.
 */
const PULL_QUOTE = 'Every board seat is a student one.';

/** docs/02 whimsy allowance: one marginalia note per page, this exact line. */
const MARGINALIA = 'we meant it about the snacks.';

/** docs/02: the placeholder until the e-board writes their own sentence. */
const PUZZLE_SENTENCE = 'You have a place in this room ✳';

export async function getLanding(): Promise<Landing> {
  return {
    heroEyebrow: hero.eyebrow,
    heroWordmark: hero.wordmark,
    heroLede: hero.lede,
    // The gold pill. `hero.ctas[1]` is the second CTA the redesign removed.
    heroPrimaryCta: hero.ctas[0].label,
    heroPhoto: hero.photo,

    missionHeadline: mission.headline,
    missionBody: [...mission.body],
    missionRotatorPrefix: mission.rotatorPrefix,
    missionRotator: [...mission.rotator],

    programsHeadline: whatWeDo.headline,
    programs: programsContent.map((p, i) => ({
      title: p.title,
      body: p.body,
      pullQuote: i === 1 ? PULL_QUOTE : undefined,
      order: i,
      photo: p.photo,
    })),

    stats: statsContent.map((s) => ({ ...s, confirmedOn: STATS_CONFIRMED_ON })),
    statsAside,

    communityHeadline: community.headline,
    communityBody: [...community.body],
    communityRoll: [...community.roll],

    roomHeadline: inTheRoom.headline,
    marginalia: MARGINALIA,
    /*
     * The gallery is candids only, and this is the single place that is
     * decided. `content/landing.ts` carries the whole pool with the reasoning
     * on each entry; three of the fifteen are a group shot, a posed portrait
     * and a staged gag, and they are filtered out here rather than deleted
     * there. When Sanity lands, this line becomes the `candid == true` clause
     * of the GROQ query and nothing downstream notices.
     */
    candids: candids.filter((p) => p.candid === true),

    board: [...board],

    voicesHeadline: voices.headline,
    // Empty on purpose. See the comment on `testimonials` in content/landing.ts.
    // The Voices section renders nothing at all while this has fewer than two.
    testimonials: [...testimonialsContent],

    deckPhotos: [...community.roll],

    // The retired Logicform is never handed out: the one sign-up is the membership application.
    mailingListUrl: JOIN_PATH,

    contactEmail: contact.email,
    channels: [...channels],
    getInTouchHeadline: getInTouch.headline,
    getInTouchBody: getInTouch.body,
    getInTouchFieldLabel: getInTouch.fieldLabel,
    getInTouchPlaceholder: getInTouch.placeholder,

    puzzleSentence: PUZZLE_SENTENCE,
  };
}
