import { useState } from 'react';
import { useLocale } from '../../Context/LocaleContext.jsx';
import { apiFetch } from '../../api/client.js';
import { emitToast } from '../../lib/toastBus.js';
import { firstLineOf } from '../../data/journalThreads.js';
import JournalThreadNameModal from '../JournalThreadNameModal/JournalThreadNameModal.jsx';

// Names and starts an Idea Thread from `entry`; `onStarted` gets the entry as Step 1.
const JournalStartThreadModal = ({ entry, onStarted, onClose }) => {
  const { t } = useLocale();
  const [saving, setSaving] = useState(false);

  const startThread = async (name) => {
    if (saving) return;
    setSaving(true);
    try {
      const res = await apiFetch('/auth/me/journal-threads', {
        method: 'POST',
        body: { entryId: entry.id, name },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || t('threads.startFailed'));

      const step = data.thread?.steps?.find((candidate) => candidate.id === entry.id);
      if (step) onStarted(step);
      onClose();
    } catch (err) {
      console.error('[journal-threads POST]', err);
      emitToast(err.message || t('threads.startFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <JournalThreadNameModal
      title={t('threads.startTitle')}
      submitLabel={t('threads.startSubmit')}
      initialName={firstLineOf(entry.content)}
      onClose={onClose}
      onSave={startThread}
      saving={saving}
    />
  );
};

export default JournalStartThreadModal;
