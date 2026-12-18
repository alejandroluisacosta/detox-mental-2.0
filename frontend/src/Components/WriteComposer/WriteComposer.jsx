import { useEffect, useId, useRef, useState } from 'react';
import { useLocale } from '../../Context/LocaleContext.jsx';
import { saveJournalEntry } from '../../api/journalEntries.js';
import { emitToast } from '../../lib/toastBus.js';
import JournalTopicsModal from '../JournalTopicsModal/JournalTopicsModal.jsx';
import './WriteComposer.css';

const DEFAULT_TOPICS = ['reflection'];

/**
 * A smaller journal composer that answers one question (a Socratic Question
 * or an exercise's first step). The question stays as a fixed label; the
 * answer is saved as a normal journal entry that keeps it as its prompt.
 */
const WriteComposer = ({ question, closeLabel, onClose, onSaved }) => {
  const { t, topicLabel } = useLocale();
  const titleId = useId();
  const textareaRef = useRef(null);
  const [text, setText] = useState(() => t('writeComposer.prefill'));
  const [topics, setTopics] = useState(DEFAULT_TOPICS);
  const [pickingTopics, setPickingTopics] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.focus();
    // Start typing after the starter text.
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape' && !pickingTopics && !saving) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, pickingTopics, saving]);

  const save = async () => {
    const content = text.trim();
    if (!content || saving) return;
    setSaving(true);
    setError(null);
    try {
      const entry = await saveJournalEntry({ content, topics, prompt: question });
      emitToast(t('journal.saveSuccess'));
      onSaved?.(entry);
    } catch (err) {
      setError(err.message || t('journal.saveFailed'));
      setSaving(false);
    }
  };

  return (
    <div className="write-composer" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <div className="write-composer__sheet">
        <p className="write-composer__kicker">{t('writeComposer.kicker')}</p>
        <h2 className="write-composer__question" id={titleId}>{question}</h2>
        <textarea
          ref={textareaRef}
          className="write-composer__text"
          value={text}
          onChange={(event) => setText(event.target.value)}
          aria-labelledby={titleId}
          disabled={saving}
        />
        <div className="write-composer__topics">
          <ul className="write-composer__chips" aria-label={t('writeComposer.topicsLabel')}>
            {topics.length === 0 && (
              <li className="write-composer__chip write-composer__chip--empty">
                {t('writeComposer.noTopics')}
              </li>
            )}
            {topics.map((topic) => (
              <li key={topic} className="write-composer__chip">{topicLabel(topic)}</li>
            ))}
          </ul>
          <button
            type="button"
            className="write-composer__change"
            onClick={() => setPickingTopics(true)}
            disabled={saving}
          >
            {t('writeComposer.changeTopics')}
          </button>
        </div>
        {error && <p className="write-composer__error" role="alert">{error}</p>}
        <button
          type="button"
          className="write-composer__save"
          onClick={save}
          disabled={saving || !text.trim()}
        >
          {saving ? t('writeComposer.saving') : t('writeComposer.save')}
        </button>
        <button
          type="button"
          className="write-composer__back"
          onClick={onClose}
          disabled={saving}
        >
          {closeLabel ?? t('writeComposer.cancel')}
        </button>
      </div>
      {pickingTopics && (
        <JournalTopicsModal
          initialTopics={topics}
          saving={false}
          onClose={() => setPickingTopics(false)}
          onSave={(next) => {
            setTopics(next);
            setPickingTopics(false);
          }}
        />
      )}
    </div>
  );
};

export default WriteComposer;
