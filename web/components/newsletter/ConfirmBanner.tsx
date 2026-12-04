'use client';

import { useEffect, useRef, useState } from 'react';
import Icon from '@/components/ui/Icon';
import Arrow from '@/components/ui/Arrow';
import { NEWSLETTER_CONFIRM_ENDPOINT, confirmBanner as copy, newsletterIssues } from '@/content/newsletter';
import { SUBSCRIBE_EMAIL_ID } from './SubscribeForm';
import s from './ConfirmBanner.module.css';

/**
 * none: no confirmation link in the URL, so nothing shows.
 * ask / sending: the link was opened; waiting for the button.
 * ok / failed / error: what the confirm Function answered.
 */
type Phase = 'none' | 'ask' | 'sending' | 'ok' | 'failed' | 'error';

/** The token in `/newsletter#confirm=<token>`, or '' when there is none. */
function readToken(hash: string): string {
  const match = /(?:^#|&)confirm=([^&]+)/.exec(hash);
  if (!match) return '';
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return '';
  }
}

/**
 * The confirmation step at the top of /newsletter. The email links to
 * `/newsletter#confirm=<token>`. Opening the link subscribes nobody: the
 * banner asks, and only the "Yes, subscribe me" button posts the token to
 * functions/api/newsletter/confirm.ts. That keeps mail security scanners,
 * which open links but don't press buttons, from subscribing anyone.
 *
 * The token sits in the fragment, so it never reaches a server log; it is
 * read once after mount, kept in a ref, and dropped from the address bar.
 * The live region is in the HTML from the start, so each message is
 * announced when it appears. After an answer, focus moves to its title,
 * as SubscribeForm does, since the button that had focus is gone.
 */
export default function ConfirmBanner() {
  const [phase, setPhase] = useState<Phase>('none');
  const token = useRef('');
  const title = useRef<HTMLElement>(null);
  const answered = useRef(false);
  const latest = newsletterIssues[0];

  // On load, and when the link is opened in a tab already on /newsletter
  // (only the fragment changes, so the page doesn't reload).
  useEffect(() => {
    function pickUp() {
      const found = readToken(window.location.hash);
      if (!found) return;
      token.current = found;
      answered.current = false;
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
      setPhase('ask');
    }
    pickUp();
    window.addEventListener('hashchange', pickUp);
    return () => window.removeEventListener('hashchange', pickUp);
  }, []);

  useEffect(() => {
    if (answered.current && (phase === 'ok' || phase === 'failed' || phase === 'error')) title.current?.focus();
  }, [phase]);

  async function confirm() {
    if (phase === 'sending' || !token.current) return;
    setPhase('sending');
    let next: Phase = 'error';
    try {
      const res = await fetch(NEWSLETTER_CONFIRM_ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ t: token.current }),
      });
      const data: unknown = await res.json().catch(() => null);
      if (res.ok && (data as { ok?: unknown } | null)?.ok === true) next = 'ok';
      else if (res.status === 400) next = 'failed';
    } catch {
      next = 'error';
    }
    if (next !== 'error') token.current = '';
    answered.current = true;
    setPhase(next);
  }

  function focusEmail() {
    const field = document.getElementById(SUBSCRIBE_EMAIL_ID);
    if (!field) return;
    field.scrollIntoView({ block: 'center' });
    field.focus({ preventScroll: true });
  }

  const sending = phase === 'sending';

  return (
    <div role="status" aria-live="polite" className={s.region}>
      {(phase === 'ask' || sending) && (
        <div className={`${s.banner} ${s.note}`}>
          <span className={s.badge}><Icon name="mail-check" size={18} /></span>
          <p className={s.text}>
            <strong className={s.title}>{copy.ask.title}</strong>
            <span className={s.body}>{copy.ask.body}</span>
          </p>
          <button type="button" className={s.action} onClick={confirm} aria-disabled={sending || undefined}>
            {sending ? copy.ask.sending : copy.ask.action}
            {sending ? <Icon name="loader" size={16} className={s.spinner} /> : <Arrow direction="right" />}
          </button>
        </div>
      )}
      {phase === 'ok' && (
        <div className={`${s.banner} ${s.ok}`}>
          <span className={s.badge}><Icon name="check" size={18} style={{ strokeWidth: 2.6 }} /></span>
          <p className={s.text}>
            <strong className={s.title} ref={title} tabIndex={-1}>{copy.ok.title}</strong>
            <span className={s.body}>{copy.ok.body}</span>
          </p>
          {latest && <a className={s.action} href={latest.href}>{copy.ok.link} <Arrow direction="right" /></a>}
        </div>
      )}
      {phase === 'failed' && (
        <div className={`${s.banner} ${s.note}`}>
          <span className={s.badge}><Icon name="clock" size={18} /></span>
          <p className={s.text}>
            <strong className={s.title} ref={title} tabIndex={-1}>{copy.failed.title}</strong>
            <span className={s.body}>{copy.failed.body}</span>
          </p>
          <button type="button" className={s.action} onClick={focusEmail}>{copy.failed.action} <Arrow direction="down" /></button>
        </div>
      )}
      {phase === 'error' && (
        <div className={`${s.banner} ${s.note}`}>
          <span className={s.badge}><Icon name="clock" size={18} /></span>
          <p className={s.text}>
            <strong className={s.title} ref={title} tabIndex={-1}>{copy.error.title}</strong>
            <span className={s.body}>{copy.error.body}</span>
          </p>
          <button type="button" className={s.action} onClick={confirm}>{copy.error.action} <Arrow direction="right" /></button>
        </div>
      )}
    </div>
  );
}
