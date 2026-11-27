import type { Metadata } from 'next';
import ApplyForm from '@/components/apply/ApplyForm';
import Icon from '@/components/ui/Icon';
import {
  APPLY_OPEN,
  BOARD_OPEN,
  applyFields,
  applyForm,
  applyHero,
  applySteps,
  applySuccess,
  boardFields,
  boardForm,
  privacyNote,
} from '@/content/apply';
import { channels, contact } from '@/content/landing';
import n from '@/components/notes/notes.module.css';
import styles from './page.module.css';

export const metadata: Metadata = {
  title: 'Apply · ColorStack UMN',
  description: 'Join the ColorStack UMN chapter, or apply for a board seat. One page, two ways in.',
};

const instagram = channels.find((c) => c.label === 'Instagram')?.href ?? '/';

/** The application page: general application, board application, and next steps. */
export default function ApplyPage() {
  const success = applySuccess;
  return (
    <main id="main-content">
      <section className={styles.hero} aria-labelledby="apply-heading">
        <div className={`container ${styles.heroInner}`}>
          <p className={styles.eyebrow}>{applyHero.eyebrow}</p>
          <h1 id="apply-heading" className={styles.heading}>{applyHero.headline}</h1>
          <p className={styles.body}>{APPLY_OPEN ? applyHero.body : 'Applications are closed for now. Join our list and you will be the first to know when they open again.'}</p>
          {APPLY_OPEN && (
            <div className={styles.links}>
              {applyHero.links.map((link) => (
                <a key={link.href} className={styles.heroLink} href={link.href}>{link.label} <Icon name="arrow-up" size={15} /></a>
              ))}
            </div>
          )}
          <p className={styles.caption}>{applyHero.caption}</p>
        </div>
      </section>

      {APPLY_OPEN && (
        <section className={`container ${styles.formSection}`} id="apply-general" aria-labelledby="apply-general-heading">
          <div className={styles.copy} data-reveal>
            <p className="eyebrow">{applyForm.eyebrow}</p>
            <h2 id="apply-general-heading" className={styles.bigTitle}>{applyForm.title}</h2>
            <p className={styles.copyBody}>{applyForm.body}</p>
            <ol className={styles.perks}>
              {applyForm.perks.map((perk, i) => <li key={perk}><span>0{i + 1}</span>{perk}</li>)}
            </ol>
          </div>
          <div data-reveal>
            <ApplyForm
              form="apply"
              fields={applyFields}
              copy={applyForm}
              success={success}
              instagram={instagram}
              contactEmail={contact.email}
            />
          </div>
        </section>
      )}

      {APPLY_OPEN && BOARD_OPEN && (
        <section className={styles.boardSection} id="board-apply" aria-labelledby="board-apply-heading">
          <div className={`container ${styles.formSection} ${styles.boardGrid}`}>
            <div className={styles.copy} data-reveal>
              <p className={`eyebrow ${styles.gold}`}>{boardForm.eyebrow}</p>
              <h2 id="board-apply-heading" className={`${styles.bigTitle} ${styles.onDark}`}>{boardForm.title}</h2>
              <p className={`${styles.copyBody} ${styles.onDarkSoft}`}>{boardForm.body}</p>
              <ul className={styles.roles}>
                {boardForm.roles.map((role) => <li key={role}>{role}</li>)}
              </ul>
            </div>
            <div data-reveal>
              <ApplyForm
                form="board"
                fields={boardFields}
                copy={boardForm}
                success={success}
                instagram={instagram}
                contactEmail={contact.email}
              />
            </div>
          </div>
        </section>
      )}

      <section className={`container ${styles.steps}`} aria-labelledby="apply-steps-heading">
        <div className={styles.stepsHead} data-reveal>
          <p className="eyebrow">{applySteps.eyebrow}</p>
          <h2 id="apply-steps-heading" className={styles.stepsTitle}>{applySteps.title}</h2>
        </div>
        <ol className={styles.stepList}>
          {applySteps.steps.map((s, i) => (
            <li key={s.title} className={styles.step} data-reveal>
              <div className={styles.stepTop}><span>0{i + 1}</span><span className={styles.stepIcon}><Icon name={s.icon} size={19} /></span></div>
              <h3>{s.title}</h3>
              <p>{s.body}</p>
              <p className={`${n.scrawl} ${styles.stepNote}`}>{s.note}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className={`container ${styles.privacy}`} aria-labelledby="privacy-heading">
        <div data-reveal>
          <p className="eyebrow">{privacyNote.eyebrow}</p>
          <h2 id="privacy-heading" className={styles.privacyTitle}>{privacyNote.title}</h2>
          <p className={styles.privacyBody}>{privacyNote.body}</p>
        </div>
      </section>
    </main>
  );
}
