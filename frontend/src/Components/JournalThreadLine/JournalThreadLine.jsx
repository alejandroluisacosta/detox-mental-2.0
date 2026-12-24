import { forwardRef } from 'react';
import { useLocale } from '../../Context/LocaleContext.jsx';
import { formatLocaleDate } from '../../utils/locale.js';
import './JournalThreadLine.css';

const DATE_OPTIONS = { day: 'numeric', month: 'short' };

/**
 * A thread's Steps oldest first, joined by a line that ends in the
 * "next step" dot. With `onNextStep` the dot is a button.
 */
const JournalThreadLine = forwardRef(({ steps, onNextStep, className = '' }, ref) => {
  const { t, locale } = useLocale();
  const dotLabel = t('threads.nextStep');

  return (
    <ol ref={ref} className={`journal-thread-line ${className}`.trim()}>
      {steps.map((step, index) => (
        <li key={step.id} className="journal-thread-line__item">
          <article className="journal-thread-line__card">
            <div className="journal-thread-line__meta">
              <span>{t('threads.stepNumber', { step: step.thread?.step ?? index + 1 })}</span>
              <time className="journal-thread-line__date" dateTime={step.createdAt}>
                {formatLocaleDate(step.createdAt, locale, DATE_OPTIONS)}
              </time>
            </div>
            <p className="journal-thread-line__text">{step.content}</p>
          </article>
        </li>
      ))}
      <li className="journal-thread-line__item journal-thread-line__item--end">
        {onNextStep ? (
          <button type="button" className="journal-thread-line__end" onClick={onNextStep}>
            <span className="journal-thread-line__dot" aria-hidden="true" />
            <span className="journal-thread-line__end-label">{dotLabel}</span>
          </button>
        ) : (
          <div className="journal-thread-line__end">
            <span className="journal-thread-line__dot" aria-hidden="true" />
            <span className="journal-thread-line__end-label">{dotLabel}</span>
          </div>
        )}
      </li>
    </ol>
  );
});

JournalThreadLine.displayName = 'JournalThreadLine';

export default JournalThreadLine;
