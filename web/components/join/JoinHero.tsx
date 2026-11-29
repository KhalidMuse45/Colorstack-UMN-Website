'use client';

import Link from 'next/link';
import { useState } from 'react';
import ResponsiveImage from '@/components/ui/ResponsiveImage';
import Icon from '@/components/ui/Icon';
import ApplyForm from '@/components/apply/ApplyForm';
import { applyFields, applyForm, joinedFromOptions } from '@/content/apply';
import { joinHero as hero, joinSuccess as done } from '@/content/join';
import n from '@/components/notes/notes.module.css';
import styles from './JoinHero.module.css';

type Photo = { src: string; alt: string; width: number; height: number };

/**
 * 01 · Join Hero. Pencil frames "Join Form · A — Pull Up a Chair" (the form)
 * and "join-form.html — Submitted" (the confirmation). The note holds the
 * membership application, the same ApplyForm as the Join tab on /apply,
 * posting to /api/join with joinedFrom 'Join page'.
 *
 * ApplyForm owns the submit, the confirmation, the focus move and the
 * confetti. This hero only swaps its left column to the submitted copy when
 * the form reports success. The note element stays the same across the swap,
 * so ApplyForm never remounts and keeps its state.
 */
export default function JoinHero({ photo, email, instagram }: { photo: Photo; email: string; instagram: string }) {
  const [submitted, setSubmitted] = useState(false);

  return (
    <section className={styles.hero} id="join" aria-labelledby="join-heading">
      <div className={styles.photo} aria-hidden="true">
        <ResponsiveImage src={photo.src} alt="" width={photo.width} height={photo.height} sizes="100vw" priority />
      </div>
      <div className={styles.scrim} aria-hidden="true" />

      <header className={styles.nav}>
        <Link href="/" className={styles.brand} aria-label="ColorStack UMN, home">ColorStack <span>UMN</span></Link>
        <Link href="/" className={styles.back}><Icon name="arrow-left" size={16} />{hero.back}</Link>
      </header>

      <div className={styles.inner}>
        <div className={styles.copy}>
          <p className={styles.eyebrow}>{submitted ? done.eyebrow : hero.eyebrow}</p>
          <h1 id="join-heading" className={styles.heading}>{submitted ? done.headline : hero.headline}</h1>
          <p className={styles.body}>{submitted ? done.body : hero.body}</p>
          <ol className={styles.perks}>
            {hero.perks.map((perk, i) => <li key={perk}><span>0{i + 1}</span>{perk}</li>)}
          </ol>
        </div>

        <div className={`${n.stack} ${styles.stack} ${submitted ? styles.stackDone : ''}`}>
          <span className={`${n.sheet} ${n.maroon} ${styles.sheet}`} aria-hidden="true" />
          <div className={`${n.note} ${styles.note} ${submitted ? styles.doneNote : ''}`}>
            <span className={n.tape} aria-hidden="true" />
            <ApplyForm
              fields={applyFields}
              copy={applyForm}
              instagram={instagram}
              contactEmail={email}
              joinedFrom={joinedFromOptions.joinPage}
              onSuccess={() => setSubmitted(true)}
            />
          </div>
        </div>
      </div>

      <p className={styles.caption}>{hero.caption}</p>
    </section>
  );
}
