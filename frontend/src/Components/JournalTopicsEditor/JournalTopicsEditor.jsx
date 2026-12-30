import { useState } from 'react';
import { useLocale } from '../../Context/LocaleContext.jsx';
import { sourceSummary, sourceTopicOfKind } from '../../utils/journalSource.js';
import JournalConfirmModal from '../JournalConfirmModal/JournalConfirmModal.jsx';
import JournalTopicsModal from '../JournalTopicsModal/JournalTopicsModal.jsx';

/**
 * The Topics modal for an entry or a thread. `sources` are the Sources at stake:
 * Topics that would delete any of them are saved only after a confirmation.
 */
const JournalTopicsEditor = ({ initialTopics, sources, saving, onClose, onSave }) => {
  const { t, topicLabel } = useLocale();
  const [awaitingConfirm, setAwaitingConfirm] = useState(null);

  const orphanedBy = (topics) =>
    sources.filter((source) => !topics.includes(sourceTopicOfKind(source.kind)));

  const requestSave = (topics) => {
    if (orphanedBy(topics).length > 0) {
      setAwaitingConfirm(topics);
      return;
    }
    onSave(topics);
  };

  const confirmRemoval = async () => {
    await onSave(awaitingConfirm);
    setAwaitingConfirm(null);
  };

  const cancelRemoval = () => {
    if (!saving) setAwaitingConfirm(null);
  };

  const renderConfirm = () => {
    const orphaned = orphanedBy(awaitingConfirm);
    if (orphaned.length === 0) return null;
    const topic = topicLabel(sourceTopicOfKind(orphaned[0].kind));
    return (
      <JournalConfirmModal
        labelledById="journal-source-delete-modal-title"
        title={t('history.sourceDeleteTitle', { topic })}
        text={t('history.sourceDeleteText', {
          topic,
          source: orphaned.map(sourceSummary).join(', '),
        })}
        onClose={cancelRemoval}
        primary={{
          label: saving ? t('history.topicsSaving') : t('history.sourceDeleteConfirm'),
          onClick: confirmRemoval,
          disabled: saving,
        }}
        secondary={{ label: t('history.cancel'), onClick: cancelRemoval, disabled: saving }}
      />
    );
  };

  return (
    <>
      <JournalTopicsModal
        initialTopics={initialTopics}
        onClose={onClose}
        onSave={requestSave}
        saving={saving}
        ignoreEscape={!!awaitingConfirm}
      />
      {awaitingConfirm && renderConfirm()}
    </>
  );
};

export default JournalTopicsEditor;
