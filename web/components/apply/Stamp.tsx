import Icon, { type IconName } from '@/components/ui/Icon';
import af from './ApplyForm.module.css';

type Props = {
  /** Places the stamp on its note (`af.formStamp`, `af.confStamp`, or a panel's own class). */
  className: string;
  icon: IconName;
  /** The stamped word, "RECEIVED" or "CLOSED". */
  big: string;
  /** The small mono line under it: a date or a term. */
  small: string;
  /** Keeps the stamp out of the accessibility tree when the page already says the same thing. */
  hidden?: boolean;
};

/**
 * The rubber stamp on the /apply paper note: a 2 px maroon frame, tilted,
 * an icon and a word over a small mono line (styles in ApplyForm.module.css).
 * RECEIVED with the submit date on the intern form, CLOSED with the term
 * while intern applications are closed.
 */
export default function Stamp({ className, icon, big, small, hidden }: Props) {
  return (
    <span className={`${af.stampWrap} ${className}`} aria-hidden={hidden ? true : undefined}>
      <span className={af.stamp}>
        <span className={af.stampRow}>
          <Icon name={icon} size={16} style={{ strokeWidth: 2.4 }} />
          <span className={af.stampBig}>{big}</span>
        </span>
        <span className={af.stampDate}>{small}</span>
      </span>
    </span>
  );
}
