import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocale } from '../../Context/LocaleContext.jsx';
import { lockBodyScroll } from '../../utils/bodyScrollLock.js';
import { BCP47_BY_LOCALE } from '../../utils/locale.js';
import { daysInMonth, leadingBlankDays, monthName } from '../../utils/reflectionMonth.js';
import './MonthlyStory.css';

const SWIPE_MIN_PX = 40;
const VERTICAL_DRAG_PX = 12;
const BACK_ZONE = 0.3;
/** Inside the scrolling letter, only taps on the outer edges navigate. */
const LETTER_EDGE = 0.15;
/** How long the bridge lingers once the reflection arrives. */
const BRIDGE_ADVANCE_MS = 900;

const capitalize = (text) => text.charAt(0).toLocaleUpperCase() + text.slice(1);
const plural = (count) => (count === 1 ? 'one' : 'other');
const formatCount = (count, locale) =>
  count.toLocaleString(BCP47_BY_LOCALE[locale], { useGrouping: 'always' });

const Cover = ({ month }) => {
  const { t, locale } = useLocale();
  return (
    <div className="monthly-story__slide monthly-story__cover">
      <span className="monthly-story__shape monthly-story__shape--a" />
      <span className="monthly-story__shape monthly-story__shape--b" />
      <span className="monthly-story__shape monthly-story__shape--c" />
      <p className="monthly-story__kicker">{t('monthlyStory.kicker')}</p>
      <h2 className="monthly-story__cover-title">
        <em>{t('monthlyStory.coverYour')}</em>
        {capitalize(monthName(month, locale))}
      </h2>
      <p className="monthly-story__cover-lead">{t('monthlyStory.coverLead')}</p>
      <span className="monthly-story__grow" />
      <p className="monthly-story__tap">{t('monthlyStory.tapToStart')}</p>
    </div>
  );
};

const comparisonLine = (count, t, previousMonth) => {
  const { entryCount, previousMonthCount } = count;
  if (!previousMonthCount) return null;
  const diff = entryCount - previousMonthCount;
  if (diff > 0) return t('monthlyStory.vsMore', { count: diff, month: previousMonth });
  if (diff < 0) return t('monthlyStory.vsFewer', { count: -diff, month: previousMonth });
  return t('monthlyStory.vsSame', { month: previousMonth });
};

const Count = ({ month, count }) => {
  const { t, locale } = useLocale();
  const written = new Set(count.daysWritten);
  const comparison = comparisonLine(count, t, monthName(month, locale, -1));
  return (
    <div className="monthly-story__slide monthly-story__count">
      <p className="monthly-story__kicker">{t('monthlyStory.countKicker')}</p>
      <p className="monthly-story__huge">{formatCount(count.entryCount, locale)}</p>
      <p className="monthly-story__lead">{t(`monthlyStory.countLead.${plural(count.entryCount)}`)}</p>
      <div className="monthly-story__calendar" aria-label={t('monthlyStory.calendarLabel')}>
        {t('monthlyStory.weekdays').split(',').map((weekday, i) => (
          <b key={`w${i}`} aria-hidden="true">{weekday}</b>
        ))}
        {Array.from({ length: leadingBlankDays(month) }, (_, i) => (
          <span key={`b${i}`} className="monthly-story__day monthly-story__day--blank" />
        ))}
        {Array.from({ length: daysInMonth(month) }, (_, i) => i + 1).map((day) => (
          <span
            key={day}
            className={`monthly-story__day${written.has(day) ? ' monthly-story__day--written' : ''}`}
          >
            {day}
          </span>
        ))}
      </div>
      {comparison && (
        <span>
          <span className="monthly-story__pill">{comparison}</span>
        </span>
      )}
      <span className="monthly-story__grow" />
      {count.longestGap > 0 && (
        <p className="monthly-story__foot">
          {t(`monthlyStory.gap.${plural(count.longestGap)}`, { count: count.longestGap })}
        </p>
      )}
    </div>
  );
};

const Bridge = ({ status }) => {
  const { t } = useLocale();
  const lead = {
    pending: 'monthlyStory.bridgeWaiting',
    ready: 'monthlyStory.bridgeReady',
    failed: 'monthlyStory.bridgeFailed',
  }[status];
  return (
    <div className="monthly-story__slide monthly-story__bridge">
      <div className="monthly-story__rings" aria-hidden="true"><i /><i /><i /></div>
      <h2 className="monthly-story__bridge-title">{t('monthlyStory.bridgeTitle')}</h2>
      <p className="monthly-story__bridge-lead">{t(lead)}</p>
      <div
        className={`monthly-story__dots${status === 'pending' ? ' monthly-story__dots--wait' : ''}`}
        aria-hidden="true"
      >
        <i /><i /><i />
      </div>
    </div>
  );
};

const Pattern = ({ pattern, index, total, entryCount }) => {
  const { t } = useLocale();
  const on = new Set(pattern.entryPositions);
  const countLabel = t('monthlyStory.patternEntries', { count: pattern.entryCount, total: entryCount });
  return (
    <div className="monthly-story__slide monthly-story__pattern">
      <p className="monthly-story__kicker">{t('monthlyStory.patternKicker')}</p>
      <p className="monthly-story__pattern-index">
        {t('monthlyStory.patternIndex', { index: index + 1, total })}
      </p>
      <h2 className="monthly-story__pattern-title">{pattern.title}</h2>
      <p className="monthly-story__pattern-detail">{pattern.detail}</p>
      <span className="monthly-story__grow" />
      <div className="monthly-story__strip">
        <div
          className="monthly-story__strip-row"
          style={{ gridTemplateColumns: `repeat(${entryCount}, 1fr)` }}
          aria-label={countLabel}
        >
          {Array.from({ length: entryCount }, (_, i) => (
            <i key={i} className={on.has(i) ? 'monthly-story__strip-dot--on' : undefined} />
          ))}
        </div>
        <span aria-hidden="true">{countLabel}</span>
      </div>
    </div>
  );
};

/** The full reflection as a letter: the one slide that scrolls. */
const Letter = ({ reflection }) => {
  const { t } = useLocale();
  const paragraphs = [reflection.opening, ...reflection.body.split(/\n\s*\n/)];
  return (
    <div className="monthly-story__slide monthly-story__letter">
      <p className="monthly-story__kicker">{t('monthlyStory.letterKicker')}</p>
      <div className="monthly-story__letter-body">
        {paragraphs.map((paragraph, i) => (
          <p key={i}>{paragraph}</p>
        ))}
      </div>
      <p className="monthly-story__letter-hint">{t('monthlyStory.letterHint')}</p>
    </div>
  );
};

const End = ({ month, onReplay, onOpenPage }) => {
  const { t, locale } = useLocale();
  return (
    <div className="monthly-story__slide monthly-story__end">
      <span className="monthly-story__shape monthly-story__shape--end" />
      <p className="monthly-story__kicker">
        {t('monthlyStory.endKicker', { month: monthName(month, locale, 1) })}
      </p>
      <h2 className="monthly-story__end-title">
        {t('monthlyStory.endTitle', { month: monthName(month, locale) })}
      </h2>
      <span className="monthly-story__grow" />
      <div className="monthly-story__end-actions">
        {onOpenPage && (
          <button type="button" className="monthly-story__button" onClick={onOpenPage}>
            {t('monthlyStory.openPage')}
          </button>
        )}
        <button
          type="button"
          className="monthly-story__button monthly-story__button--ghost"
          onClick={onReplay}
        >
          {t('monthlyStory.replay')}
        </button>
      </div>
    </div>
  );
};

/**
 * Tap-and-swipe story for one month. Slides are built as a list so slides
 * without data can be left out.
 *
 * `reflectionStatus` is 'none' when no reflection is coming (no bridge),
 * 'pending' while it is being written (the bridge holds the story), then
 * 'ready' with `reflection`, or 'failed'.
 */
const MonthlyStory = ({
  month,
  facts,
  reflection = null,
  reflectionStatus = 'none',
  onClose,
  onOpenPage,
}) => {
  const { t, locale } = useLocale();
  const [index, setIndex] = useState(0);
  const pointer = useRef(null);
  const waitedOnBridge = useRef(false);

  const slides = useMemo(() => {
    const ready = reflectionStatus === 'ready' && reflection;
    const patterns = ready ? reflection.patterns : [];
    return [
      { key: 'cover', render: () => <Cover month={month} /> },
      facts.count && { key: 'count', render: () => <Count month={month} count={facts.count} /> },
      reflectionStatus !== 'none' && {
        key: 'bridge',
        light: true,
        gate: reflectionStatus === 'pending',
        render: () => <Bridge status={reflectionStatus} />,
      },
      ...patterns.map((pattern, i) => ({
        key: `pattern-${i}`,
        light: true,
        render: () => (
          <Pattern
            pattern={pattern}
            index={i}
            total={patterns.length}
            entryCount={reflection.entryCount}
          />
        ),
      })),
      ready && {
        key: 'letter',
        light: true,
        letter: true,
        render: () => <Letter reflection={reflection} />,
      },
      {
        key: 'end',
        render: () => <End month={month} onReplay={() => setIndex(0)} onOpenPage={onOpenPage} />,
      },
    ].filter(Boolean);
  }, [month, facts, reflection, reflectionStatus, onOpenPage]);

  const go = useCallback(
    (delta) => setIndex((i) => {
      // The bridge holds the story until the reflection exists.
      if (delta > 0 && slides[i]?.gate) return i;
      return Math.min(slides.length - 1, Math.max(0, i + delta));
    }),
    [slides],
  );

  // Once the reflection arrives while the user waits on the bridge, move on by itself.
  const onBridge = slides[index]?.key === 'bridge';
  useEffect(() => {
    if (!onBridge) {
      waitedOnBridge.current = false;
      return undefined;
    }
    if (reflectionStatus === 'pending') {
      waitedOnBridge.current = true;
      return undefined;
    }
    if (reflectionStatus !== 'ready' || !waitedOnBridge.current) return undefined;
    const id = setTimeout(() => go(1), BRIDGE_ADVANCE_MS);
    return () => clearTimeout(id);
  }, [onBridge, reflectionStatus, go]);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'ArrowRight') {
        go(1);
      } else if (event.key === ' ') {
        // Space on a focused control presses it; elsewhere it moves the story on.
        if (event.target.closest?.('button, a')) return;
        event.preventDefault();
        go(1);
      } else if (event.key === 'ArrowLeft') {
        go(-1);
      } else if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [go, onClose]);

  useEffect(() => lockBodyScroll(), []);

  const onPointerDown = (event) => {
    if (event.target.closest('button, a')) return;
    pointer.current = { x: event.clientX, y: event.clientY };
  };

  const onPointerUp = (event) => {
    const start = pointer.current;
    pointer.current = null;
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) > SWIPE_MIN_PX && Math.abs(dx) > Math.abs(dy)) {
      go(dx < 0 ? 1 : -1);
      return;
    }
    // A vertical drag is reading, not a tap.
    if (Math.abs(dy) > VERTICAL_DRAG_PX) return;
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - left;
    // A tap while reading the letter does nothing; only its outer edges navigate.
    const inLetter = event.target.closest?.('.monthly-story__letter-body');
    if (inLetter && x > width * LETTER_EDGE && x < width * (1 - LETTER_EDGE)) return;
    go(x < width * BACK_ZONE ? -1 : 1);
  };

  const slide = slides[Math.min(index, slides.length - 1)];

  return (
    <div
      className="monthly-story"
      role="dialog"
      aria-modal="true"
      aria-label={t('monthlyStory.label', { month: monthName(month, locale) })}
    >
      <div
        className={`monthly-story__stage${slide.light ? ' monthly-story__stage--light' : ''}`}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
      >
        <div className="monthly-story__bars" aria-hidden="true">
          {slides.map((s, i) => (
            <i key={s.key} className={i <= index ? 'monthly-story__bar--on' : undefined} />
          ))}
        </div>
        <button
          type="button"
          className="monthly-story__close"
          onClick={onClose}
          aria-label={t('monthlyStory.close')}
        >
          ×
        </button>
        <div key={slide.key} className="monthly-story__frame" aria-live="polite">
          {slide.render()}
        </div>
      </div>
    </div>
  );
};

export default MonthlyStory;
