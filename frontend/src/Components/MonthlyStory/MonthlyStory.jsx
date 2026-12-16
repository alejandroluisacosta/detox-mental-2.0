import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLocale } from '../../Context/LocaleContext.jsx';
import NotTherapyNotice from '../NotTherapyNotice/NotTherapyNotice.jsx';
import { lockBodyScroll } from '../../utils/bodyScrollLock.js';
import { BCP47_BY_LOCALE, formatLocaleDate } from '../../utils/locale.js';
import {
  daysInMonth,
  entryHref,
  formatDayMonth,
  leadingBlankDays,
  monthName,
} from '../../utils/reflectionMonth.js';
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

const PARTS_OF_DAY = ['morning', 'afternoon', 'night', 'lateNight'];

/** Long weekday name for an ISO weekday (1 = Monday). */
const weekdayName = (weekday, locale) =>
  formatLocaleDate(new Date(Date.UTC(2024, 0, weekday)), locale, {
    weekday: 'long',
    timeZone: 'UTC',
  });

const Words = ({ words }) => {
  const { t, locale } = useLocale();
  const { total, bookPages, readMinutes, longestEntry } = words;
  const lead = [
    t('monthlyStory.wordsLead'),
    bookPages > 0 && t(`monthlyStory.bookPages.${plural(bookPages)}`, { count: formatCount(bookPages, locale) }),
  ].filter(Boolean).join(' ');
  return (
    <div className="monthly-story__slide monthly-story__words">
      <p className="monthly-story__kicker">{t('monthlyStory.wordsKicker')}</p>
      <p className="monthly-story__words-total">{formatCount(total, locale)}</p>
      <p className="monthly-story__lead">{lead}</p>
      <div className="monthly-story__pages" aria-hidden="true"><i /><i /><i /></div>
      <span className="monthly-story__grow" />
      <div className="monthly-story__words-detail">
        <p>
          {t(`monthlyStory.longest.${plural(longestEntry.words)}`, {
            date: formatLocaleDate(`${longestEntry.date}T12:00:00Z`, locale, {
              day: 'numeric',
              month: 'long',
              timeZone: 'UTC',
            }),
            count: formatCount(longestEntry.words, locale),
          })}
        </p>
        <p>
          {t(`monthlyStory.readMinutes.${plural(readMinutes)}`, { count: formatCount(readMinutes, locale) })}
        </p>
      </div>
    </div>
  );
};

const Rhythm = ({ rhythm, entryCount }) => {
  const { t, locale } = useLocale();
  const { partsOfDay, dominantPart, usualTime, topWeekday, weekendCount } = rhythm;
  const max = Math.max(1, ...Object.values(partsOfDay));
  return (
    <div className="monthly-story__slide monthly-story__rhythm">
      <span className="monthly-story__moon" aria-hidden="true" />
      <p className="monthly-story__kicker">{t('monthlyStory.rhythmKicker')}</p>
      <h2 className="monthly-story__rhythm-title">{t(`monthlyStory.rhythmTitle.${dominantPart}`)}</h2>
      <p className="monthly-story__rhythm-sub">
        {t('monthlyStory.rhythmSub', {
          count: partsOfDay[dominantPart],
          total: entryCount,
          time: usualTime,
        })}
      </p>
      <span className="monthly-story__grow" />
      <div className="monthly-story__daybars" aria-label={t('monthlyStory.partsOfDayLabel')}>
        {PARTS_OF_DAY.map((part) => (
          <div
            key={part}
            className={`monthly-story__daybar${part === dominantPart ? ' monthly-story__daybar--top' : ''}`}
          >
            <em>{partsOfDay[part]}</em>
            <i style={{ height: `${(partsOfDay[part] / max) * 100}%` }} />
            <span>{t(`monthlyStory.partOfDay.${part}`)}</span>
          </div>
        ))}
      </div>
      <div className="monthly-story__chips">
        <span>
          {t(`monthlyStory.topWeekday.${plural(topWeekday.count)}`, {
            weekday: capitalize(weekdayName(topWeekday.weekday, locale)),
            count: topWeekday.count,
          })}
        </span>
        <span>{t('monthlyStory.weekend', { count: weekendCount })}</span>
      </div>
    </div>
  );
};

const Topics = ({ topics, repeatedWord }) => {
  const { t, topicLabel } = useLocale();
  const max = topics?.perTopic[0].count;
  return (
    <div className="monthly-story__slide monthly-story__topics">
      <p className="monthly-story__kicker">
        {t(topics ? 'monthlyStory.topicsKicker' : 'monthlyStory.wordKicker')}
      </p>
      {topics && (
        <h2 className="monthly-story__topics-title">{topicLabel(topics.topicOfMonth)}</h2>
      )}
      {topics && (
        <div className="monthly-story__topic-bars" aria-label={t('monthlyStory.topicsLabel')}>
          {topics.perTopic.map(({ topic, count }, i) => (
            <div
              key={topic}
              className={`monthly-story__topic-bar${i ? ' monthly-story__topic-bar--dim' : ''}`}
            >
              <span>{topicLabel(topic)}</span>
              <i style={{ width: `${(count / max) * 100}%` }} />
              <b>{count}</b>
            </div>
          ))}
        </div>
      )}
      <span className="monthly-story__grow" />
      {repeatedWord && (
        <div className="monthly-story__word">
          <p>{t('monthlyStory.repeatedWord')}</p>
          <strong>{`«${repeatedWord}»`}</strong>
        </div>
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

const Highlight = ({ highlight }) => {
  const { t, locale } = useLocale();
  return (
    <div className="monthly-story__slide monthly-story__highlight">
      <p className="monthly-story__kicker">{t('monthlyStory.highlightKicker')}</p>
      <p className="monthly-story__highlight-mark" aria-hidden="true">“</p>
      <blockquote className="monthly-story__highlight-quote">{highlight.quote}</blockquote>
      <div className="monthly-story__highlight-meta">
        <b>{formatDayMonth(highlight.date, locale)}</b>
        <span>{highlight.why}</span>
      </div>
      <span className="monthly-story__grow" />
      {highlight.entryId && (
        <Link className="monthly-story__textlink" to={entryHref(highlight.entryId)}>
          {t('monthlyStory.readEntry')}
        </Link>
      )}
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

const Goals = ({ goals, suggestionCount }) => {
  const { t } = useLocale();
  return (
    <div className="monthly-story__slide monthly-story__goals">
      <p className="monthly-story__kicker">{t('monthlyStory.goalsKicker')}</p>
      <h2 className="monthly-story__goals-title">{t('monthlyStory.goalsTitle')}</h2>
      <ul className="monthly-story__goal-list">
        {goals.map((goal) => (
          <li key={goal.goal} className={`monthly-story__goal monthly-story__goal--${goal.status}`}>
            <p className="monthly-story__goal-head">
              <strong>{goal.goal}</strong>
              <span className="monthly-story__goal-status">{t(`monthlyStory.goalStatus.${goal.status}`)}</span>
            </p>
            <p className="monthly-story__goal-line">{goal.line}</p>
            {goal.evidence && <q className="monthly-story__goal-quote">{goal.evidence}</q>}
          </li>
        ))}
      </ul>
      <span className="monthly-story__grow" />
      {suggestionCount > 0 && (
        <p className="monthly-story__compass-note">
          {t(`monthlyStory.compassNote.${plural(suggestionCount)}`, { count: suggestionCount })}
        </p>
      )}
    </div>
  );
};

const Socrates = ({ question, onWrite }) => {
  const { t } = useLocale();
  return (
    <div className="monthly-story__slide monthly-story__socrates">
      <div className="monthly-story__socrates-portrait">
        <img src="/images/socrates.webp" alt={t('monthlyStory.socratesAlt')} />
      </div>
      <p className="monthly-story__kicker">{t('monthlyStory.socratesKicker')}</p>
      <p className="monthly-story__socrates-question">{question}</p>
      <span className="monthly-story__grow" />
      {onWrite && (
        <button
          type="button"
          className="monthly-story__button monthly-story__socrates-write"
          onClick={() => onWrite(question)}
        >
          {t('monthlyStory.writeAbout')}
        </button>
      )}
    </div>
  );
};

const End = ({ month, onReplay, onOpenPage, suggestionCount, onReviewSuggestions }) => {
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
        {suggestionCount > 0 && onReviewSuggestions && (
          <button type="button" className="monthly-story__button" onClick={onReviewSuggestions}>
            {t('monthlyStory.reviewSuggestions', { count: suggestionCount })}
          </button>
        )}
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
      <NotTherapyNotice tone="light" />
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
 *
 * `onWrite(question)` opens a composer over the story; while it is open the
 * caller sets `paused`, so keys belong to the composer and the story keeps
 * its slide.
 */
const MonthlyStory = ({
  month,
  facts,
  reflection = null,
  reflectionStatus = 'none',
  onClose,
  onOpenPage,
  suggestionCount = 0,
  onReviewSuggestions,
  onWrite,
  paused = false,
}) => {
  const { t, locale } = useLocale();
  const [index, setIndex] = useState(0);
  const pointer = useRef(null);
  const waitedOnBridge = useRef(false);

  const slides = useMemo(() => {
    const ready = reflectionStatus === 'ready' && reflection;
    const patterns = ready ? reflection.patterns : [];
    const highlights = (ready && reflection.highlights) || [];
    const goals = (ready && reflection.goals) || [];
    return [
      { key: 'cover', render: () => <Cover month={month} /> },
      facts.count && { key: 'count', render: () => <Count month={month} count={facts.count} /> },
      facts.words && { key: 'words', light: true, render: () => <Words words={facts.words} /> },
      facts.rhythm && {
        key: 'rhythm',
        render: () => <Rhythm rhythm={facts.rhythm} entryCount={facts.count.entryCount} />,
      },
      (facts.topics || facts.repeatedWord) && {
        key: 'topics',
        render: () => <Topics topics={facts.topics} repeatedWord={facts.repeatedWord} />,
      },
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
      ...highlights.map((highlight, i) => ({
        key: `highlight-${i}`,
        render: () => <Highlight highlight={highlight} />,
      })),
      ready && {
        key: 'letter',
        light: true,
        letter: true,
        render: () => <Letter reflection={reflection} />,
      },
      goals.length > 0 && {
        key: 'goals',
        light: true,
        render: () => <Goals goals={goals} suggestionCount={suggestionCount} />,
      },
      ready && reflection.socraticQuestion && {
        key: 'socrates',
        render: () => <Socrates question={reflection.socraticQuestion} onWrite={onWrite} />,
      },
      {
        key: 'end',
        render: () => (
          <End
            month={month}
            onReplay={() => setIndex(0)}
            onOpenPage={onOpenPage}
            suggestionCount={suggestionCount}
            onReviewSuggestions={onReviewSuggestions}
          />
        ),
      },
    ].filter(Boolean);
  }, [
    month,
    facts,
    reflection,
    reflectionStatus,
    onOpenPage,
    suggestionCount,
    onReviewSuggestions,
    onWrite,
  ]);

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

  // A layout effect, so keys work from the moment the story is on screen:
  // a passive effect can run after the first paint and drop early key presses.
  useLayoutEffect(() => {
    if (paused) return undefined;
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
  }, [go, onClose, paused]);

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
    if (Math.abs(dx) > SWIPE_MIN_PX && Math.abs(dy) <= VERTICAL_DRAG_PX) {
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
