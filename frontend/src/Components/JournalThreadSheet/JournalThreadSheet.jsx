import { useEffect, useLayoutEffect, useRef } from 'react';
import { useLocale } from '../../Context/LocaleContext.jsx';
import { formatLocaleDate } from '../../utils/locale.js';
import { lockBodyScroll } from '../../utils/bodyScrollLock.js';
import JournalThreadLine from '../JournalThreadLine/JournalThreadLine.jsx';
import './JournalThreadSheet.css';

const TITLE_ID = 'journal-thread-sheet-title';
const DATE_OPTIONS = { day: 'numeric', month: 'short' };

// Bottom sheet with a thread's whole history, opened at its latest Step.
const JournalThreadSheet = ({ thread, onClose }) => {
  const { t, locale } = useLocale();
  const closeRef = useRef(null);
  const scrollRef = useRef(null);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);

  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  useEffect(() => lockBodyScroll(), []);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const startedOn = formatLocaleDate(thread.createdAt, locale, DATE_OPTIONS);

  return (
    <div className="journal-thread-sheet">
      <div className="journal-thread-sheet__scrim" onClick={onClose} aria-hidden="true" />
      <div
        className="journal-thread-sheet__panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={TITLE_ID}
      >
        <div className="journal-thread-sheet__grabber" aria-hidden="true" />
        <div className="journal-thread-sheet__header">
          <div className="journal-thread-sheet__heading">
            <h2 id={TITLE_ID} className="journal-thread-sheet__title">
              {thread.name}
            </h2>
            <p className="journal-thread-sheet__meta">
              {t(thread.stepCount === 1 ? 'threads.metaOne' : 'threads.metaMany', {
                count: thread.stepCount,
                date: startedOn,
              })}
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="journal-thread-sheet__close"
            onClick={onClose}
            aria-label={t('threads.close')}
          >
            <span className="journal-thread-sheet__close-icon" aria-hidden="true" />
          </button>
        </div>
        <div ref={scrollRef} className="journal-thread-sheet__scroll">
          <JournalThreadLine steps={thread.steps} />
        </div>
      </div>
    </div>
  );
};

export default JournalThreadSheet;
