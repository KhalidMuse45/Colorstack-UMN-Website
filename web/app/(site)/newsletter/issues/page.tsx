import type { Metadata } from 'next';
import Link from 'next/link';
import Arrow from '@/components/ui/Arrow';
import Icon from '@/components/ui/Icon';
import IssueList from '@/components/newsletter/IssueList';
import { NEWSLETTER_PATH, issuesArchive as copy, issuesMeta, newsletterIssues } from '@/content/newsletter';
import styles from './page.module.css';

export const metadata: Metadata = {
  title: issuesMeta.title,
  description: issuesMeta.description,
};

/**
 * /newsletter/issues: every Chapter Notes issue, newest first, from
 * `newsletterIssues` in content/newsletter.ts. Each issue is a static page
 * under public/newsletter/issues/<slug>/, so this route only lists them.
 * Signs off with a cream band that sends readers to the subscribe note.
 */
export default function NewsletterIssuesPage() {
  return (
    <main id="main-content">
      <section className={`container ${styles.archive}`} aria-labelledby="issues-heading">
        <Link className={styles.back} href={NEWSLETTER_PATH}>
          <Icon name="arrow-left" size={16} className={styles.backArrow} />{copy.back}
        </Link>

        <header className={styles.nameplate}>
          <p className={styles.imprint}>
            <span>{copy.imprint}</span>
            <span className={styles.count}>{copy.count(newsletterIssues.length)}</span>
          </p>
          <h1 id="issues-heading" className={styles.title}>{copy.title}</h1>
          <p className={styles.body}>{copy.body}</p>
        </header>

        <IssueList issues={newsletterIssues} readLabel={copy.read} headingLevel="h2" />
      </section>

      <section className={styles.ctaBand} aria-labelledby="issues-cta-heading">
        <div className={`container ${styles.cta}`}>
          <div>
            <h2 id="issues-cta-heading" className={styles.ctaTitle}>{copy.cta.title}</h2>
            <p className={styles.ctaBody}>{copy.cta.body}</p>
          </div>
          <Link className={styles.ctaLink} href={`${NEWSLETTER_PATH}#subscribe`}>
            {copy.cta.link} <Arrow direction="right" className={styles.ctaArrow} />
          </Link>
        </div>
      </section>
    </main>
  );
}
