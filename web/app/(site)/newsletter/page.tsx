import type { Metadata } from 'next';
import Link from 'next/link';
import Arrow from '@/components/ui/Arrow';
import Faq from '@/components/ui/Faq';
import ConfirmBanner from '@/components/newsletter/ConfirmBanner';
import IssueList from '@/components/newsletter/IssueList';
import SubscribeForm from '@/components/newsletter/SubscribeForm';
import n from '@/components/notes/notes.module.css';
import { APPLY_PATH } from '@/content/apply';
import {
  NEWSLETTER_ISSUES_PATH,
  latestIssue,
  newsletterFaq as faq,
  newsletterIssues,
  newsletterMasthead as mast,
  newsletterMeta,
} from '@/content/newsletter';
import styles from './page.module.css';

export const metadata: Metadata = {
  title: newsletterMeta.title,
  description: newsletterMeta.description,
};

/**
 * Chapter Notes, the chapter's monthly newsletter. A newspaper nameplate,
 * then the pitch beside the subscribe note (the /apply sticky-note stack),
 * then the latest issue on the cream band and the shared FAQ. The
 * confirmation email links here with #confirm=<token>; ConfirmBanner asks
 * before it subscribes anyone.
 */
export default function NewsletterPage() {
  const latest = newsletterIssues[0];

  return (
    <main id="main-content">
      <section className={styles.masthead} aria-labelledby="newsletter-heading">
        <div className="container">
          <ConfirmBanner />

          <header className={styles.nameplate}>
            <p className={styles.imprint}>
              <span>{mast.imprint}</span>
              {latest && <span className={styles.imprintDate}>{mast.latestLabel} · {latest.date}</span>}
            </p>
            <h1 id="newsletter-heading" className={styles.title}>{mast.title}</h1>
          </header>

          <div className={styles.columns}>
            <div className={styles.intro}>
              <p className={styles.lede}>{mast.lede}</p>
              <p className={styles.body}>{mast.body}</p>
            </div>

            <div className={styles.details}>
              <p className={styles.insideLabel}>{mast.insideLabel}</p>
              <ol className={styles.perks}>
                {mast.perks.map((perk, i) => <li key={perk}><span>0{i + 1}</span>{perk}</li>)}
              </ol>
              <div className={styles.cross}>
                <p className={styles.crossLabel}>{mast.cross.label}</p>
                <Link className={styles.crossLink} href={`${APPLY_PATH}#join`}>
                  {mast.cross.link} <Arrow direction="right" className={styles.crossArrow} />
                </Link>
                <p className={styles.crossHint}>{mast.cross.hint}</p>
              </div>
            </div>

            <div className={styles.formCol} id="subscribe">
              <div className={`${n.stack} ${styles.stack}`}>
                <span className={`${n.sheet} ${n.maroon} ${styles.sheet}`} aria-hidden="true" />
                <div className={`${n.note} ${styles.note}`}>
                  <span className={n.tape} aria-hidden="true" />
                  <SubscribeForm />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {latest && (
        <section className={styles.latestBand} aria-labelledby="latest-heading">
          <div className={`container ${styles.latest}`}>
            <div className={styles.latestHead} data-reveal>
              <p className="eyebrow">{latestIssue.eyebrow}</p>
              <h2 id="latest-heading" className={styles.latestTitle}>{latestIssue.title}</h2>
              <p className={styles.latestBody}>{latestIssue.body}</p>
              <Link className={styles.allLink} href={NEWSLETTER_ISSUES_PATH}>
                {latestIssue.all} <Arrow direction="right" className={styles.crossArrow} />
              </Link>
            </div>
            <div data-reveal>
              <IssueList issues={[latest]} readLabel={latestIssue.read} headingLevel="h3" />
            </div>
          </div>
        </section>
      )}

      <Faq eyebrow={faq.eyebrow} title={faq.title} scribble={faq.scribble} items={faq.items} headingId="newsletter-faq-heading" className={styles.faq} />
    </main>
  );
}
