'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import Arrow from '@/components/ui/Arrow';
import Icon from '@/components/ui/Icon';
import CopyButton from '@/components/ui/CopyButton';
import NoteHeader from './NoteHeader';
import { APPLY_PATH, applySuccess, joinCardHeader, type ApplyField, type JoinedFrom } from '@/content/apply';
import { fireConfetti } from '@/components/join/confetti';
import { scrubTag, track } from '@/lib/tracking';
import { useApplySubmit } from './useApplySubmit';
import n from '@/components/notes/notes.module.css';
import af from './ApplyForm.module.css';

type Props = {
  fields: ApplyField[];
  copy: {
    submit: string;
    submitting: string;
    sign: string;
    error: string;
  };
  instagram: string;
  contactEmail: string;
  /** The page the form sits on. Sent as `joinedFrom`, it fills the Joined From column. */
  joinedFrom: JoinedFrom;
  /** Fired once the server accepts the application, so the host page can swap its own copy. */
  onSuccess?: () => void;
};

/** Fields that sit side by side in PNG 03 (they stack under 560 px via `.duo`). */
const PAIRS: Record<string, string> = { name: 'email', major: 'pronouns' };

/** Groups the field list into rows: a pair from PAIRS, or a single field. */
function toRows(fields: ApplyField[]): ApplyField[][] {
  const byName = new Map(fields.map((f) => [f.name, f]));
  const paired = new Set(Object.entries(PAIRS).filter(([a, b]) => byName.has(a) && byName.has(b)).map(([, b]) => b));
  const rows: ApplyField[][] = [];
  for (const field of fields) {
    if (paired.has(field.name)) continue;
    const partner = paired.has(PAIRS[field.name]) ? byName.get(PAIRS[field.name]) : undefined;
    rows.push(partner ? [field, partner] : [field]);
  }
  return rows;
}

/**
 * The membership application, the one join form on the site. Content-driven
 * (`applyFields`) and rendered in the /apply card's shared field language, in
 * two places: inside JoinHero's note on /join-form, and in the Join the
 * community tab of the /apply card. Posts to /api/join through the shared
 * useApplySubmit hook, with `joinedFrom` naming the page.
 *
 * On success the panel swaps to the confirmation (focus on its title, one
 * confetti burst) with a share link carrying a ?ref tag, then calls
 * `onSuccess` so the host can swap anything outside the form.
 */
export default function ApplyForm({ fields, copy, instagram, contactEmail, joinedFrom, onSuccess }: Props) {
  const { status, submit } = useApplySubmit('join');
  const success = applySuccess;
  const [shareHref, setShareHref] = useState('');
  const successTitle = useRef<HTMLHeadingElement>(null);
  const successPanel = useRef<HTMLDivElement>(null);
  const errorBox = useRef<HTMLParagraphElement>(null);
  const started = useRef(false);
  const submitted = status === 'done';
  const sending = status === 'sending';

  useEffect(() => {
    if (!submitted) return;
    successTitle.current?.focus({ preventScroll: true });
    successPanel.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const id = window.setTimeout(() => fireConfetti(successPanel.current?.getBoundingClientRect()), 180);
    return () => window.clearTimeout(id);
  }, [submitted]);

  useEffect(() => {
    if (status !== 'error') return;
    window.setTimeout(() => errorBox.current?.focus(), 0);
  }, [status]);

  function onFirstInteraction() {
    if (started.current) return;
    started.current = true;
    track('start');
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    const data = new FormData(event.currentTarget);
    const values: Record<string, string> = {};
    for (const field of fields) {
      if (field.type === 'checkbox') {
        // 'on' when ticked, '' when not (an unticked box sends nothing).
        values[field.name] = data.get(field.name) === 'on' ? 'on' : '';
        continue;
      }
      const raw = data.getAll(field.name);
      values[field.name] = raw.filter((v): v is string => typeof v === 'string').join(', ');
    }
    const ok = await submit({ fields: values, joinedFrom, company: data.get('company') });
    if (!ok) return;
    setShareHref(shareLinkFor(data.get('name')));
    onSuccess?.();
  }

  /** A share link whose ?ref tag is the applicant's scrubbed first name. */
  function shareLinkFor(name: FormDataEntryValue | null): string {
    const base = `${window.location.origin}${APPLY_PATH}`;
    const first = typeof name === 'string' ? name.trim().split(/\s+/)[0] : '';
    const tag = scrubTag(first) || 'friend';
    return `${base}?ref=${encodeURIComponent(tag)}`;
  }

  return (
    <>
      {submitted ? (
        <div ref={successPanel} className={af.confPanel} role="status">
          <span className={af.badge}><Icon name="check" size={32} style={{ strokeWidth: 2.4 }} /></span>
          <p className={n.label}>{success.noteEyebrow}</p>
          <h3 ref={successTitle} tabIndex={-1} className={af.doneTitle}>{success.title}</h3>
          <p className={af.doneBody}>{success.noteBody}</p>
          <div className={n.rows}>
            {success.rows.map((row) => (
              <a key={row.label} className={n.row} href={instagram} target="_blank" rel="noopener noreferrer">
                <span className={n.tile}><Icon name={row.icon} size={15} /></span>
                <span className={n.rowText}><span className={n.microLabel}>{row.label}</span><span className={n.rowValue}>{row.value}</span></span>
                <Arrow className={n.rowArrow} />
              </a>
            ))}
          </div>
          <div className={af.share}>
            <span className={af.shareLabel}>{success.shareLabel}</span>
            <span className={af.shareBox}>
              <a className={af.shareLink} href={shareHref}>{shareHref}</a>
              <CopyButton text={shareHref} className={af.shareCopy} />
            </span>
            <span className={af.shareHint}>{success.shareHint}</span>
          </div>
          <Link href="/" className={`${af.submit} ${af.full}`}>{success.back}</Link>
          <p className={`${n.scrawl} ${af.sign}`}>{copy.sign}</p>
        </div>
      ) : (
        <form className={af.form} onSubmit={onSubmit} onFocusCapture={onFirstInteraction} aria-labelledby="join-form-title">
          <NoteHeader term={joinCardHeader.term} title={joinCardHeader.title} description={joinCardHeader.description} titleId="join-form-title" />

          {status === 'error' && (
            <p className={af.error} role="alert" ref={errorBox} tabIndex={-1}>
              {copy.error} <a href={`mailto:${contactEmail}`}>{contactEmail}</a>
            </p>
          )}

          <fieldset className={af.fields} disabled={sending}>
            {toRows(fields).map((row) =>
              row.length === 2 ? (
                <div key={row[0].name} className={af.duo}>
                  <Field field={row[0]} />
                  <Field field={row[1]} />
                </div>
              ) : (
                <Field key={row[0].name} field={row[0]} />
              ),
            )}
          </fieldset>

          {/* Honeypot, hidden from people and assistive tech. */}
          <input className={af.trap} name="company" tabIndex={-1} autoComplete="off" aria-hidden="true" />

          <div className={af.foot}>
            <p className={af.footNote}>Fields marked * are required.</p>
            <button className={af.submit} type="submit" disabled={sending}>
              {sending ? copy.submitting : copy.submit}
              <Icon name="arrow-right" size={17} className={af.submitArrow} />
            </button>
          </div>
        </form>
      )}
    </>
  );
}

/** Label text with the required marker (visual star, spoken "required"). */
function LabelText({ field }: { field: ApplyField }) {
  return (
    <>
      {field.label}
      {field.required && <span className={af.required} aria-hidden="true"> *</span>}
      {field.required && <span className="sr-only">required</span>}
    </>
  );
}

function Field({ field }: { field: ApplyField }) {
  const id = `${field.name}-field`;

  if (field.type === 'chips-single' || field.type === 'chips-multi') {
    return (
      <fieldset className={af.group}>
        <legend className={af.fieldLabel}><LabelText field={field} /></legend>
        <div className={af.chips}>
          {field.options?.map((option) => (
            <label key={option} className={af.chip}>
              <input
                type={field.type === 'chips-single' ? 'radio' : 'checkbox'}
                name={field.name}
                value={option}
                required={field.type === 'chips-single' && field.required ? true : undefined}
              />
              <span>
                {field.type === 'chips-multi' && <Icon className={af.chipPlus} name="plus" size={14} />}
                <Icon className={af.chipCheck} name="check" size={14} />
                {option}
              </span>
            </label>
          ))}
        </div>
        {field.hint && <p className={af.hint}>{field.hint}</p>}
      </fieldset>
    );
  }

  if (field.type === 'checkbox') {
    // A whole-row label, so the sentence is the hit target too.
    return (
      <label className={af.check}>
        <input type="checkbox" name={field.name} id={id} defaultChecked={field.defaultChecked} required={field.required} />
        <span className={af.box} aria-hidden="true"><Icon name="check" size={14} style={{ strokeWidth: 2.6 }} /></span>
        <span className={af.checkText}><LabelText field={field} /></span>
      </label>
    );
  }

  if (field.type === 'select') {
    return (
      <label className={af.field}>
        <span className={af.fieldLabel}><LabelText field={field} /></span>
        <select className={af.select} name={field.name} id={id} required={field.required} defaultValue="">
          <option value="" disabled>Choose one</option>
          {field.options?.map((option) => <option key={option} value={option}>{option}</option>)}
        </select>
        {field.hint && <p className={af.hint}>{field.hint}</p>}
      </label>
    );
  }

  if (field.type === 'textarea') return <EssayField field={field} id={id} />;

  return (
    <label className={af.field}>
      <span className={af.fieldLabel}><LabelText field={field} /></span>
      <input
        className={af.input}
        name={field.name}
        id={id}
        type={field.type}
        inputMode={field.type === 'email' ? 'email' : undefined}
        autoComplete={field.autocomplete}
        placeholder={field.placeholder}
        required={field.required}
        maxLength={field.max}
        pattern={field.pattern}
        title={field.pattern ? field.mismatch : undefined}
      />
      {/* No hint line under text inputs: PNG 03 shows none, and the
          placeholders already say which fields are optional. */}
    </label>
  );
}

/**
 * A capped textarea with a live character count, in the intern pitch box's
 * counter style (turns maroon in the last 10%). `maxLength` stops typing at
 * the cap, so the count never passes it.
 */
function EssayField({ field, id }: { field: ApplyField; id: string }) {
  const [length, setLength] = useState(0);
  const hintId = `${id}-hint`;
  const countId = `${id}-count`;
  return (
    <div className={af.field}>
      <label className={af.fieldLabel} htmlFor={id}><LabelText field={field} /></label>
      <textarea
        className={af.textarea}
        name={field.name}
        id={id}
        placeholder={field.placeholder}
        required={field.required}
        maxLength={field.max}
        rows={4}
        onChange={(e) => setLength(e.target.value.length)}
        aria-describedby={field.hint ? `${hintId} ${countId}` : countId}
      />
      <div className={af.essayFoot}>
        {field.hint ? <p id={hintId} className={af.hint}>{field.hint}</p> : <span />}
        <span id={countId} className={`${af.pitchCount} ${length >= field.max * 0.9 ? af.over : ''}`}>
          {length} / {field.max}
        </span>
      </div>
    </div>
  );
}
