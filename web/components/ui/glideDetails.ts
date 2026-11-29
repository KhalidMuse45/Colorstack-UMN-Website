import type { MouseEvent } from 'react';

/**
 * A height glide for <details> accordions: the /apply intern roles and the
 * shared FAQ. Lifted unchanged from ApplyCard, where it was tuned frame by
 * frame.
 *
 * Markup contract: the details element's last child is the animated box
 * (`overflow: hidden`, no padding of its own) and its padding lives on an
 * inner wrapper, so the collapsed and expanded geometry match at both ends
 * of the glide. Keep the summary's padding the same open and shut.
 *
 * While a row is still open but gliding shut it carries `data-closing`, so
 * CSS can flip its toggle right away: style the open look with
 * `[open]:not([data-closing])`.
 */

/** Height glide on each row while it runs, so a second click reverses it mid-way. */
const glides = new WeakMap<HTMLDetailsElement, Animation>();
const GLIDE_MS = 340;
/** Gentler than the site's --ease (which front-loads ~70% of the move into the first 80ms), so the row reads as a glide, not a snap. */
const GLIDE_EASE = 'cubic-bezier(.33, 1, .68, 1)';

/**
 * Opens or closes one row with a height glide instead of the native
 * one-frame snap. Reduced motion keeps the instant toggle.
 */
export function glideDetails(details: HTMLDetailsElement, open: boolean) {
  const body = details.lastElementChild as HTMLElement | null;
  const running = glides.get(details);
  if (open) delete details.dataset.closing;
  else details.dataset.closing = '';
  if (!body || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    running?.cancel();
    glides.delete(details);
    details.open = open;
    delete details.dataset.closing;
    return;
  }
  // Start from the on-screen height, so reversing mid-glide doesn't jump.
  const from = running ? body.getBoundingClientRect().height : open ? 0 : body.offsetHeight;
  running?.cancel();
  details.open = true;
  const to = open ? body.offsetHeight : 0;
  const glide = body.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: GLIDE_MS, easing: GLIDE_EASE, fill: 'forwards' });
  glides.set(details, glide);
  glide.onfinish = () => {
    glides.delete(details);
    if (!open) {
      details.open = false;
      delete details.dataset.closing;
    }
    glide.cancel();
  };
}

/**
 * Summary click handler (Enter and Space land here too). Keeps one row open
 * at a time. The rows must not share a `name`: the browser's exclusive
 * accordion would shut the open row in a single frame, so the open row
 * glides shut here while the new one opens.
 */
export function toggleExclusive(event: MouseEvent<HTMLElement>) {
  event.preventDefault();
  const details = event.currentTarget.parentElement as HTMLDetailsElement;
  const opening = !details.open || details.dataset.closing !== undefined;
  if (opening) {
    details.parentElement?.querySelectorAll<HTMLDetailsElement>('details[open]').forEach((other) => {
      if (other !== details && other.dataset.closing === undefined) glideDetails(other, false);
    });
  }
  glideDetails(details, opening);
}
