import { useRef, useState } from 'react';
import { APPLY_ENDPOINT, type JoinedFrom } from '@/content/apply';
import { JOIN_ENDPOINT } from '@/content/join';
import { getAttribution, getVisitId, track, trackingDisabled } from '@/lib/tracking';

/**
 * The submit machine shared by every signup form: the membership application
 * (ApplyForm, on /join-form and the Join tab of the /apply card) and the
 * Intern tab. Owns the status, the payload shape, the tracking calls, the
 * dev-mode fake, and the fetch. One copy, so no form forks the submit logic.
 *
 * Where each form posts:
 *   - 'join'   -> /api/join  (functions/api/join.ts), the membership application
 *   - 'intern' -> /api/apply (functions/api/apply.ts)
 *   - 'board'  -> /api/apply
 *
 * Body: { form, fields, joinedFrom?, tracking?, company }. `joinedFrom` names
 * the page the membership form was on (one of `joinedFromOptions`); the
 * other forms leave it out.
 */
export type SubmitStatus = 'idle' | 'sending' | 'error' | 'done';

export type ApplyFormId = 'join' | 'board' | 'intern';

const ENDPOINTS: Record<ApplyFormId, string> = {
  join: JOIN_ENDPOINT,
  board: APPLY_ENDPOINT,
  intern: APPLY_ENDPOINT,
};

export type SubmitPayload = {
  fields: Record<string, string>;
  /** Membership form only: which page it was submitted from. */
  joinedFrom?: JoinedFrom;
  company?: FormDataEntryValue | null;
};

export function useApplySubmit(form: ApplyFormId) {
  const [status, setStatus] = useState<SubmitStatus>('idle');
  const sending = useRef(false);

  /** Returns true when the server accepted the row, false on any failure. */
  async function submit(payload: SubmitPayload): Promise<boolean> {
    if (sending.current) return false;
    sending.current = true;
    setStatus('sending');
    track('submit');
    const body = {
      form,
      fields: payload.fields,
      joinedFrom: payload.joinedFrom,
      tracking: trackingDisabled() ? undefined : { ...(getAttribution() ?? {}), visitId: getVisitId() },
      company: payload.company,
    };
    // No Pages Functions runtime under `next dev`, so development fakes a
    // 500 ms success. Set `window.__applyDevFetch = true` in the page to go
    // through fetch instead, and stub window.fetch to test a slow or failing
    // server. Production builds always fetch.
    const devFake = process.env.NODE_ENV === 'development' && !(globalThis as { __applyDevFetch?: boolean }).__applyDevFetch;
    try {
      if (devFake) {
        await new Promise((r) => setTimeout(r, 500));
      } else {
        const res = await fetch(ENDPOINTS[form], {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        });
        if (!res.ok) throw new Error(String(res.status));
      }
      setStatus('done');
      track('success');
      return true;
    } catch {
      setStatus('error');
      return false;
    } finally {
      sending.current = false;
    }
  }

  return { status, submit };
}
