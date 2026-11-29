import type { Metadata } from 'next';
import Arrow from '@/components/ui/Arrow';
import Icon from '@/components/ui/Icon';
import JoinHero from '@/components/join/JoinHero';
import Faq from '@/components/ui/Faq';
import Footer from '@/components/ui/Footer';
import { boardApplications as board, joinFaq as faq, joinSteps as steps } from '@/content/join';
import { applyCta } from '@/lib/nav';
import { channels, contact, photos } from '@/content/landing';
import n from '@/components/notes/notes.module.css';
import styles from './page.module.css';

export const metadata: Metadata = {
  title: 'Join · ColorStack UMN',
  description: 'Pull up a chair. Apply once and you’re a ColorStack UMN member: event invites, internship deadlines, and Chapter Notes, our monthly newsletter.',
};

const instagram = channels.find((c) => c.label === 'Instagram')?.href ?? '/';

/**
 * join-form.html. Pencil frame "join-form.html — Full Page". Outside the
 * (site) layout because the hero brings its own nav over the photo; it signs
 * off with the same shared Footer as every other page.
 */
export default function JoinFormPage() {
  const photo = photos.staircaseGroup;
  // The dark band advertises what /apply takes right now (the intern
  // application), so it opens and closes with the nav's "Apply Now" pill.
  const boardOpen = applyCta.enabled;
  return (
    <>
      <main id="main-content">
        <JoinHero photo={photo} email={contact.email} instagram={instagram} />

        <section className={`container ${styles.steps}`} aria-labelledby="steps-heading">
          <div className={styles.stepsHead} data-reveal>
            <div>
              <p className="eyebrow">{steps.eyebrow}</p>
              <h2 id="steps-heading" className={styles.bigTitle}>{steps.title}</h2>
            </div>
            <p className={styles.aside}>{steps.aside.map((line) => <span key={line}>{line}</span>)}</p>
          </div>
          <ol className={styles.stepList}>
            {steps.steps.map((s, i) => (
              <li key={s.title} className={styles.step} data-reveal>
                <div className={styles.stepTop}><span>0{i + 1}</span><span className={styles.stepIcon}><Icon name={s.icon} size={19} /></span></div>
                <h3>{s.title}</h3>
                <p>{s.body}</p>
                {s.cta && <a className={styles.outline} href={s.ctaHref ?? instagram} target={s.ctaHref ? undefined : '_blank'} rel={s.ctaHref ? undefined : 'noopener noreferrer'}><Icon name={s.ctaIcon ?? 'instagram'} size={16} />{s.cta}<Arrow /></a>}
                <p className={`${n.scrawl} ${styles.stepNote}`}>{s.note}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className={styles.board} aria-labelledby="board-heading">
          <div className={`container ${styles.boardGrid}`}>
            <div data-reveal>
              <p className={`eyebrow ${styles.gold}`}>{board.eyebrow}</p>
              <h2 id="board-heading" className={`${styles.bigTitle} ${styles.onDark}`}>{board.title}</h2>
              <p className={styles.boardBody}>{boardOpen ? board.bodyOpen : board.body}</p>
              <div className={styles.actions}>
                <a className={styles.goldButton} href={boardOpen ? board.ctaHref : '#join'}>{boardOpen ? board.ctaOpen : board.cta}{boardOpen ? <Arrow /> : <Icon name="arrow-up" size={16} />}</a>
                <span className={styles.status}>{boardOpen ? board.statusOpen : board.status}</span>
              </div>
            </div>
            <div className={`${n.stack} ${styles.rolesStack}`} data-reveal>
              <span className={`${n.sheet} ${n.maroon} ${styles.rolesSheet}`} aria-hidden="true" />
              <div className={`${n.note} ${styles.rolesNote}`}>
                <span className={n.tape} aria-hidden="true" />
                <h3 className={styles.rolesTitle}>{board.noteTitle}</h3>
                <p className={styles.stamp}><span>{boardOpen ? board.stampOpen : board.stamp}</span><span>{boardOpen ? board.stampSubOpen : board.stampSub}</span></p>
                <ul className={styles.roles}>
                  {board.roles.map((r) => <li key={r.role}><strong>{r.role}</strong><span>{r.what}</span></li>)}
                </ul>
                <p className={`${n.scrawl} ${styles.rolesSign}`}>{board.sign}</p>
              </div>
            </div>
          </div>
        </section>

        <Faq eyebrow={faq.eyebrow} title={faq.title} scribble={faq.scribble} items={faq.items} headingId="faq-heading" className={styles.faq} />
      </main>

      <Footer />
    </>
  );
}
