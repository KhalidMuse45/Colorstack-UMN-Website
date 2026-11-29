'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Icon from '@/components/ui/Icon';
import { readTrackingState, setTrackingOptOut, type TrackingState } from '@/lib/tracking';
import styles from './TrackingOptOut.module.css';

type Copy = {
  turnOff: string;
  off: string;
  turnOn: string;
  dnt: string;
  note: string;
};

/** The parameter name of one `key=value` query part, or '' if it cannot be decoded. */
function paramName(part: string): string {
  try {
    return decodeURIComponent(part.split('=')[0].replace(/\+/g, ' '));
  } catch {
    return '';
  }
}

/**
 * Adds or removes a bare `notrack` in the address bar without reloading.
 * Every other query part and the hash stay exactly as typed.
 */
function setNotrackParam(on: boolean) {
  const { pathname, search, hash } = window.location;
  const parts = search.replace(/^\?/, '').split('&').filter((part) => part && paramName(part) !== 'notrack');
  if (on) parts.push('notrack');
  const query = parts.length ? `?${parts.join('&')}` : '';
  history.replaceState(history.state, '', `${pathname}${query}${hash}`);
}

/**
 * The opt-out control in the /apply privacy band. "Turn off tracking" saves
 * the same browser flag a ?notrack link saves (lib/tracking.ts) and puts
 * ?notrack in the address bar; "Turn it back on" clears both. When the
 * browser's Do Not Track setting is what turns tracking off, it says so and
 * offers no switch, since that setting always wins.
 *
 * The server can't read localStorage, so the first render is always the "on"
 * state (keeps hydration in sync) and the real state is applied in a layout
 * effect, before the browser paints.
 */
export default function TrackingOptOut({ copy }: { copy: Copy }) {
  const [state, setState] = useState<TrackingState>('on');
  /** Spoken after a click only, never on load. */
  const [announcement, setAnnouncement] = useState('');
  const focusAfterChange = useRef(false);
  const offButton = useRef<HTMLButtonElement>(null);
  const onButton = useRef<HTMLButtonElement>(null);
  const status = useRef<HTMLParagraphElement>(null);

  useLayoutEffect(() => {
    setState(readTrackingState());
  }, []);

  // The clicked button is replaced, so hand focus to whatever took its place.
  useEffect(() => {
    if (!focusAfterChange.current) return;
    focusAfterChange.current = false;
    (state === 'on' ? offButton.current : state === 'opted-out' ? onButton.current : status.current)?.focus();
  }, [state]);

  function apply(optOut: boolean) {
    setTrackingOptOut(optOut);
    setNotrackParam(optOut);
    const next = readTrackingState();
    focusAfterChange.current = true;
    setState(next);
    setAnnouncement(next === 'on' ? '' : next === 'dnt' ? copy.dnt : copy.off);
  }

  return (
    <div className={styles.wrap}>
      <div className={styles.control}>
        {state === 'on' ? (
          <button ref={offButton} type="button" className={styles.button} onClick={() => apply(true)}>
            {copy.turnOff}
          </button>
        ) : (
          <>
            <p ref={status} tabIndex={-1} className={styles.status}>
              <Icon name="check" size={15} className={styles.statusIcon} />
              {state === 'dnt' ? copy.dnt : copy.off}
            </p>
            {state === 'opted-out' && (
              <button ref={onButton} type="button" className={styles.linkButton} onClick={() => apply(false)}>
                {copy.turnOn}
              </button>
            )}
          </>
        )}
      </div>
      <p className="sr-only" role="status">{announcement}</p>
      <p className={styles.note}>{copy.note}</p>
    </div>
  );
}
