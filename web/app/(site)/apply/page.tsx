import type { Metadata } from 'next';
import ApplyCard from '@/components/apply/ApplyCard';
import TrackingOptOut from '@/components/apply/TrackingOptOut';
import Faq from '@/components/ui/Faq';
import Icon from '@/components/ui/Icon';
import n from '@/components/notes/notes.module.css';
import { INTERN_OPEN, goodQuestions, joinSection, privacyNote } from '@/content/apply';
import { contactEmail } from '@/lib/nav';
import styles from './page.module.css';

export const metadata: Metadata = {
  title: 'Apply · ColorStack UMN',
  description: INTERN_OPEN
    ? 'Apply for a Spring 2027 internship, or join the ColorStack UMN chapter. One page, two ways in.'
    : 'Spring 2027 intern applications are closed. Subscribe to Chapter Notes to hear when new roles open, or join the ColorStack UMN chapter.',
};

/**
 * The application page: the two-tab card, then one rhythm below it (pen.dev
 * "apply — Intern Applications Open", and "apply — Intern Applications
 * Closed" while INTERN_OPEN is false): the cream membership band, the white
 * FAQ, the maroon privacy band, and the cream footer from the site layout.
 */
export default function ApplyPage() {
  const ledger = [
    { ...privacyNote.noted, kind: 'noted', icon: 'plus' },
    { ...privacyNote.never, kind: 'never', icon: 'minus' },
  ] as const;

  return (
    <main id="main-content">
      <ApplyCard />

      {/* 01 / Membership. pen.dev "02 · Join the Community": cream band. */}
      <section className={styles.joinBand} aria-labelledby="join-heading">
        <div className={`container ${styles.join}`}>
          <div className={styles.joinCopy} data-reveal>
            <p className="eyebrow">{joinSection.eyebrow}</p>
            <h2 id="join-heading" className={styles.joinTitle}>{joinSection.title}</h2>
            <p className={styles.joinBody}>{joinSection.body}</p>
            <ol className={styles.joinPerks}>
              {joinSection.perks.map((perk, i) => <li key={perk}><span>0{i + 1}</span>{perk}</li>)}
            </ol>
            <div className={styles.joinCtaRow}>
              <a className={styles.joinCta} href="#join">{joinSection.cta} <Icon name="arrow-right" size={17} /></a>
              <p className={`${n.scrawl} ${styles.joinScrawl}`}>{joinSection.scribble}</p>
            </div>
          </div>
          <div className={styles.cardStage} data-reveal>
            <div className={`${n.stack} ${styles.memberStack}`}>
              <span className={`${n.sheet} ${n.maroon} ${styles.memberSheet}`} aria-hidden="true" />
              <div className={`${n.note} ${styles.memberCard}`}>
                <span className={n.tape} aria-hidden="true" />
                <div className={styles.memberHead}>
                  <span className={styles.memberWordmark}>ColorStack UMN</span>
                  <span className={styles.memberKind}>{joinSection.card.kind}</span>
                </div>
                <dl className={styles.memberRows}>
                  <div className={styles.memberNameRow}><dt>NAME</dt><dd className={styles.memberName}>{joinSection.card.name}</dd></div>
                  <div><dt>MAJOR</dt><dd>{joinSection.card.major}</dd></div>
                  <div><dt>YEAR</dt><dd>{joinSection.card.year}</dd></div>
                  <div><dt>JOINED</dt><dd>{joinSection.card.joined}</dd></div>
                </dl>
                <div className={styles.memberStamp}>
                  <span className={styles.memberBig}>{joinSection.card.big}</span>
                  <span className={styles.memberSmall}>{joinSection.card.small}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 02 / Good Questions: the shared FAQ, in the /join-form design. */}
      <Faq eyebrow={goodQuestions.eyebrow} title={goodQuestions.title} scribble={goodQuestions.scribble} items={goodQuestions.faq} headingId="faq-heading" className={styles.faq} />

      {/* Privacy. The "04 · Sponsor Us CTA" language in the "04 · Subscribe CTA"
          maroon: scrawl, headline, two lists of slot pills, then a footer-style
          row: the opt-out control on the left, questions on the right. */}
      <section className={styles.privacy} aria-labelledby="privacy-heading">
        <div className={`container ${styles.privacyInner}`}>
          <div className={styles.privacyHead} data-reveal>
            <p className={styles.privacyScrawl}>{privacyNote.scribble}</p>
            <h2 id="privacy-heading" className={styles.privacyTitle}>{privacyNote.title}</h2>
            <p className={styles.privacyBody}>{privacyNote.body}</p>
          </div>
          <div className={styles.ledger} data-reveal>
            {ledger.map((group) => (
              <div key={group.kind} className={styles.ledgerGroup}>
                <h3 className={styles.ledgerLabel}>{group.label}</h3>
                <ul className={styles.pills} data-kind={group.kind}>
                  {group.items.map((item) => (
                    <li key={item} className={styles.pill}>
                      <Icon name={group.icon} size={14} className={styles.pillIcon} />
                      {item}
                    </li>
                  ))}
                </ul>
                {group.kind === 'never' && <p className={styles.hostNote}>{privacyNote.host}</p>}
              </div>
            ))}
          </div>
          <div className={styles.privacyFoot} data-reveal>
            <div className={styles.footCol}>
              <h3 className={styles.footLabel}>{privacyNote.optOut.label}</h3>
              <TrackingOptOut copy={privacyNote.optOut} />
            </div>
            <div className={`${styles.footCol} ${styles.support}`}>
              <h3 className={styles.footLabel}>{privacyNote.support.label}</h3>
              <a className={styles.footLink} href={`mailto:${contactEmail}`}>{contactEmail}</a>
              <p className={styles.footText}>
                <a className={styles.footLink} href={`mailto:${privacyNote.supportEmail}`}>{privacyNote.supportEmail}</a> {privacyNote.support.supportNote}
              </p>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
