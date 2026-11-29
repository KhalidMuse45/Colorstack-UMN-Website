import type { Ref } from 'react';
import Image from 'next/image';
import { ASSETS_BASE } from '@/lib/image';
import af from './ApplyForm.module.css';

type Props = {
  /** Mono term on the right of the brand row ("SPRING 2027", "ALWAYS OPEN"). Omit to hide it. */
  term?: string;
  title: string;
  description: string;
  titleId?: string;
  /** Pass a ref to make the title programmatically focusable (tabIndex -1). */
  titleRef?: Ref<HTMLHeadingElement>;
};

/**
 * The note header shared by every /apply card panel: brand row with the logo
 * mark, an optional mono term, the title, and the description.
 */
export default function NoteHeader({ term, title, description, titleId, titleRef }: Props) {
  return (
    <header>
      <div className={af.brandRow}>
        <p className={af.brand}>
          <Image className={af.brandMark} src={`${ASSETS_BASE}/images/colorstack-umn-mark-192.webp`} alt="" width={28} height={28} />
          <span className={af.brandName}>ColorStack</span>
          <span className={af.brandUmn}>UMN</span>
        </p>
        {term && <span className={af.term}>{term}</span>}
      </div>
      <h3 className={af.noteTitle} id={titleId} ref={titleRef} tabIndex={titleRef ? -1 : undefined}>{title}</h3>
      <p className={af.noteDesc}>{description}</p>
    </header>
  );
}
