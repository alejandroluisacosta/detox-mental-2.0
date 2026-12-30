import { useEffect, useState } from 'react';
import CloseIcon from '../CloseIcon/CloseIcon.jsx';
import { useLocale } from '../../Context/LocaleContext.jsx';
import { MAX_THREAD_NAME_LENGTH } from '../../data/journalThreads.js';
import '../JournalTopicNameModal/JournalTopicNameModal.css';

const JournalThreadNameModal = ({ title, submitLabel, initialName = '', onClose, onSave, saving }) => {
  const { t } = useLocale();
  const [name, setName] = useState(initialName);
  const [showError, setShowError] = useState(false);

  const handleClose = () => {
    if (saving) return;
    onClose();
  };

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== 'Escape' || saving) return;
      onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose, saving]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (saving) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setShowError(true);
      return;
    }
    onSave(trimmed);
  };

  return (
    <div
      className="modal-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div
        className="journal-topic-name-modal modal-fade-in"
        role="dialog"
        aria-modal="true"
        aria-labelledby="journal-thread-name-modal-title"
      >
        <CloseIcon handleCloseModal={handleClose} />
        <h2 id="journal-thread-name-modal-title" className="journal-topic-name-modal__title">
          {title}
        </h2>
        <form onSubmit={handleSubmit}>
          <div className="journal-topic-name-modal__field">
            <label htmlFor="journal-thread-name-input" className="journal-topic-name-modal__label">
              {t('threads.nameLabel')}
            </label>
            <input
              id="journal-thread-name-input"
              className="journal-topic-name-modal__input"
              type="text"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (showError) setShowError(false);
              }}
              maxLength={MAX_THREAD_NAME_LENGTH}
              autoFocus
              disabled={saving}
              autoComplete="off"
            />
          </div>
          {showError ? (
            <p className="journal-topic-name-modal__error" role="alert">
              {t('threads.nameRequired')}
            </p>
          ) : null}
          <button type="submit" className="journal-topic-name-modal__button" disabled={saving}>
            {saving ? t('threads.saving') : submitLabel}
          </button>
          <button
            type="button"
            className="journal-topic-name-modal__button journal-topic-name-modal__button--secondary"
            onClick={handleClose}
            disabled={saving}
          >
            {t('journal.cancel')}
          </button>
        </form>
      </div>
    </div>
  );
};

export default JournalThreadNameModal;
