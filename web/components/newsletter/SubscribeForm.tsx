import Image from 'next/image';
import { subscribeForm as copy } from '@/content/newsletter';
import { ASSETS_BASE } from '@/lib/image';
import n from '@/components/notes/notes.module.css';
import af from '@/components/apply/ApplyForm.module.css';
import SubscribeFields from './SubscribeFields';
import s from './SubscribeForm.module.css';

/** The email input's id. The confirm banner focuses it for a fresh link. */
export const SUBSCRIBE_EMAIL_ID = 'newsletter-email';

/**
 * The Chapter Notes subscribe note on /newsletter: the brand row and term,
 * the title, the shared subscribe form (SubscribeFields, which owns the
 * field, the post and the confirmation), and the scrawl sign-off.
 */
export default function SubscribeForm() {
  return (
    <div className={s.root}>
      <header className={s.head}>
        <div className={af.brandRow}>
          <p className={af.brand}>
            <Image className={af.brandMark} src={`${ASSETS_BASE}/images/colorstack-umn-mark-192.webp`} alt="" width={28} height={28} />
            <span className={af.brandName}>ColorStack</span>
            <span className={af.brandUmn}>UMN</span>
          </p>
          <span className={af.term}>{copy.term}</span>
        </div>
        <h2 className={s.title} id="subscribe-title">{copy.title}</h2>
        <p className={s.description}>{copy.description}</p>
      </header>

      <SubscribeFields inputId={SUBSCRIBE_EMAIL_ID} labelledBy="subscribe-title" />

      <p className={`${n.scrawl} ${s.sign}`}>{copy.sign}</p>
    </div>
  );
}
