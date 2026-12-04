import Arrow from '@/components/ui/Arrow';
import type { NewsletterIssue } from '@/content/newsletter';
import s from './IssueList.module.css';

type Props = {
  issues: NewsletterIssue[];
  /** The "Read the issue" cue at the end of each row. */
  readLabel: string;
  /** h3 under a section's h2 (/newsletter), h2 under the page's h1 (/newsletter/issues). */
  headingLevel?: 'h2' | 'h3';
};

/**
 * Chapter Notes issues as ruled rows: the month in mono, the title, the
 * summary, and a read cue. The title's link stretches over the whole row, so
 * the row is one hit target with one accessible name (the title).
 *
 * Issues are static pages under public/newsletter/issues/, not Next routes,
 * so the links are plain <a> tags to `href` with its trailing slash.
 */
export default function IssueList({ issues, readLabel, headingLevel: Heading = 'h3' }: Props) {
  return (
    <ol className={s.list}>
      {issues.map((issue) => (
        <li key={issue.slug} className={s.item}>
          <time className={s.date} dateTime={issue.slug}>{issue.date}</time>
          <div className={s.copy}>
            <Heading className={s.title}>
              <a className={s.link} href={issue.href}>{issue.title}</a>
            </Heading>
            <p className={s.summary}>{issue.summary}</p>
          </div>
          <span className={s.read} aria-hidden="true">{readLabel} <Arrow direction="right" className={s.arrow} /></span>
        </li>
      ))}
    </ol>
  );
}
