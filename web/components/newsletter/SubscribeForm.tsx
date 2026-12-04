'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Image from 'next/image';
import Icon from '@/components/ui/Icon';
import { NEWSLETTER_SUBSCRIBE_ENDPOINT, subscribeEmailField as field, subscribeForm as copy } from '@/content/newsletter';
import { contactEmail } from '@/lib/nav';
import { ASSETS_BASE } from '@/lib/image';
import n from '@/components/notes/notes.module.css';
import af from '@/components/apply/ApplyForm.module.css';
import s from './SubscribeForm.module.css';

/** The email input's id. The confirm banner focuses it for a fresh link. */
export const SUBSCRIBE_EMAIL_ID = 'newsletter-email';

type Status = 'idle' | 'sending' | 'done' | 'error';

/**
 * The Chapter Notes subscribe note: a UMN email, a hidden honeypot, and a
 * submit button, in the signup forms' shared field language
 * (ApplyForm.module.css). Posts `{ email, company }` to the subscribe
 * Function.
 *
 * Any `{ ok: true }` shows the same neutral "check your inbox" message,
 * whether or not the address was already on the list. Anything else (a
 * network error, a non-OK status, or `next dev`, which has no /api) shows
 * the error with the chapter inbox as the fallback. No dev-mode fake: under
 * `next dev` the error state is what you see.
 */
export default function SubscribeForm() {
  const [status, setStatus] = useState<Status>('idle');
  const sending = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const doneTitle = useRef<HTMLParagraphElement>(null);
  const errorBox = useRef<HTMLParagraphElement>(null);
  /** Set by "Use a different email", so the fresh form takes focus. */
  const refocus = useRef(false);

  useEffect(() => {
    if (status === 'done') doneTitle.current?.focus();
    if (status === 'error') errorBox.current?.focus();
    if (status === 'idle' && refocus.current) {
      refocus.current = false;
      input.current?.focus();
    }
  }, [status]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current) return;
    const data = new FormData(event.currentTarget);
    const email = String(data.get('email') ?? '').trim();
    const company = String(data.get('company') ?? '');
    sending.current = true;
    setStatus('sending');
    try {
      const res = await fetch(NEWSLETTER_SUBSCRIBE_ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, company }),
      });
      if (!res.ok) throw new Error(String(res.status));
      const body: unknown = await res.json();
      if (!body || typeof body !== 'object' || (body as { ok?: unknown }).ok !== true) throw new Error('not ok');
      setStatus('done');
    } catch {
      setStatus('error');
    } finally {
      sending.current = false;
    }
  }

  function startOver() {
    refocus.current = true;
    setStatus('idle');
  }

  const isSending = status === 'sending';
  const errorId = `${SUBSCRIBE_EMAIL_ID}-error`;

  return (
    <div className={s.root}>
      <header className={s.head}>
        <div className={af.brandRow}>
          <p className={af.brand}>
            <Image className={af.brandMark} src={`${ASSETS_BASE}/images/colorstack-umn-mark-192.webp`} alt="" width={28} height={28} />
            <span className={af.brandName}>ColorStack</span>
            <span className={af.brandUmn}>UMN</span>
          </p>
          <span className={af.term}>{copy.term}</span>
        </div>
        <h2 className={s.title} id="subscribe-title">{copy.title}</h2>
        <p className={s.description}>{copy.description}</p>
      </header>

      {status !== 'done' && (
        <form className={s.form} onSubmit={onSubmit} aria-labelledby="subscribe-title">
          <div className={af.field}>
            <label className={af.fieldLabel} htmlFor={SUBSCRIBE_EMAIL_ID}>{field.label}</label>
            <div className={s.row}>
              <input
                ref={input}
                className={`${af.input} ${s.input}`}
                id={SUBSCRIBE_EMAIL_ID}
                name={field.name}
                type="email"
                inputMode="email"
                autoComplete={field.autocomplete}
                placeholder={field.placeholder}
                required
                maxLength={field.max}
                pattern={field.pattern}
                title={field.pattern ? field.mismatch : undefined}
                readOnly={isSending}
                aria-describedby={status === 'error' ? errorId : undefined}
              />
              {/* Honeypot, hidden from people and assistive tech. */}
              <input className={af.trap} name="company" tabIndex={-1} autoComplete="off" aria-hidden="true" />
              <button className={`${af.submit} ${s.submit}`} type="submit" disabled={isSending}>
                {isSending ? copy.submitting : copy.submit}
                <Icon name={isSending ? 'loader' : 'arrow-right'} size={17} className={isSending ? af.spinner : af.submitArrow} />
              </button>
            </div>
          </div>

          {status === 'error' && (
            <p className={s.error} id={errorId} role="alert" ref={errorBox} tabIndex={-1}>
              {copy.error} <a href={`mailto:${contactEmail}`}>{contactEmail}</a>.
            </p>
          )}

        </form>
      )}

      {/* The live region stays mounted, so the confirmation is announced when it fills. */}
      <div role="status" aria-live="polite" className={s.live}>
        {status === 'done' && (
          <div className={s.done}>
            <span className={s.badge}><Icon name="mail-check" size={22} /></span>
            <div className={s.doneText}>
              <p ref={doneTitle} tabIndex={-1} className={s.doneTitle}>{copy.success.title}</p>
              <p className={s.doneBody}>{copy.success.body}</p>
            </div>
            <button type="button" className={s.again} onClick={startOver}>{copy.again}</button>
          </div>
        )}
      </div>

      <p className={`${n.scrawl} ${s.sign}`}>{copy.sign}</p>
    </div>
  );
}
