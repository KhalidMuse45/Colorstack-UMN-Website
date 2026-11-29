import Image from 'next/image';
import Link from 'next/link';
import { primaryNav, footerNav, socialNav, contactEmail } from '@/lib/nav';
import { ASSETS_BASE } from '@/lib/image';
import CopyEmail from './CopyEmail';
import styles from './Footer.module.css';

/**
 * The pen.dev main-page footer ("Footer", LvXrp): a brand block, three link
 * columns from lib/nav, a hairline, then the legal line and the wordmark.
 * Shared by every page: the (site) layout renders it, and /join-form, which
 * sits outside that layout for its photo-hero nav, renders it directly.
 *
 * The legal line is the wording docs/02 specifies, including the "not
 * affiliated" disclaimer. It is a statement about the chapter's relationship
 * to the University and it was given to us, not inferred.
 */
export default function Footer() {
  return (
    <footer className={styles.footer}>
      <div className="container">
        <div className={styles.top}>
          <div className={styles.brand}>
            {/* FIX-2 §4 kept the chapter mark in the nav only. The pen.dev
                footer brand block brings it back here on request; it is the
                same asset and size class the nav uses, decorative beside the
                name, so there is still one mark and one source for it. */}
            <p className={styles.brandRow}>
              <Image src={`${ASSETS_BASE}/images/colorstack-umn-mark-192.webp`} alt="" width={28} height={28} />
              <span>ColorStack UMN</span>
            </p>
            <p className={styles.blurb}>A home for Black and Latinx computer science students at the University of Minnesota.</p>
          </div>

          <nav className={styles.col} aria-label="Sitemap">
            <p className={styles.heading}>The site</p>
            {primaryNav.map((i) => (
              <Link key={i.href} href={i.href}>
                {i.label}
              </Link>
            ))}
          </nav>

          <nav className={styles.col} aria-label="More">
            <p className={styles.heading}>More</p>
            {footerNav.map((i) => (
              <Link key={i.href} href={i.href}>
                {i.label}
              </Link>
            ))}
          </nav>

          <div className={styles.col}>
            <p className={styles.heading}>Reach us</p>
            <CopyEmail email={contactEmail} />
            {socialNav.map((s) => (
              <a key={s.href} href={s.href} target="_blank" rel="noopener">
                {s.label}
              </a>
            ))}
          </div>
        </div>

        <div className={styles.foot}>
          <p className={styles.legal}>
            {'©'} 2026 ColorStack UMN {'·'} Not affiliated with the University of Minnesota
          </p>
          <span className={styles.wordmark} aria-hidden="true">ColorStack UMN</span>
        </div>
      </div>
    </footer>
  );
}
