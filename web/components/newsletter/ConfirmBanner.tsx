'use client';

import { useEffect, useState } from 'react';
import Icon from '@/components/ui/Icon';
import Arrow from '@/components/ui/Arrow';
import { confirmBanner as copy, newsletterIssues } from '@/content/newsletter';
import { SUBSCRIBE_EMAIL_ID } from './SubscribeForm';
import s from './ConfirmBanner.module.css';

type Result = 'ok' | 'failed' | null;

/**
 * The result of a confirm link. The confirm Function redirects to
 * `/newsletter?confirmed=1` (subscribed) or `?confirmed=0` (expired or
 * invalid). A static export can't read the query at build time, so the
 * banner reads it after mount; the live region is in the HTML from the
 * start, so the message is announced when it appears.
 */
export default function ConfirmBanner() {
  const [result, setResult] = useState<Result>(null);
  const latest = newsletterIssues[0];

  useEffect(() => {
    const confirmed = new URLSearchParams(window.location.search).get('confirmed');
    if (confirmed === '1') setResult('ok');
    else if (confirmed === '0') setResult('failed');
  }, []);

  function focusEmail() {
    const field = document.getElementById(SUBSCRIBE_EMAIL_ID);
    if (!field) return;
    field.scrollIntoView({ block: 'center' });
    field.focus({ preventScroll: true });
  }

  return (
    <div role="status" aria-live="polite" className={s.region}>
      {result === 'ok' && (
        <div className={`${s.banner} ${s.ok}`}>
          <span className={s.badge}><Icon name="check" size={18} style={{ strokeWidth: 2.6 }} /></span>
          <p className={s.text}>
            <strong className={s.title}>{copy.ok.title}</strong>
            <span className={s.body}>{copy.ok.body}</span>
          </p>
          {latest && <a className={s.action} href={latest.href}>{copy.ok.link} <Arrow direction="right" /></a>}
        </div>
      )}
      {result === 'failed' && (
        <div className={`${s.banner} ${s.failed}`}>
          <span className={s.badge}><Icon name="clock" size={18} /></span>
          <p className={s.text}>
            <strong className={s.title}>{copy.failed.title}</strong>
            <span className={s.body}>{copy.failed.body}</span>
          </p>
          <button type="button" className={s.action} onClick={focusEmail}>{copy.failed.action} <Arrow direction="down" /></button>
        </div>
      )}
    </div>
  );
}
