'use client';

import Icon from './Icon';
import { toggleExclusive } from './glideDetails';
import n from '@/components/notes/notes.module.css';
import styles from './Faq.module.css';

type Props = {
  eyebrow: string;
  title: string;
  scribble: string;
  items: { q: string; a: string }[];
  /** The heading's id, for the section's aria-labelledby. */
  headingId: string;
  /** Page-specific spacing (padding-block) for the section. */
  className?: string;
};

/**
 * The "Good questions" FAQ, in the /join-form design: a heading column
 * (eyebrow, title, scrawl) beside a list of questions with a round plus and
 * minus toggle that fills maroon when open. Used on /join-form and /apply.
 *
 * One answer open at a time, the first by default. Rows glide open and shut
 * through the shared glideDetails helper, the same one the /apply intern
 * roles use; without script they fall back to the native toggle.
 */
export default function Faq({ eyebrow, title, scribble, items, headingId, className = '' }: Props) {
  return (
    <section className={`container ${styles.faq} ${className}`} aria-labelledby={headingId}>
      <div className={styles.head} data-reveal>
        <p className="eyebrow">{eyebrow}</p>
        <h2 id={headingId} className={styles.title}>{title}</h2>
        <p className={`${n.scrawl} ${styles.scribble}`}>{scribble}</p>
      </div>
      <div className={styles.list} data-reveal>
        {items.map((item, i) => (
          <details key={item.q} className={styles.item} open={i === 0}>
            <summary onClick={toggleExclusive}>
              <span>{item.q}</span>
              <span className={styles.toggle} aria-hidden="true">
                <Icon name="plus" size={14} className={styles.plus} />
                <Icon name="minus" size={14} className={styles.minus} />
              </span>
            </summary>
            {/* The glide animates this box; the padding sits on the inner wrapper. */}
            <div className={styles.answer}>
              <div className={styles.answerInner}>
                <p>{item.a}</p>
              </div>
            </div>
          </details>
        ))}
      </div>
    </section>
  );
}
