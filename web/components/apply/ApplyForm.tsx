'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import Arrow from '@/components/ui/Arrow';
import Icon from '@/components/ui/Icon';
import CopyButton from '@/components/ui/CopyButton';
import { APPLY_ENDPOINT, APPLY_PATH, type ApplyField } from '@/content/apply';
import { getAttribution, getVisitId, scrubTag, track, trackingDisabled } from '@/lib/tracking';
import { fireConfetti } from '@/components/join/confetti';
import n from '@/components/notes/notes.module.css';
import styles from './ApplyForm.module.css';

type Status = 'idle' | 'sending' | 'error' | 'done';

type Props = {
  /** Form id: which field set and Airtable table to use. */
  form: 'apply' | 'board';
  fields: ApplyField[];
  copy: {
    eyebrow: string;
    title: string;
    submit: string;
    submitting: string;
    sign: string;
    error: string;
  };
  success: {
    noteEyebrow: string;
    title: string;
    noteBody: string;
    rows: { label: string; value: string; icon: 'mail-check' | 'instagram' }[];
    back: string;
    shareLabel: string;
    shareHint: string;
  };
  instagram: string;
  contactEmail: string;
};

/**
 * A config-driven application form on a sticky note. Posts to /api/apply,
 * which validates and writes the record to Airtable. On success the note
 * swaps to a confirmation with a share link carrying a ?ref tag, so shares
 * of the application stay attributable.
 *
 * Accessibility: every control has a visible label, required fields are
 * marked, errors land in a focusable alert, the success heading takes focus,
 * and confetti honours prefers-reduced-motion.
 */
export default function ApplyForm({ form, fields, copy, success, instagram, contactEmail }: Props) {
  const [status, setStatus] = useState<Status>('idle');
  const [shareHref, setShareHref] = useState('');
  const successTitle = useRef<HTMLHeadingElement>(null);
  const successNote = useRef<HTMLDivElement>(null);
  const errorBox = useRef<HTMLParagraphElement>(null);
  const started = useRef(false);
  const submitted = status === 'done';

  // One view event per page load, deduped inside lib/tracking.
  useEffect(() => {
    track('view');
  }, []);

  useEffect(() => {
    if (!submitted) return;
    successTitle.current?.focus({ preventScroll: true });
    successNote.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const id = window.setTimeout(() => fireConfetti(successNote.current?.getBoundingClientRect()), 180);
    return () => window.clearTimeout(id);
  }, [submitted]);

  function onFirstInteraction() {
    if (started.current) return;
    started.current = true;
    track('start');
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === 'sending') return;
    const data = new FormData(event.currentTarget);
    const values: Record<string, string> = {};
    for (const field of fields) {
      const raw = data.getAll(field.name);
      values[field.name] = raw.filter((v): v is string => typeof v === 'string').join(', ');
    }
    setStatus('sending');
    track('submit');
    const payload = {
      form,
      fields: values,
      tracking: trackingDisabled() ? undefined : { ...(getAttribution() ?? {}), visitId: getVisitId() },
      company: data.get('company'),
    };
    try {
      if (process.env.NODE_ENV === 'development') {
        // No Pages Functions runtime under `next dev`.
        await new Promise((r) => setTimeout(r, 500));
      } else {
        const res = await fetch(APPLY_ENDPOINT, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
        if (!res.ok) throw new Error(String(res.status));
      }
      setShareHref(shareLinkFor(data.get('name')));
      setStatus('done');
      track('success');
    } catch {
      setStatus('error');
      window.setTimeout(() => errorBox.current?.focus(), 0);
    }
  }

  /** A share link whose ?ref tag is the applicant's scrubbed first name. */
  function shareLinkFor(name: FormDataEntryValue | null): string {
    const base = `${window.location.origin}${APPLY_PATH}`;
    if (trackingDisabled()) return base;
    const first = typeof name === 'string' ? name.trim().split(/\s+/)[0] : '';
    const tag = scrubTag(first) || 'friend';
    return `${base}?ref=${encodeURIComponent(tag)}`;
  }

  return (
    <div className={`${n.stack} ${styles.stack} ${submitted ? styles.stackDone : ''}`}>
      <span className={`${n.sheet} ${form === 'board' ? n.maroon : n.rose} ${styles.sheet}`} aria-hidden="true" />
      {submitted ? (
        <div ref={successNote} className={`${n.note} ${styles.note} ${styles.doneNote}`} role="status">
          <span className={n.tape} aria-hidden="true" />
          <span className={styles.badge}><Icon name="check" size={32} style={{ strokeWidth: 2.4 }} /></span>
          <p className={n.label}>{success.noteEyebrow}</p>
          <h3 ref={successTitle} tabIndex={-1} className={styles.doneTitle}>{success.title}</h3>
          <p className={styles.doneBody}>{success.noteBody}</p>
          <div className={`${n.rows} ${styles.doneRows}`}>
            {success.rows.map((row) => (
              <a key={row.label} className={n.row} href={instagram} target="_blank" rel="noopener noreferrer">
                <span className={n.tile}><Icon name={row.icon} size={15} /></span>
                <span className={n.rowText}><span className={n.microLabel}>{row.label}</span><span className={n.rowValue}>{row.value}</span></span>
                <Arrow className={n.rowArrow} />
              </a>
            ))}
          </div>
          <div className={styles.share}>
            <span className={styles.shareLabel}>{success.shareLabel}</span>
            <span className={styles.shareBox}>
              <a className={styles.shareLink} href={shareHref}>{shareHref}</a>
              <CopyButton text={shareHref} className={styles.shareCopy} />
            </span>
            <span className={styles.shareHint}>{success.shareHint}</span>
          </div>
          <Link href="/" className={styles.submit}>{success.back}</Link>
          <p className={`${n.scrawl} ${styles.sign}`}>{copy.sign}</p>
        </div>
      ) : (
        <form className={`${n.note} ${styles.note}`} onSubmit={onSubmit} onFocusCapture={onFirstInteraction} aria-labelledby={`${form}-form-title`}>
          <span className={n.tape} aria-hidden="true" />
          <div className={styles.formHead}>
            <p className={n.label}>{copy.eyebrow}</p>
            <h3 id={`${form}-form-title`} className={styles.formTitle}>{copy.title}</h3>
          </div>

          {status === 'error' && (
            <p className={styles.error} role="alert" ref={errorBox} tabIndex={-1}>
              {copy.error} <a href={`mailto:${contactEmail}`}>{contactEmail}</a>
            </p>
          )}

          {fields.map((field) => (
            <Field key={field.name} field={field} />
          ))}

          {/* Honeypot, hidden from people and assistive tech. */}
          <input className={styles.trap} name="company" tabIndex={-1} autoComplete="off" aria-hidden="true" />

          <div className={styles.foot}>
            <button className={styles.submit} type="submit" disabled={status === 'sending'}>
              {status === 'sending' ? copy.submitting : copy.submit}
            </button>
            <p className={`${n.scrawl} ${styles.sign}`}>{copy.sign}</p>
          </div>
        </form>
      )}
    </div>
  );
}

function Field({ field }: { field: ApplyField }) {
  const id = `${field.name}-field`;
  const label = (
    <span className={styles.fieldLabel}>
      {field.label}
      {field.required && <span className={styles.required} aria-hidden="true"> *</span>}
      {field.required && <span className="sr-only">required</span>}
    </span>
  );

  if (field.type === 'chips-single' || field.type === 'chips-multi') {
    return (
      <fieldset className={styles.group}>
        <legend className={styles.fieldLabel}>
          {field.label}
          {field.required && <span className={styles.required} aria-hidden="true"> *</span>}
          {field.required && <span className="sr-only">required</span>}
        </legend>
        <div className={styles.chips}>
          {field.options?.map((option) => (
            <label key={option} className={styles.chip}>
              <input
                type={field.type === 'chips-single' ? 'radio' : 'checkbox'}
                name={field.name}
                value={option}
                required={field.type === 'chips-single' && field.required ? true : undefined}
              />
              <span>{option}</span>
            </label>
          ))}
        </div>
        {field.hint && <p className={styles.hint}>{field.hint}</p>}
      </fieldset>
    );
  }

  if (field.type === 'select') {
    return (
      <label className={styles.field}>
        {label}
        <select className={styles.select} name={field.name} id={id} required={field.required} defaultValue="">
          <option value="" disabled>Choose one</option>
          {field.options?.map((option) => <option key={option} value={option}>{option}</option>)}
        </select>
        {field.hint && <p className={styles.hint}>{field.hint}</p>}
      </label>
    );
  }

  if (field.type === 'textarea') {
    return (
      <label className={styles.field}>
        {label}
        <textarea className={styles.textarea} name={field.name} id={id} placeholder={field.placeholder} required={field.required} maxLength={field.max} rows={4} />
        {field.hint && <p className={styles.hint}>{field.hint}</p>}
      </label>
    );
  }

  return (
    <label className={styles.field}>
      {label}
      <input
        className={styles.input}
        name={field.name}
        id={id}
        type={field.type}
        inputMode={field.type === 'email' ? 'email' : undefined}
        autoComplete={field.autocomplete}
        placeholder={field.placeholder}
        required={field.required}
        maxLength={field.max}
      />
      {field.hint && <p className={styles.hint}>{field.hint}</p>}
    </label>
  );
}
