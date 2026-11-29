'use client';

import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import Icon, { type IconName } from '@/components/ui/Icon';
import NoteHeader from './NoteHeader';
import { AIRTABLE_FORM_URL, internFields, internForm, internHours, internRoles, internSuccess, type InternRole } from '@/content/apply';
import { contact } from '@/content/landing';
import { track } from '@/lib/tracking';
import { useApplySubmit } from './useApplySubmit';
import af from './ApplyForm.module.css';

/**
 * The submit wind-up, per 05-submit-wind-up-storyboard.png:
 * press (0-120 ms) -> sending (to 1.3 s, holds until the server answers) ->
 * received (1.3-1.6 s, stamp drops, note dips) -> swap (300 ms cross-fade to
 * the confirmation) -> done.
 */
type Phase = 'idle' | 'press' | 'sending' | 'received' | 'swap' | 'done';

type Props = {
  instagram: string;
  /** Fired when the confirmation appears; swaps the left column and the badge. */
  onSent: (choices: string[]) => void;
  /** Fired when the RECEIVED stamp lands, so the card can dip. */
  onStamp: () => void;
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const nationalField = internFields.find((f) => f.name === 'nationalMember');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const PRESS_MS = 120;
const SENDING_MIN_MS = 1180; // 120 ms -> 1.3 s
const STAMP_IMPACT_MS = 100; // the stamp's overshoot first reaches full size
const RECEIVED_MS = 300; // 1.3 s -> 1.6 s
const SWAP_MS = 300;
/** Icon tiles for WHAT HAPPENS NEXT, in the order of internSuccess.nextSteps. */
const NEXT_ICONS: IconName[] = ['mail', 'users', 'calendar-check'];

function reducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Sentence count per the brief: matches of /[.!?]+(?=\s|$)/, plus one for trailing unclosed text. */
function sentenceCount(value: string): number {
  const t = value.trim();
  if (!t) return 0;
  const closed = value.match(/[.!?]+(?=\s|$)/g)?.length ?? 0;
  return /[.!?]\s*$/.test(t) ? closed : closed + 1;
}

/**
 * The Intern application tab of the /apply card: a fast three-section form
 * (your details, top three choices, about you) with the submit wind-up and
 * the RECEIVED confirmation. Posts to /api/apply with form 'intern'.
 */
export default function InternForm({ instagram, onSent, onStamp }: Props) {
  const { submit } = useApplySubmit('intern');
  const [phase, setPhase] = useState<Phase>('idle');
  // Shown together with the button reset, not when the request fails mid wind-up.
  const [failed, setFailed] = useState(false);
  const [choices, setChoices] = useState<string[]>(['', '', '']);
  const [pitchRole, setPitchRole] = useState('');
  const [pitch, setPitch] = useState('');
  const [hours, setHours] = useState('');
  const [national, setNational] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const manualRole = useRef(false);
  const errorBox = useRef<HTMLParagraphElement>(null);
  const confirmTitle = useRef<HTMLHeadingElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const confRef = useRef<HTMLDivElement>(null);
  const started = useRef(false);
  const firstInvalid = useRef<Record<string, HTMLElement | null>>({});

  const submitting = phase !== 'idle' && phase !== 'done';
  const locked = phase === 'sending' || phase === 'received' || phase === 'swap';
  const landed = phase === 'received' || phase === 'swap';
  const showForm = phase !== 'done';
  const showConfirmation = phase === 'swap' || phase === 'done';
  const briefRole: InternRole | undefined = internRoles.find((r) => r.title === pitchRole);
  const rank = pitchRole ? choices.indexOf(pitchRole) + 1 : 0;
  const nudge = national === internForm.national.nudgeOn;
  // The RECEIVED stamp carries the submit date ("NOV 27, 2026"), set when the server accepts the row.
  const [stampDate, setStampDate] = useState('');
  const choice1 = choices[0];

  // The role chip follows the 1st choice until the person taps a chip.
  useEffect(() => {
    if (manualRole.current) return;
    setPitchRole(choice1);
    if (choice1) setErrors((prev) => (prev.pitchRole ? { ...prev, pitchRole: '' } : prev));
  }, [choice1]);

  // 04 Confirmation: cross-fade the form out and the confirmation in (300 ms),
  // move focus to the title, and scroll to the top of the note. Runs before
  // paint so the confirmation's first frame is transparent. The Web Animations
  // API is used on purpose: the global reduced-motion rule clamps CSS
  // animations, and the brief keeps this fade under reduced motion.
  useLayoutEffect(() => {
    if (phase !== 'swap') return;
    const fade = { duration: SWAP_MS, easing: 'ease' };
    confRef.current?.animate?.([{ opacity: 0 }, { opacity: 1 }], { ...fade, fill: 'backwards' });
    const out = formRef.current?.animate?.([{ opacity: 1 }, { opacity: 0 }], { ...fade, fill: 'forwards' });
    confirmTitle.current?.focus({ preventScroll: true });
    panelRef.current?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
    // Unmount the form only once it has fully faded out.
    const finish = () => setPhase('done');
    let timer = 0;
    if (out) out.onfinish = finish;
    else timer = window.setTimeout(finish, SWAP_MS);
    return () => {
      if (out) out.onfinish = null;
      window.clearTimeout(timer);
    };
  }, [phase]);

  useEffect(() => {
    if (failed) errorBox.current?.focus();
  }, [failed]);

  function onFirstInteraction() {
    if (started.current) return;
    started.current = true;
    track('start');
  }

  function setChoice(index: number, value: string) {
    setChoices((prev) => prev.map((c, i) => (i === index ? value : c)));
    setErrors((prev) => ({ ...prev, [`choice${index + 1}`]: '' }));
  }

  function tapRole(title: string) {
    manualRole.current = true;
    setPitchRole(title);
    setErrors((prev) => ({ ...prev, pitchRole: '' }));
  }

  function validate(values: Record<string, string>): { errors: Record<string, string>; first: string | null } {
    const errs: Record<string, string> = {};
    if (!values.name.trim()) errs.name = internForm.requiredError;
    if (!values.email.trim()) errs.email = internForm.requiredError;
    else if (!EMAIL.test(values.email.trim())) errs.email = 'A valid email is required.';
    if (!values.year) errs.year = internForm.pickOneError;
    if (!values.major.trim()) errs.major = internForm.requiredError;
    if (!values.nationalMember) errs.nationalMember = internForm.pickOneError;
    if (!values.choice1) errs.choice1 = internForm.pickOneError;
    if (!values.choice2) errs.choice2 = internForm.pickOneError;
    if (!values.choice3) errs.choice3 = internForm.pickOneError;
    const set = [values.choice1, values.choice2, values.choice3].filter(Boolean);
    if (set.length > 1 && new Set(set).size !== set.length) {
      errs.choice1 = internForm.choiceError;
      errs.choice2 = internForm.choiceError;
      errs.choice3 = internForm.choiceError;
    }
    if (!pitchRole) errs.pitchRole = internForm.pickOneError;
    if (!values.pitch.trim()) errs.pitch = internForm.requiredError;
    if (!values.hours) errs.hours = internForm.pickOneError;
    const order = ['name', 'email', 'year', 'major', 'nationalMember', 'choice1', 'choice2', 'choice3', 'pitchRole', 'pitch', 'hours'];
    const first = order.find((key) => errs[key]) ?? null;
    return { errors: errs, first };
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const data = new FormData(event.currentTarget);
    const values: Record<string, string> = {
      name: String(data.get('name') ?? ''),
      email: String(data.get('email') ?? ''),
      year: String(data.get('year') ?? ''),
      major: String(data.get('major') ?? ''),
      nationalMember: national,
      choice1: choices[0],
      choice2: choices[1],
      choice3: choices[2],
      pitchRole,
      pitch,
      hours,
    };
    const check = validate(values);
    if (check.first) {
      setErrors(check.errors);
      firstInvalid.current[check.first]?.focus();
      return;
    }
    setErrors({});
    setFailed(false);
    const calm = reducedMotion();
    // Steps are scheduled against the press time, so render time does not
    // push the storyboard back step by step.
    const start = performance.now();
    const at = (ms: number) => sleep(Math.max(0, start + ms - performance.now()));

    // 01 Press, then 02 Sending: the bar eases to 90% and holds until the server answers.
    setPhase('press');
    await at(PRESS_MS);
    setPhase('sending');
    const result = submit({ fields: values, company: data.get('company') });
    await at(PRESS_MS + SENDING_MIN_MS);
    const ok = await result;
    if (!ok) {
      // The button resets and the error box appears in the same render.
      setPhase('idle');
      setFailed(true);
      return;
    }
    // 03 Received: the bar completes and the stamp drops; the note dips on
    // impact (skipped with reduced motion). Runs from 1.3 s, or from the
    // server's answer when a slow connection held the bar at 90%.
    setStampDate(new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase());
    setPhase('received');
    const landedAt = Math.max(start + PRESS_MS + SENDING_MIN_MS, performance.now());
    if (!calm) {
      await sleep(STAMP_IMPACT_MS);
      onStamp();
    }
    await sleep(Math.max(0, landedAt + RECEIVED_MS - performance.now()));
    // 04 Confirmation: the cross-fade effect below drops the form when it ends.
    setPhase('swap');
    onSent(choices);
  }

  const register = (name: string) => (el: HTMLElement | null) => {
    firstInvalid.current[name] = el;
  };

  return (
    <div ref={panelRef} className={af.internRoot} data-phase={phase}>
      {showConfirmation && (
        <div ref={confRef} className={af.confPanel} role="status">
          <Stamp className={af.confStamp} date={stampDate} />
          {/* The design hides the term here; the stamp takes that corner. */}
          <NoteHeader title={internSuccess.title} description={internSuccess.description} titleId="intern-confirm-title" titleRef={confirmTitle} />
          <section className={af.confSection} aria-labelledby="conf-top-three">
            <div className={af.sectionLabel}>
              <span className={af.sectionNo}>01</span>
              <span id="conf-top-three" className={af.sectionLabelText}>{internSuccess.yourTopThree}</span>
              <span className={af.sectionRule} aria-hidden="true" />
            </div>
            <div className={af.confRows}>
              {choices.map((choice, i) => (
                <div key={choice} className={af.confRow}>
                  <span className={af.confNum}>{i + 1}</span>
                  <span className={af.confRole}>{choice}</span>
                  <span className={af.confTag}>{internSuccess.tags[i]}</span>
                </div>
              ))}
            </div>
          </section>
          <section className={`${af.confSection} ${af.next}`} aria-labelledby="conf-next">
            <div className={af.sectionLabel}>
              <span className={af.sectionNo}>02</span>
              <span id="conf-next" className={af.sectionLabelText}>{internSuccess.next}</span>
              <span className={af.sectionRule} aria-hidden="true" />
            </div>
            <div className={af.nextSteps}>
              {internSuccess.nextSteps.map((step, i) => (
                <div key={step.title} className={af.nextRow}>
                  <span className={af.nextTile} aria-hidden="true"><Icon name={NEXT_ICONS[i] ?? 'check'} size={16} /></span>
                  <div className={af.nextText}>
                    <h4 className={af.nextTitle}>{step.title}</h4>
                    <p className={af.nextBody}>{step.body}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>
          <div className={af.foot}>
            <p className={af.confHelp}>Questions? Message <a href={instagram} target="_blank" rel="noopener noreferrer">@colorstackumn</a>.</p>
            <Link href="/" className={af.submit}>
              {internSuccess.back}
              <Icon name="arrow-right" size={17} className={af.submitArrow} />
            </Link>
          </div>
        </div>
      )}
      {showForm && (
        <form
          ref={formRef}
          className={af.form}
          onSubmit={onSubmit}
          onFocusCapture={onFirstInteraction}
          aria-labelledby="intern-form-title"
          inert={phase === 'swap'}
          noValidate
        >
          <NoteHeader term={internForm.term} title={internForm.title} description={internForm.description} titleId="intern-form-title" />

          {failed && (
            <p className={af.error} role="alert" ref={errorBox} tabIndex={-1}>
              {internForm.error} <a href={`mailto:${contact.email}`}>{contact.email}</a>
              {AIRTABLE_FORM_URL && (
                <span> <a href={AIRTABLE_FORM_URL} target="_blank" rel="noopener noreferrer">{internForm.errorAirtable}</a></span>
              )}
            </p>
          )}

          <fieldset className={af.fields} disabled={locked}>
            <div className={af.section}>
              <div className={af.sectionLabel}>
                <span className={af.sectionNo}>01</span>
                <span className={af.sectionLabelText}>{internForm.sections.details}</span>
                <span className={af.sectionRule} aria-hidden="true" />
              </div>
              <div className={af.duo}>
                <label className={af.field}>
                  <span className={af.fieldLabel}>
                    Full name
                    <span className={af.required} aria-hidden="true"> *</span>
                    <span className="sr-only">required</span>
                  </span>
                  <input
                    className={af.input}
                    name="name"
                    type="text"
                    autoComplete="name"
                    placeholder="First and last name"
                    required
                    maxLength={120}
                    onChange={() => setErrors((prev) => (prev.name ? { ...prev, name: '' } : prev))}
                    aria-invalid={errors.name ? true : undefined}
                    aria-describedby={errors.name ? 'err-name' : undefined}
                    ref={register('name')}
                  />
                  {errors.name && <span id="err-name" className={af.fieldError}>{errors.name}</span>}
                </label>
                <label className={af.field}>
                  <span className={af.fieldLabel}>
                    UMN email
                    <span className={af.required} aria-hidden="true"> *</span>
                    <span className="sr-only">required</span>
                  </span>
                  <input
                    className={af.input}
                    name="email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    placeholder="x500@umn.edu"
                    required
                    maxLength={200}
                    onChange={() => setErrors((prev) => (prev.email ? { ...prev, email: '' } : prev))}
                    aria-invalid={errors.email ? true : undefined}
                    aria-describedby={errors.email ? 'err-email' : undefined}
                    ref={register('email')}
                  />
                  {errors.email && <span id="err-email" className={af.fieldError}>{errors.email}</span>}
                </label>
              </div>
              <fieldset className={af.group} aria-invalid={errors.year ? true : undefined} aria-describedby={errors.year ? 'err-year' : undefined}>
                <legend className={af.fieldLabel}>
                  Year in school
                  <span className={af.required} aria-hidden="true"> *</span>
                  <span className="sr-only">required</span>
                </legend>
                <div className={af.chips}>
                  {internFields.find((f) => f.name === 'year')?.options?.map((option) => (
                    <label key={option} className={af.chip}>
                      <input
                        type="radio"
                        name="year"
                        value={option}
                        onChange={(e) => e.target.checked && setErrors((prev) => ({ ...prev, year: '' }))}
                        ref={(el) => { if (option === 'Freshman') register('year')(el); }}
                      />
                      <span><Icon className={af.chipCheck} name="check" size={14} />{option}</span>
                    </label>
                  ))}
                </div>
                {errors.year && <span id="err-year" className={af.fieldError}>{errors.year}</span>}
              </fieldset>
              <label className={af.field}>
                <span className={af.fieldLabel}>
                  Major or intended major
                  <span className={af.required} aria-hidden="true"> *</span>
                  <span className="sr-only">required</span>
                </span>
                <input
                  className={af.input}
                  name="major"
                  type="text"
                  placeholder="e.g. Computer Science"
                  required
                  maxLength={120}
                  onChange={() => setErrors((prev) => (prev.major ? { ...prev, major: '' } : prev))}
                  aria-invalid={errors.major ? true : undefined}
                  aria-describedby={errors.major ? 'err-major' : undefined}
                  ref={register('major')}
                />
                {errors.major && <span id="err-major" className={af.fieldError}>{errors.major}</span>}
              </label>
              <fieldset
                className={af.group}
                aria-invalid={errors.nationalMember ? true : undefined}
                aria-describedby={errors.nationalMember ? 'err-nationalMember' : nudge ? 'national-hint' : undefined}
              >
                <legend className={af.fieldLabel}>
                  {nationalField?.label}
                  <span className={af.required} aria-hidden="true"> *</span>
                  <span className="sr-only">required</span>
                </legend>
                <div className={af.chips}>
                  {nationalField?.options?.map((option, i) => (
                    <label key={option} className={af.chip}>
                      <input
                        type="radio"
                        name="nationalMember"
                        value={option}
                        checked={national === option}
                        onChange={() => { setNational(option); setErrors((prev) => ({ ...prev, nationalMember: '' })); }}
                        ref={(el) => { if (i === 0) register('nationalMember')(el); }}
                      />
                      <span><Icon className={af.chipCheck} name="check" size={14} />{option}</span>
                    </label>
                  ))}
                </div>
                {nudge && (
                  <p id="national-hint" className={af.hint} role="status">
                    {internForm.national.hint}{' '}
                    <a href={internForm.national.href} target="_blank" rel="noopener noreferrer">{internForm.national.linkLabel}</a>
                  </p>
                )}
                {errors.nationalMember && <span id="err-nationalMember" className={af.fieldError}>{errors.nationalMember}</span>}
              </fieldset>
            </div>

            <div className={af.section}>
              <div className={af.sectionLabel}>
                <span className={af.sectionNo}>02</span>
                <span className={af.sectionLabelText}>{internForm.sections.choices}</span>
                <span className={af.sectionRule} aria-hidden="true" />
              </div>
              <p className={af.instructions}>{internForm.choicesInstruction}</p>
              <div className={af.rankList}>
                {choices.map((choice, i) => (
                  <div key={`choice${i + 1}`}>
                    <div className={af.rank} data-invalid={errors[`choice${i + 1}`] ? 'true' : undefined}>
                      <span className={af.rankPrefix} aria-hidden="true">{internForm.rankPrefix[i]}</span>
                      <select
                        className={af.rankSelect}
                        name={`choice${i + 1}`}
                        aria-label={internForm.rankAria[i]}
                        required
                        value={choice}
                        onChange={(e) => setChoice(i, e.target.value)}
                        ref={register(`choice${i + 1}`)}
                      >
                        <option value="" disabled>{internForm.rankPlaceholder[i]}</option>
                        {internRoles.map((role) => {
                          const pick = choices.indexOf(role.title);
                          const taken = pick !== -1 && pick !== i;
                          return (
                            <option key={role.title} value={role.title} disabled={taken}>
                              {role.title}{taken ? ` (${internForm.duplicateSuffix[pick]})` : ''}
                            </option>
                          );
                        })}
                      </select>
                      <Icon name="chevron-down" size={16} className={af.rankChevron} />
                    </div>
                    {errors[`choice${i + 1}`] && (
                      <span id={`err-choice${i + 1}`} className={af.fieldError}>{errors[`choice${i + 1}`]}</span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className={`${af.section} ${af.about}`}>
              <div className={af.sectionLabel}>
                <span className={af.sectionNo}>03</span>
                <span className={af.sectionLabelText}>{internForm.sections.about}</span>
                <span className={af.sectionRule} aria-hidden="true" />
              </div>
              <fieldset className={af.group} aria-invalid={errors.pitchRole ? true : undefined}>
                <legend className={af.fieldLabel}>
                  {internForm.pitchLabel}
                  <span className={af.required} aria-hidden="true"> *</span>
                  <span className="sr-only">required</span>
                </legend>
                <p className={af.helper}>{internForm.pitchHelper}</p>
                <div className={af.chips}>
                  {internRoles.map((role) => (
                    <label key={role.id} className={af.chip}>
                      <input
                        type="radio"
                        name="pitchRole"
                        value={role.title}
                        checked={pitchRole === role.title}
                        onChange={() => tapRole(role.title)}
                      />
                      <span><Icon className={af.chipCheck} name="check" size={14} />{role.chip}</span>
                    </label>
                  ))}
                </div>
                {errors.pitchRole && <span className={af.fieldError}>{errors.pitchRole}</span>}
              </fieldset>
              <label className={af.field}>
                <span className={af.labelRow}>
                  <span className={af.fieldLabel}>
                    {internForm.pitchQuestion}
                    <span className={af.required} aria-hidden="true"> *</span>
                    <span className="sr-only">required</span>
                  </span>
                  <span className={af.maxHint}>{internForm.sentencesMax}</span>
                </span>
                <div className={af.pitch}>
                  <div className={af.pitchBrief} id="pitch-brief" aria-live="polite">
                    {briefRole ? (
                      <>
                        <div className={af.pitchBriefHead}>
                          <p className={af.pitchBriefTitle}>{briefRole.title}</p>
                          {rank > 0 && <span className={af.pitchTag}>{internForm.rankTags[rank as 1 | 2 | 3]}</span>}
                        </div>
                        <p className={af.pitchBriefSyn}>{briefRole.what}</p>
                        <div className={af.pitchMeta}>
                          <span className={af.pitchMetaItem}><Icon name="clock" size={13} />{briefRole.hours} a week</span>
                          <span className={af.pitchMetaItem}><Icon name="users" size={13} />Works with the {briefRole.withWhom}</span>
                        </div>
                      </>
                    ) : (
                      <p className={af.pitchEmpty}>{internForm.briefEmpty}</p>
                    )}
                  </div>
                  <div className={af.pitchAnswer}>
                    <textarea
                      className={af.pitchTextarea}
                      name="pitch"
                      placeholder="What draws you to it, and what you'd bring."
                      required
                      maxLength={300}
                      value={pitch}
                      onChange={(e) => {
                        setPitch(e.target.value);
                        setErrors((prev) => (prev.pitch ? { ...prev, pitch: '' } : prev));
                      }}
                      aria-describedby="pitch-brief pitch-count"
                      aria-invalid={errors.pitch ? true : undefined}
                      ref={register('pitch')}
                    />
                    <div className={af.pitchFoot}>
                      {sentenceCount(pitch) > 2 ? (
                        <span className={af.pitchNote} role="status">{sentenceCount(pitch)} SENTENCES · TRIM TO 2</span>
                      ) : <span />}
                      <span id="pitch-count" className={`${af.pitchCount} ${pitch.length >= 270 ? af.over : ''}`}>{pitch.length} / 300</span>
                    </div>
                  </div>
                </div>
                {errors.pitch && <span className={af.fieldError}>{errors.pitch}</span>}
              </label>
              <fieldset className={af.group} aria-invalid={errors.hours ? true : undefined}>
                <legend className={af.fieldLabel}>
                  How many hours a week can you give?
                  <span className={af.required} aria-hidden="true"> *</span>
                  <span className="sr-only">required</span>
                </legend>
                <div className={af.chips}>
                  {internHours.map((option) => (
                    <label key={option} className={af.chip}>
                      <input
                        type="radio"
                        name="hours"
                        value={option}
                        checked={hours === option}
                        onChange={() => { setHours(option); setErrors((prev) => ({ ...prev, hours: '' })); }}
                        ref={(el) => { if (option === internHours[0]) register('hours')(el); }}
                      />
                      <span><Icon className={af.chipCheck} name="check" size={14} />{option}</span>
                    </label>
                  ))}
                </div>
                {errors.hours && <span className={af.fieldError}>{errors.hours}</span>}
              </fieldset>
            </div>
          </fieldset>

          {/* Honeypot, hidden from people and assistive tech. */}
          <input className={af.trap} name="company" tabIndex={-1} autoComplete="off" aria-hidden="true" />

          <div className={`${af.foot} ${phase === 'press' ? af.press : ''} ${locked ? af.sending : ''} ${landed ? af.received : ''}`}>
            {/* 03 Received: the stamp drops onto the paper by the button, where the person is looking. */}
            {landed && <Stamp className={af.formStamp} date={stampDate} hidden />}
            <p className={af.footNote}>{internForm.requiredNote}</p>
            <button className={af.submit} type="submit" disabled={submitting} aria-busy={phase === 'sending'}>
              {phase === 'sending' && <Icon name="loader" size={17} className={af.spinner} />}
              {landed && <Icon name="check" size={17} />}
              <span>{phase === 'sending' ? internForm.sending : landed ? internForm.sent : internForm.submit}</span>
              {!locked && <Icon name="arrow-right" size={17} className={af.submitArrow} />}
              <span className={af.submitBar} aria-hidden="true" />
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

/** The RECEIVED stamp with the submit date. `hidden` keeps the in-form copy out of the accessibility tree. */
function Stamp({ className, date, hidden }: { className: string; date: string; hidden?: boolean }) {
  return (
    <span className={`${af.stampWrap} ${className}`} aria-hidden={hidden ? true : undefined}>
      <span className={af.stamp}>
        <span className={af.stampRow}>
          <Icon name="check" size={16} style={{ strokeWidth: 2.4 }} />
          <span className={af.stampBig}>RECEIVED</span>
        </span>
        <span className={af.stampDate}>{date}</span>
      </span>
    </span>
  );
}
