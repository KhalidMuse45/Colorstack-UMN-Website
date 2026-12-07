import Icon from '@/components/ui/Icon';
import SubscribeFields from '@/components/newsletter/SubscribeFields';
import { internClosed as copy } from '@/content/apply';
import NoteHeader from './NoteHeader';
import Stamp from './Stamp';
import af from './ApplyForm.module.css';
import ic from './InternClosed.module.css';

/**
 * The Intern tab while INTERN_OPEN is false (pen.dev "apply — Intern
 * Applications Closed", the paper note): a CLOSED stamp, a Chapter Notes
 * subscribe form so people hear when roles reopen, what subscribers get, and
 * the way over to the Join tab. The stamp is hidden from assistive tech: the
 * tab badge and the page heading already say "closed".
 */
export default function InternClosed({ onJoin }: { onJoin: () => void }) {
  return (
    <div className={ic.root}>
      <Stamp className={ic.stamp} icon="lock" big={copy.stamp.big} small={copy.stamp.small} hidden />
      <NoteHeader title={copy.title} description={copy.description} titleId="intern-closed-title" />

      <section className={ic.section} aria-labelledby="intern-closed-loop">
        <div className={af.sectionLabel}>
          <span className={af.sectionNo}>01</span>
          <span id="intern-closed-loop" className={af.sectionLabelText}>{copy.section}</span>
          <span className={af.sectionRule} aria-hidden="true" />
        </div>
        <SubscribeFields inputId="intern-closed-email" labelledBy="intern-closed-title" label={copy.emailLabel} requiredMark />
        <p className={ic.caption}>{copy.caption}</p>
        <ul className={ic.perks} aria-label={copy.perksLabel}>
          {copy.perks.map((perk, i) => (
            <li key={perk} className={ic.perk}>
              <span className={ic.perkNo} aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
              {perk}
            </li>
          ))}
        </ul>
      </section>

      <div className={ic.foot}>
        <p className={ic.footHint}>{copy.footHint}</p>
        <button type="button" className={ic.footLink} onClick={onJoin}>
          {copy.footLink} <Icon name="arrow-right" size={16} className={ic.footArrow} />
        </button>
      </div>
    </div>
  );
}
