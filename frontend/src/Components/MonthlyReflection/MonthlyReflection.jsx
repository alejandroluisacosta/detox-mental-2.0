import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLocale } from '../../Context/LocaleContext.jsx';
import CompassReview from '../CompassReview/CompassReview.jsx';
import NotTherapyNotice from '../NotTherapyNotice/NotTherapyNotice.jsx';
import {
  COMPASS_SUGGESTIONS_ID,
  entryHref,
  formatDayMonth,
  monthWeeks,
  shortMonthName,
  weekOfDay,
} from '../../utils/reflectionMonth.js';
import './MonthlyReflection.css';

const plural = (count) => (count === 1 ? 'one' : 'other');

const Divider = () => (
  <div className="monthly-reflection__divider" aria-hidden="true">
    <span />
    <b>✦</b>
    <span />
  </div>
);

const SectionHead = ({ kicker, title, id }) => (
  <header className="monthly-reflection__section-head">
    <p className="monthly-reflection__kicker">{kicker}</p>
    <h2 className="monthly-reflection__section-title" id={id}>{title}</h2>
  </header>
);

const Hero = ({ reflection }) => {
  const { t, topicLabel } = useLocale();
  const weeks = new Set(reflection.entryDays.map(weekOfDay)).size;
  return (
    <section className="monthly-reflection__hero">
      <p className="monthly-reflection__hero-stat">
        {t(`monthlyReflection.heroStat.${plural(weeks)}`, {
          entries: reflection.entryCount,
          weeks,
        })}
      </p>
      <p className="monthly-reflection__lede">{reflection.opening}</p>
      {reflection.topics.length > 0 && (
        <ul className="monthly-reflection__chips" aria-label={t('monthlyReflection.topicsLabel')}>
          {reflection.topics.map(({ topic }) => (
            <li key={topic} className="monthly-reflection__chip">{topicLabel(topic)}</li>
          ))}
        </ul>
      )}
    </section>
  );
};

const Dots = ({ positions, total }) => {
  const on = new Set(positions);
  return (
    <span className="monthly-reflection__dots" aria-hidden="true">
      {Array.from({ length: total }, (_, i) => (
        <i key={i} className={on.has(i) ? 'monthly-reflection__dot--on' : undefined} />
      ))}
    </span>
  );
};

const Patterns = ({ reflection }) => {
  const { t } = useLocale();
  return (
    <section>
      <SectionHead
        kicker={t('monthlyReflection.patternsKicker')}
        title={t('monthlyReflection.patternsTitle')}
      />
      <ol className="monthly-reflection__patterns" aria-label={t('monthlyReflection.patternsLabel')}>
        {reflection.patterns.map((pattern, i) => (
          <li key={pattern.title} className="monthly-reflection__pattern">
            <span className="monthly-reflection__pattern-num" aria-hidden="true">{i + 1}</span>
            <div className="monthly-reflection__pattern-body">
              <h3 className="monthly-reflection__pattern-title">{pattern.title}</h3>
              <div className="monthly-reflection__pattern-count">
                <Dots positions={pattern.entryPositions} total={reflection.entryCount} />
                <span>
                  {t('monthlyReflection.patternEntries', {
                    count: pattern.entryCount,
                    total: reflection.entryCount,
                  })}
                </span>
              </div>
              <p className="monthly-reflection__pattern-detail">{pattern.detail}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
};

/** Each week of the month: how many entries, and which patterns came up in it. */
const Timeline = ({ month, reflection }) => {
  const { t, locale } = useLocale();
  const short = shortMonthName(month, locale);
  const weeks = monthWeeks(month).map((week) => ({ ...week, count: 0, patterns: [] }));
  reflection.entryDays.forEach((day) => {
    weeks[weekOfDay(day)].count += 1;
  });
  reflection.patterns.forEach((pattern, i) => {
    const inWeeks = new Set(pattern.entryPositions.map((p) => weekOfDay(reflection.entryDays[p])));
    inWeeks.forEach((w) => weeks[w].patterns.push({ number: i + 1, title: pattern.title }));
  });
  const title = t('monthlyReflection.timelineTitle');
  return (
    <section>
      <SectionHead kicker={t('monthlyReflection.timelineKicker')} title={title} />
      <ol className="monthly-reflection__timeline" aria-label={title}>
        {weeks.map((week) => (
          <li key={week.from} className="monthly-reflection__week">
            <span className="monthly-reflection__week-label">
              {t('monthlyReflection.weekRange', { from: week.from, to: week.to, month: short })}
            </span>
            <p className="monthly-reflection__week-count">
              {week.count === 0
                ? t('monthlyReflection.weekNone')
                : t(`monthlyReflection.weekEntries.${plural(week.count)}`, { count: week.count })}
            </p>
            {week.patterns.map((pattern) => (
              <p key={pattern.number} className="monthly-reflection__week-pattern">
                <b>{pattern.number}</b> {pattern.title}
              </p>
            ))}
          </li>
        ))}
      </ol>
    </section>
  );
};

const Highlights = ({ highlights }) => {
  const { t, locale } = useLocale();
  return (
    <section>
      <SectionHead
        kicker={t('monthlyReflection.highlightsKicker')}
        title={t('monthlyReflection.highlightsTitle')}
      />
      <ul className="monthly-reflection__highlights" aria-label={t('monthlyReflection.highlightsLabel')}>
        {highlights.map((highlight) => (
          <li key={`${highlight.date}-${highlight.quote}`} className="monthly-reflection__highlight">
            <blockquote className="monthly-reflection__highlight-quote">{highlight.quote}</blockquote>
            <p className="monthly-reflection__highlight-meta">
              <b>{formatDayMonth(highlight.date, locale)}</b> · {highlight.why}
            </p>
            {highlight.entryId && (
              <Link className="monthly-reflection__link" to={entryHref(highlight.entryId)}>
                {t('monthlyStory.readEntry')}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
};

const Goals = ({ goals }) => {
  const { t } = useLocale();
  const title = t('monthlyReflection.goalsTitle');
  return (
    <section>
      <SectionHead kicker={t('monthlyReflection.goalsKicker')} title={title} />
      <ul className="monthly-reflection__goals" aria-label={title}>
        {goals.map((goal) => (
          <li key={goal.goal} className={`monthly-reflection__goal monthly-reflection__goal--${goal.status}`}>
            <p className="monthly-reflection__goal-head">
              <strong>{goal.goal}</strong>
              <span className="monthly-reflection__goal-status">
                {t(`monthlyStory.goalStatus.${goal.status}`)}
              </span>
            </p>
            <p className="monthly-reflection__goal-line">{goal.line}</p>
            {goal.evidence && <q className="monthly-reflection__goal-quote">{goal.evidence}</q>}
          </li>
        ))}
      </ul>
    </section>
  );
};

const FullReflection = ({ body }) => {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  return (
    <section className="monthly-reflection__full">
      <button
        type="button"
        className="monthly-reflection__expand"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {t(open ? 'monthlyReflection.hideFull' : 'monthlyReflection.readFull')}
      </button>
      {open && (
        <div className="monthly-reflection__letter">
          {body.split(/\n\s*\n/).map((paragraph, i) => (
            <p key={i}>{paragraph}</p>
          ))}
        </div>
      )}
    </section>
  );
};

/** Socrates: a centred pull-quote, distinct from every list on the page. */
const Socrates = ({ question, onWrite }) => {
  const { t } = useLocale();
  const labelId = useId();
  return (
    <section className="monthly-reflection__socrates" aria-labelledby={labelId}>
      <img
        src="/images/socrates.webp"
        alt=""
        className="monthly-reflection__socrates-avatar"
      />
      <p className="monthly-reflection__kicker" id={labelId}>
        {t('monthlyReflection.socratesKicker')}
      </p>
      <p className="monthly-reflection__socrates-question">{question}</p>
      {onWrite && (
        <button
          type="button"
          className="monthly-reflection__socrates-write"
          onClick={() => onWrite(question)}
        >
          {t('monthlyReflection.writeAbout')}
        </button>
      )}
    </section>
  );
};

/** The scroll page beneath the story: the same Monthly Reflection, all at once. */
const MonthlyReflection = ({
  month,
  reflection,
  compassSuggestions = [],
  onSuggestionSettled,
  onWrite,
}) => {
  const { t } = useLocale();
  const highlights = reflection.highlights ?? [];
  const goals = reflection.goals ?? [];
  return (
    <div className="monthly-reflection">
      <Hero reflection={reflection} />
      {reflection.patterns.length > 0 && (
        <>
          <Divider />
          <Patterns reflection={reflection} />
        </>
      )}
      {highlights.length > 0 && (
        <>
          <Divider />
          <Highlights highlights={highlights} />
        </>
      )}
      <Divider />
      <Timeline month={month} reflection={reflection} />
      <FullReflection body={reflection.body} />
      {goals.length > 0 && (
        <>
          <Divider />
          <Goals goals={goals} />
        </>
      )}
      {reflection.socraticQuestion && (
        <>
          <Divider />
          <Socrates question={reflection.socraticQuestion} onWrite={onWrite} />
        </>
      )}
      <div id={COMPASS_SUGGESTIONS_ID} className="monthly-reflection__compass">
        <CompassReview
          suggestions={compassSuggestions}
          lead={t('monthlyReflection.compassLead')}
          onSettled={onSuggestionSettled}
        />
      </div>
      <NotTherapyNotice />
    </div>
  );
};

export default MonthlyReflection;
