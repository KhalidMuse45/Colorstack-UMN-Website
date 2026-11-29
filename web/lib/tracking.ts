/**
 * Privacy-safe, first-party attribution for the application page.
 *
 * What it collects, and nothing else:
 *   - a share tag (?ref=khalid) or UTM values, allowlist-scrubbed
 *   - the referring site's hostname only (instagram.com), never a full URL
 *   - a random visit id held in localStorage, replaced 90 days after it was
 *     made (using the site does not extend it), not tied to a person
 *   - the pathname of the page (/apply), never the query string
 *
 * What it can never see or store: IP addresses, user agents, device details,
 * full URLs, or anything outside the fields above. The server endpoint
 * (`functions/api/track.ts`) re-validates every value and reads no headers.
 *
 * Opt-out: add ?notrack to a link (remembered for the browser), press the
 * "Turn off tracking" button on /apply (same flag, via `setTrackingOptOut`),
 * or send the browser's Do Not Track header. All stop every event and every
 * field.
 */

const ATTR_KEY = 'csum:attr';
const VISIT_KEY = 'csum:visit';
const NOTRACK_KEY = 'csum:notrack';
const MAX_AGE_DAYS = 90;
const MAX_AGE_MS = MAX_AGE_DAYS * 86400000;

/** Allowlist for share tags and UTM values: short, plain, no URLs, no spaces. */
const TAG = /^[a-z0-9._-]{1,60}$/;

export type Attribution = {
  ref: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  /** Hostname only. */
  referrer: string;
  firstSeenAt: string;
};

export type TrackEvent = 'view' | 'start' | 'submit' | 'success';

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Trim, lowercase, and drop anything that is not a plain short tag. */
export function scrubTag(value: string | null | undefined): string {
  if (!value) return '';
  const t = value.trim().toLowerCase().slice(0, 60);
  return TAG.test(t) ? t : '';
}

/**
 * The referring site's hostname, and nothing else. The path, query and hash
 * are never read into any variable, so they cannot leak into storage or a
 * request. Same-site navigation counts as direct.
 */
function referrerHostname(): string {
  if (typeof document === 'undefined' || !document.referrer) return '';
  try {
    const u = new URL(document.referrer);
    if (u.hostname === window.location.hostname) return '';
    return u.hostname;
  } catch {
    return '';
  }
}

export function trackingDisabled(): boolean {
  if (typeof window === 'undefined') return true;
  const st = storage();
  if (st?.getItem(NOTRACK_KEY)) return true;
  if (new URLSearchParams(window.location.search).get('notrack') !== null) {
    st?.setItem(NOTRACK_KEY, '1');
    return true;
  }
  if (navigator.doNotTrack === '1') return true;
  return false;
}

/**
 * A random per-browser id. Its timestamp is set once, when the id is made, and
 * never refreshed, so the id is replaced 90 days after creation however often
 * the browser comes back.
 */
export function getVisitId(): string {
  const st = storage();
  if (st) {
    const saved = st.getItem(VISIT_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as { id: string; at: number };
        if (parsed.id && Date.now() - parsed.at < MAX_AGE_MS) return parsed.id;
      } catch {
        /* re-issue below */
      }
    }
    const id = crypto.randomUUID();
    st.setItem(VISIT_KEY, JSON.stringify({ id, at: Date.now() }));
    return id;
  }
  return crypto.randomUUID();
}

/**
 * First-touch attribution. Once a tag or referrer is stored, later visits do
 * not overwrite it, so someone who clicks a shared link and applies a week
 * later still carries the original tag. Returns null when there is nothing
 * to attribute or tracking is off, and stores nothing in either case.
 */
export function getAttribution(): Attribution | null {
  if (trackingDisabled()) return null;
  const st = storage();
  if (st) {
    const saved = st.getItem(ATTR_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as Attribution;
        if (Date.now() - Date.parse(parsed.firstSeenAt) < MAX_AGE_MS) return parsed;
      } catch {
        /* fall through to a fresh capture */
      }
    }
  }
  const p = new URLSearchParams(window.location.search);
  const fresh: Attribution = {
    ref: scrubTag(p.get('ref')),
    utmSource: scrubTag(p.get('utm_source')),
    utmMedium: scrubTag(p.get('utm_medium')),
    utmCampaign: scrubTag(p.get('utm_campaign')),
    referrer: referrerHostname(),
    firstSeenAt: new Date().toISOString(),
  };
  if (fresh.ref || fresh.utmSource || fresh.utmMedium || fresh.utmCampaign || fresh.referrer) {
    st?.setItem(ATTR_KEY, JSON.stringify(fresh));
    return fresh;
  }
  return null;
}

/** Whether tracking is on, and if not, what turned it off. Reads only; sets nothing. */
export type TrackingState = 'on' | 'opted-out' | 'dnt';

/**
 * For the opt-out control. Same checks as `trackingDisabled()`, without its
 * side effect of saving the flag: the saved flag or ?notrack in the address
 * bar is an opt-out, otherwise Do Not Track, otherwise on.
 */
export function readTrackingState(): TrackingState {
  if (typeof window === 'undefined') return 'on';
  if (storage()?.getItem(NOTRACK_KEY)) return 'opted-out';
  if (new URLSearchParams(window.location.search).get('notrack') !== null) return 'opted-out';
  if (navigator.doNotTrack === '1') return 'dnt';
  return 'on';
}

/**
 * Saves or clears this browser's opt-out, the same flag a ?notrack link
 * sets. Clearing it does not turn tracking back on while ?notrack is still in
 * the address bar or Do Not Track is on. Changes nothing about what tracking
 * records when it is on.
 */
export function setTrackingOptOut(optOut: boolean): void {
  const st = storage();
  try {
    if (optOut) st?.setItem(NOTRACK_KEY, '1');
    else st?.removeItem(NOTRACK_KEY);
  } catch {
    /* storage full or blocked: ?notrack in the address bar still covers this page */
  }
}

const sent = new Set<TrackEvent>();

/**
 * One funnel event per page load per event type, fire-and-forget. Sends the
 * pathname only; the query string stays in the address bar, never in storage.
 */
export function track(event: TrackEvent): void {
  if (trackingDisabled() || sent.has(event)) return;
  sent.add(event);
  fetch('/api/track', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      event,
      path: window.location.pathname,
      visitId: getVisitId(),
      ref: getAttribution()?.ref ?? '',
    }),
    keepalive: true,
  }).catch(() => {
    /* analytics must never break the page */
  });
}
