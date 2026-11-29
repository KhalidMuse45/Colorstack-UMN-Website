/** Site navigation. Single source of truth for Nav, SideNav, the mobile menu and the footer. */
import { channels, contact } from '@/content/landing';
import { JOIN_PATH } from '@/content/join';
import { APPLY_OPEN, INTERN_OPEN, APPLY_PATH } from '@/content/apply';

export type NavItem = { label: string; href: string; note?: string };

export const primaryNav: NavItem[] = [
  { label: 'About', href: '/#about' },
  { label: 'What we do', href: '/#what-we-do' },
  { label: 'Meet the board', href: '/#meet-the-board' },
  { label: 'Our people', href: '/#in-the-room' },
  { label: 'Get in touch', href: '/#get-in-touch' },
];

/**
 * Top-right CTA. Opens the chapter's own membership application
 * (`join-form.html`), so every signup lands in the same KV store and Airtable
 * base as the Join tab on /apply.
 */
export const joinCta = { label: 'Join', href: JOIN_PATH };

/**
 * Applications pill, shown in the nav, the mobile sheet and the home hero
 * only while /apply has something to apply for. Today that is the Spring 2027
 * intern application (membership is `joinCta`'s job), so it follows
 * `APPLY_OPEN && INTERN_OPEN` in content/apply.ts. /apply opens on the Intern
 * tab by default, so the link needs no hash.
 */
export const applyCta = { label: 'Apply Now', href: APPLY_PATH, enabled: APPLY_OPEN && INTERN_OPEN };

export const footerNav: NavItem[] = [
  { label: 'Get involved', href: JOIN_PATH },
  { label: 'Partner with us', href: `mailto:${contact.email}` },
];

/**
 * Socials, for the mobile menu sheet and the footer. Derived from the
 * `channels` list in the content file rather than retyped, so there is one
 * place a handle can be wrong.
 */
export const socialNav: NavItem[] = channels
  .filter((c) => c.label === 'Instagram' || c.label === 'LinkedIn')
  .map((c) => ({ label: c.label, href: c.href, note: c.value }));

/** The chapter inbox. Same constant the contact copy and the footer use. */
export const contactEmail = contact.email;

/** Editorial pages (newsletter, blog, about) use the Poolside-style side panel. */
export const editorialNav: NavItem[] = [
  { label: 'Chapter Notes', href: '/newsletter' },
  { label: 'Issues', href: '/newsletter/issues' },
  { label: 'About', href: '/about' },
  { label: 'Back to site', href: '/' },
];
