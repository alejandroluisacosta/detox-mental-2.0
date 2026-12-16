import { useState } from 'react';
import CompassSuggestions from '../CompassSuggestions/CompassSuggestions.jsx';
import SummaryCommentModal from '../SummaryCommentModal/SummaryCommentModal.jsx';
import { useLocale } from '../../Context/LocaleContext.jsx';
import { apiFetch } from '../../api/client.js';
import { emitToast } from '../../lib/toastBus.js';
import { COMPASS_ITEM_MAX_CHARS, compassTagKey } from '../../utils/compass.js';

const suggestionPath = (suggestion, action) =>
  `/auth/me/compass/suggestions/${encodeURIComponent(suggestion.id)}/${action}`;

/**
 * Pending Compass suggestions with their accept, edit and dismiss requests.
 * `onSettled(suggestion, status)` reports each one the user resolves
 * ('accepted', 'dismissed' or 'gone').
 */
const CompassReview = ({ suggestions, lead, onSettled }) => {
  const { t } = useLocale();
  const [status, setStatus] = useState({});
  const [busyId, setBusyId] = useState(null);
  const [editing, setEditing] = useState(null);

  const settle = (suggestion, next) => {
    setStatus((prev) => ({ ...prev, [suggestion.id]: next }));
    onSettled?.(suggestion, next);
  };

  /** @returns {Promise<boolean>} false when the user can still retry this suggestion. */
  const accept = async (suggestion, content) => {
    if (busyId) return false;
    setBusyId(suggestion.id);
    try {
      const res = await apiFetch(suggestionPath(suggestion, 'accept'), {
        method: 'POST',
        ...(content !== undefined ? { body: { content } } : {}),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        settle(suggestion, 'accepted');
        return true;
      }
      if (res.status === 404 || data.code === 'compass_suggestion_stale') {
        settle(suggestion, 'gone');
        emitToast(data.message || t('summary.compassStale'));
        return true;
      }
      emitToast(data.message || t('summary.compassFailed'));
      return false;
    } catch (err) {
      console.error('[compass accept]', err);
      emitToast(t('summary.compassFailed'));
      return false;
    } finally {
      setBusyId(null);
    }
  };

  const dismiss = async (suggestion) => {
    if (busyId) return;
    setBusyId(suggestion.id);
    try {
      const res = await apiFetch(suggestionPath(suggestion, 'dismiss'), { method: 'POST' });
      if (res.ok) {
        settle(suggestion, 'dismissed');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (res.status === 404) settle(suggestion, 'gone');
      emitToast(data.message || t('summary.compassFailed'));
    } catch (err) {
      console.error('[compass dismiss]', err);
      emitToast(t('summary.compassFailed'));
    } finally {
      setBusyId(null);
    }
  };

  const shown = (suggestions ?? [])
    .filter((suggestion) => status[suggestion.id] !== 'gone')
    .map((suggestion) => ({ ...suggestion, status: status[suggestion.id] ?? 'pending' }));

  return (
    <>
      <CompassSuggestions
        suggestions={shown}
        lead={lead}
        busyId={busyId}
        onAccept={(suggestion) => accept(suggestion)}
        onEdit={setEditing}
        onDismiss={dismiss}
      />
      {editing && (
        <SummaryCommentModal
          key={`compass-${editing.id}`}
          labelledById="compass-edit-title"
          fieldId="compass-edit-text"
          title={t('summary.compassEditTitle')}
          replaces={
            editing.action === 'update' && editing.targetContent
              ? {
                  label: t('summary.compassEditReplaces', { tag: t(compassTagKey(editing)) }),
                  text: editing.targetContent,
                }
              : undefined
          }
          fieldLabel={t('summary.compassEditField')}
          addLabel={t('summary.compassEditSave')}
          cancelLabel={t('summary.compassEditCancel')}
          initialNote={editing.content ?? ''}
          maxLength={COMPASS_ITEM_MAX_CHARS}
          onClose={() => setEditing(null)}
          onAdd={async (text) => {
            const suggestion = editing;
            const settled = await accept(suggestion, text);
            if (!settled) return;
            setEditing((current) => (current?.id === suggestion.id ? null : current));
          }}
        />
      )}
    </>
  );
};

export default CompassReview;
