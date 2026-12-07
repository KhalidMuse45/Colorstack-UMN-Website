'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import Icon from '@/components/ui/Icon';
import { toggleExclusive } from '@/components/ui/glideDetails';
import ApplyForm from './ApplyForm';
import InternClosed from './InternClosed';
import InternForm from './InternForm';
import { INTERN_OPEN, applyFields, applyForm, internClosedHero, internHero, internRoles, internSubmittedHero, joinHero, joinHeroClosedCross, joinedFromOptions } from '@/content/apply';
import { channels, contact } from '@/content/landing';
import { track } from '@/lib/tracking';
import ac from './ApplyCard.module.css';

type TabId = 'intern' | 'join';

const instagram = channels.find((c) => c.label === 'Instagram')?.href ?? '/';
const DEFAULT_TAB: TabId = 'intern';
/** Tab order, left to right: Join the community first, then the Intern tab. */
const TAB_IDS: TabId[] = ['join', 'intern'];
/** The Join tab's left column. While intern applications are closed, its cross-link points at the Intern tab's subscribe note. */
const joinLeft = INTERN_OPEN ? joinHero : { ...joinHero, ...joinHeroClosedCross };

/** Which tab a hash opens. Legacy #apply-general opens the Join tab. */
function tabForHash(hash: string): TabId {
  if (hash === '#join' || hash === '#apply-general') return 'join';
  if (hash === '#intern') return 'intern';
  return DEFAULT_TAB;
}

/**
 * The /apply hero card: a paper note with two folder tabs (Join the
 * community, Intern application), the left column that swaps with the tab,
 * and the deep-link hash sync. Both panels stay mounted so typed input
 * survives switching tabs. While INTERN_OPEN is false the Intern tab stays,
 * badged CLOSED: its panel is the Chapter Notes subscribe note
 * (InternClosed) and its left column says applications are closed.
 */
export default function ApplyCard() {
  // The server can't see the hash, so the first render always uses the
  // default tab (keeps hydration in sync). The layout effect below applies a
  // deep link before the browser paints, so the wrong tab never flashes.
  const [tab, setTab] = useState<TabId>(DEFAULT_TAB);
  const [internSent, setInternSent] = useState(false);
  const [impact, setImpact] = useState(false);
  // Bumped to bring the note into view. The scroll runs in a layout effect,
  // after the tab swap has committed: on stacked layouts the left column above
  // the note changes height with the tab, so scrolling first lands off target.
  const [scrollRequest, setScrollRequest] = useState(0);
  const noteRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Record<TabId, HTMLButtonElement | null>>({ intern: null, join: null });

  useLayoutEffect(() => {
    setTab(tabForHash(window.location.hash));
  }, []);

  useLayoutEffect(() => {
    if (scrollRequest) noteRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [scrollRequest]);

  // One view event per page load, owned by the card so both forms share it.
  useEffect(() => {
    track('view');
  }, []);

  useEffect(() => {
    const onHash = () => {
      setTab(tabForHash(window.location.hash));
      // A hash without a matching element (the section CTA below the hero)
      // should bring the card into view instead.
      const el = document.getElementById(window.location.hash.slice(1));
      if (!el) setScrollRequest((n) => n + 1);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const switchTab = useCallback((next: TabId, moveFocus: boolean) => {
    setTab(next);
    history.replaceState(null, '', `#${next}`);
    if (moveFocus) {
      const stacked = window.matchMedia('(max-width: 1099px)').matches;
      tabRefs.current[next]?.focus({ preventScroll: stacked });
      if (stacked) setScrollRequest((n) => n + 1);
    }
  }, []);

  function onTablistKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    let index = TAB_IDS.indexOf(tab);
    if (event.key === 'ArrowRight') index = (index + 1) % TAB_IDS.length;
    else if (event.key === 'ArrowLeft') index = (index - 1 + TAB_IDS.length) % TAB_IDS.length;
    else if (event.key === 'Home') index = 0;
    else if (event.key === 'End') index = TAB_IDS.length - 1;
    else return;
    event.preventDefault();
    switchTab(TAB_IDS[index], true);
  }

  const crossTarget: TabId = internSent ? 'join' : tab === 'intern' ? 'join' : 'intern';
  const badge = !INTERN_OPEN ? 'CLOSED' : internSent ? 'SENT' : 'OPEN';
  const internClosed = !INTERN_OPEN && tab === 'intern';

  return (
    <section className={ac.hero} id="apply-card" aria-label="Apply or join">
      <div className={`container ${ac.heroGrid}`}>
        {/* Closed, the short left column centers on the note (pen.dev); otherwise it hangs from the top. */}
        <div className={`${ac.left} ${internClosed ? ac.leftCentered : ''}`}>
          {internClosed ? (
            <div key="closed" className={ac.leftInner}>
              <h1 className={ac.heading}>{internClosedHero.heading[0]}<br />{internClosedHero.heading[1]}</h1>
              <p className={`${ac.body} ${ac.bodyEnd}`}>{internClosedHero.body}</p>
            </div>
          ) : internSent ? (
            <div key="submitted" className={ac.leftInner}>
              <p className={ac.leftEyebrow}>{internSubmittedHero.eyebrow}</p>
              <h1 className={ac.heading}>{internSubmittedHero.heading[0]}<br />{internSubmittedHero.heading[1]}</h1>
              <p className={ac.body}>{internSubmittedHero.body}</p>
              <CrossLink
                label={internSubmittedHero.crossLabel}
                link={internSubmittedHero.crossLink}
                hint={internSubmittedHero.crossHint}
                onClick={() => switchTab('join', true)}
              />
            </div>
          ) : tab === 'intern' ? (
            <div key="intern" className={ac.leftInner}>
              <h1 className={ac.heading}>{internHero.heading[0]}<br />{internHero.heading[1]}</h1>
              <p className={ac.body}>{internHero.body}</p>
              <p className={ac.listLabel}>{internHero.listLabel}</p>
              <div className={ac.roles}>
                {internRoles.map((role, i) => (
                  <details key={role.id} className={ac.role}>
                    <summary onClick={toggleExclusive}>
                      <span className={ac.roleNum}>{String(i + 1).padStart(2, '0')}</span>
                      <span className={ac.roleInfo}>
                        <span className={ac.roleTitleRow}>
                          <span className={ac.roleTitle}>{role.title}</span>
                          <span className={ac.roleToggle}>
                            <span className={ac.seeLabel}>See details</span>
                            <span className={ac.hideLabel}>Hide details</span>
                            <Icon name="chevron-down" size={14} className={ac.chev} />
                          </span>
                        </span>
                        <span className={ac.roleLine}>{role.line}</span>
                      </span>
                    </summary>
                    <div className={ac.roleBody}>
                      <div className={ac.roleBodyInner}>
                        <div>
                          <p className={ac.roleFactLabel}>WHAT YOU&apos;D DO</p>
                          <p className={ac.roleWhat}>{role.what}</p>
                        </div>
                        <div className={ac.roleFacts}>
                          <div className={ac.roleFact}>
                            <p className={ac.roleFactLabel}>HOURS PER WEEK</p>
                            <p className={ac.roleFactValue}>{role.hours}</p>
                          </div>
                          <div className={ac.roleFact}>
                            <p className={ac.roleFactLabel}>YOU&apos;D WORK WITH</p>
                            <p className={ac.roleFactValue}>{role.withWhom}</p>
                          </div>
                        </div>
                      </div>
                    </div>
                  </details>
                ))}
              </div>
              <CrossLink
                label={internHero.crossLabel}
                link={internHero.crossLink}
                hint={internHero.crossHint}
                onClick={() => switchTab(crossTarget, true)}
              />
            </div>
          ) : (
            <div key="join" className={ac.leftInner}>
              <h1 className={ac.heading}>{joinLeft.heading[0]}<br />{joinLeft.heading[1]}</h1>
              <p className={ac.body}>{joinLeft.body}</p>
              <CrossLink
                label={joinLeft.crossLabel}
                link={joinLeft.crossLink}
                hint={joinLeft.crossHint}
                onClick={() => switchTab(crossTarget, true)}
              />
            </div>
          )}
        </div>

        <div className={ac.noteStack}>
          <span className={ac.sheet} aria-hidden="true" />
          <div
            className={`${ac.note} ${impact ? ac.impact : ''}`}
            ref={noteRef}
            onAnimationEnd={() => setImpact(false)}
          >
            {/* The tabs live inside the note (as in the design) so they share its tilt. */}
            <div className={ac.tabs} role="tablist" aria-label="Choose a form" onKeyDown={onTablistKeyDown}>
              <button
                id="tab-join"
                role="tab"
                type="button"
                aria-controls="panel-join"
                aria-selected={tab === 'join'}
                tabIndex={tab === 'join' ? 0 : -1}
                className={`${ac.tab} ${tab === 'join' ? ac.active : ''}`}
                onClick={() => switchTab('join', false)}
                ref={(el) => { tabRefs.current.join = el; }}
              >
                <Icon name="users" size={16} className={ac.tabIcon} />
                <span className={ac.tabLabel}>Join the community</span>
              </button>
              <button
                id="tab-intern"
                role="tab"
                type="button"
                aria-controls="panel-intern"
                aria-selected={tab === 'intern'}
                tabIndex={tab === 'intern' ? 0 : -1}
                className={`${ac.tab} ${tab === 'intern' ? ac.active : ''}`}
                onClick={() => switchTab('intern', false)}
                ref={(el) => { tabRefs.current.intern = el; }}
              >
                <Icon name="briefcase" size={16} className={ac.tabIcon} />
                <span className={ac.tabLabel}>Intern application</span>
                <span className={ac.badge} aria-label={badge === 'OPEN' ? 'open' : badge === 'SENT' ? 'application sent' : 'closed'}>{badge}</span>
              </button>
            </div>
            <div className={ac.panel} id="panel-intern" role="tabpanel" aria-labelledby="tab-intern" hidden={tab !== 'intern'}>
              {INTERN_OPEN ? (
                <InternForm
                  instagram={instagram}
                  onSent={() => setInternSent(true)}
                  onStamp={() => setImpact(true)}
                />
              ) : (
                <InternClosed onJoin={() => switchTab('join', true)} />
              )}
            </div>
            <div className={ac.panel} id="panel-join" role="tabpanel" aria-labelledby="tab-join" hidden={tab !== 'join'}>
              <ApplyForm
                fields={applyFields}
                copy={applyForm}
                instagram={instagram}
                contactEmail={contact.email}
                joinedFrom={joinedFromOptions.applyPage}
              />
            </div>
          </div>
        </div>

        <p className={ac.caption}>{(internSent || tab === 'intern' ? internHero : joinHero).caption}</p>
      </div>
    </section>
  );
}

function CrossLink({ label, link, hint, onClick }: { label: string; link: string; hint: string; onClick: () => void }) {
  return (
    <div className={ac.cross}>
      <span className={ac.crossLabel}>{label}</span>
      <button className={ac.crossLink} type="button" onClick={onClick}>
        {link} <Icon name="arrow-right" size={16} className={ac.crossArrow} />
      </button>
      <span className={ac.crossHint}>{hint}</span>
    </div>
  );
}
