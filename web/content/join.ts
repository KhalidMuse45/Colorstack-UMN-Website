/**
 * Copy for the join page, `join-form.html`: the membership application. Mirrors
 * the Pencil frames "join-form.html, Full Page" and "join-form.html, Submitted",
 * with the design's em dashes swapped for commas and full stops (chapter
 * preference). The form itself, its fields and its confirmation, is the shared
 * membership application in `./apply` (`applyFields`, `applyForm`,
 * `applySuccess`), the same one the Join tab on /apply renders.
 */

import { APPLY_PATH, internHero, internRoles } from './apply';

/** Route of the join form. Static export writes it as `out/join-form.html`. */
export const JOIN_PATH = '/join-form';

/**
 * Where the membership application posts, from /join-form and from the Join
 * tab on /apply. A Cloudflare Pages Function in `web/functions/api/join.ts`.
 */
export const JOIN_ENDPOINT = '/api/join';

export const joinHero = {
  eyebrow: 'ColorStack UMN · Membership application',
  headline: 'Pull up a chair.',
  body: "Membership is always open. Any major, any year, any background. There's a seat for you.",
  perks: ['Event invites, before they hit Instagram', 'Internship & recruiting deadlines', 'Chapter Notes, our monthly newsletter'],
  caption: 'ColorStack UMN, together at Walter.',
  back: 'Back to the site',
};

/** Left column after a successful submit. The note shows the shared `applySuccess` confirmation. */
export const joinSuccess = {
  eyebrow: 'Membership application · Submitted',
  headline: "Glad you're here.",
  body: "Your application is in. Here's what to expect over the next few weeks, and who to ask if anything's unclear.",
};

/** A step in the "after you join" list. `cta` renders an optional action under the step. */
export type JoinStep = {
  title: string;
  body: string;
  note: string;
  icon: 'users' | 'mail-check' | 'newspaper' | 'party' | 'arrow-up';
  cta?: string;
  /** Where the CTA goes. Defaults to the chapter Instagram. */
  ctaHref?: string;
  /** Icon beside the CTA. Defaults to instagram. */
  ctaIcon?: 'instagram' | 'arrow-up';
};

export const joinSteps = {
  eyebrow: '01 / After you join',
  title: "Here's what happens next.",
  aside: ['No hoops, no interview.', "Just a seat that's already yours."],
  steps: [
    { title: "You're in", body: "Your application goes straight to the board, and that's it. No review, no deadline, nothing to wait on.", note: 'welcome in!', icon: 'users' as const },
    { title: 'Chapter Notes arrives', body: 'If you ticked the box, our monthly newsletter comes to your UMN email: event invites, internship deadlines, and wins from members.', note: 'once a month, promise', icon: 'newspaper' as const },
    { title: 'Pull up to an event', body: 'Come to our next event, and bring a friend. Follow our Instagram so you never miss one.', note: "we'll save you a seat", icon: 'party' as const, cta: 'Follow @colorstackumn' },
  ] as JoinStep[],
};

/**
 * 02 / The dark band on /join-form: what /apply is taking right now. Today
 * that is the Spring 2027 intern application, so the open state reuses the
 * intern copy and roles from ./apply. /apply has no board form at the moment;
 * when board applications reopen, point this back at them (`boardRoles` below
 * keeps the seats). The page shows the open state while the nav's `applyCta`
 * is enabled (APPLY_OPEN && INTERN_OPEN in content/apply.ts).
 */
export const boardApplications = {
  eyebrow: '02 / Apply',
  title: 'Take a seat at the table.',
  body: 'Intern and board roles open when the chapter needs hands. Watch Chapter Notes and our Instagram for the next round.',
  cta: 'Join',
  status: 'Applications closed',
  /** Open state: the Spring 2027 intern application, in the Intern tab's own words. */
  bodyOpen: internHero.body,
  ctaOpen: 'Apply Now',
  ctaHref: APPLY_PATH,
  statusOpen: 'Applications open',
  noteTitle: 'Where you could sit.',
  stamp: 'opening soon!',
  stampSub: 'dates TBD, stay tuned',
  stampOpen: 'open now!',
  stampSubOpen: 'one opening each',
  /** The five Spring 2027 intern roles, from the same list the /apply card uses. */
  roles: internRoles.map((r) => ({ role: r.title, what: r.line })),
  /** The board seats, for when board applications reopen. Not rendered while /apply has no board form. */
  boardRoles: [
    { role: 'President & Vice Presidents', what: 'Set the direction' },
    { role: 'Treasurer & Secretary', what: 'Budgets, notes, logistics' },
    { role: 'Event Coordinator', what: 'Meetings, socials, workshops' },
    { role: 'Outreach & Public Relations', what: 'Campus, Twin Cities, Instagram' },
    { role: 'Academic & Professional Dev.', what: 'Recruiters, alumni, interview prep' },
  ],
  sign: 'your name could go here!',
};

export const joinFaq = {
  eyebrow: '03 / Good questions',
  title: 'Before you join.',
  scribble: 'ask us anything, really',
  items: [
    { q: 'Do I have to be a CS major?', a: "No. Any major, any year, any background. If you're curious about tech, there's a seat for you." },
    { q: 'Does membership cost anything?', a: 'Nothing. Membership and Chapter Notes are both free.' },
    { q: 'How often will you email me?', a: 'About once a month for Chapter Notes, plus the occasional event reminder. Nothing else.' },
  ],
};

/** The Get in Touch sticky note on the landing page (Pencil: Start a Conversation Note). */
export const getInTouchNote = {
  eyebrow: 'Get in touch',
  title: 'Start a conversation.',
  emailLabel: 'Email the board',
  body: 'Questions about joining, partnering, or speaking at a meeting? Get in touch.',
  sign: "we'd love to hear from",
  signEmphasis: 'you!',
};
