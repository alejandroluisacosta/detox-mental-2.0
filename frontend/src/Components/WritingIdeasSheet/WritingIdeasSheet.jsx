import { useEffect, useRef } from 'react';
import { useLocale } from '../../Context/LocaleContext.jsx';
import { lockBodyScroll } from '../../utils/bodyScrollLock.js';
import { writingIdeaAge } from '../../utils/writingIdeas.js';
import './WritingIdeasSheet.css';

const TITLE_ID = 'writing-ideas-sheet-title';

/**
 * Bottom sheet listing the user's Writing Ideas, in the order given (newest
 * first). Tapping an idea calls `onOpen(idea)`; the composer decides the rest.
 * The bin calls `onDelete(idea)`; there is no inline editing.
 * Independent of the light bulb so another entry point can open it.
 */
const WritingIdeasSheet = ({ ideas, onOpen, onDelete, onClose }) => {
  const { t } = useLocale();
  const closeRef = useRef(null);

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

  const now = new Date();

  return (
    <div className="writing-ideas-sheet">
      <div className="writing-ideas-sheet__scrim" onClick={onClose} aria-hidden="true" />
      <div
        className="writing-ideas-sheet__panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={TITLE_ID}
      >
        <div className="writing-ideas-sheet__grabber" aria-hidden="true" />
        <div className="writing-ideas-sheet__header">
          <h2 id={TITLE_ID} className="writing-ideas-sheet__title">
            {t('writingIdeas.sheetTitle')}
          </h2>
          <button
            ref={closeRef}
            type="button"
            className="writing-ideas-sheet__close"
            onClick={onClose}
            aria-label={t('writingIdeas.close')}
          >
            <span className="writing-ideas-sheet__close-icon" aria-hidden="true" />
          </button>
        </div>

        <ul className="writing-ideas-sheet__list">
          {ideas.map((idea) => {
            const age = writingIdeaAge(idea.createdAt, now);
            return (
              <li key={idea.id} className="writing-ideas-sheet__item">
                <button
                  type="button"
                  className="writing-ideas-sheet__open"
                  onClick={() => onOpen(idea)}
                >
                  <span className="writing-ideas-sheet__text">{idea.content}</span>
                  <span className="writing-ideas-sheet__age">{t(age.key, { count: age.count })}</span>
                </button>
                <button
                  type="button"
                  className="writing-ideas-sheet__delete"
                  onClick={() => {
                    // The row is going away: keep keyboard focus inside the sheet.
                    closeRef.current?.focus();
                    onDelete(idea);
                  }}
                  aria-label={t('writingIdeas.deleteIdea')}
                >
                  <span className="writing-ideas-sheet__delete-icon" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>

        <p className="writing-ideas-sheet__hint">{t('writingIdeas.sheetHint')}</p>
      </div>
    </div>
  );
};

export default WritingIdeasSheet;
