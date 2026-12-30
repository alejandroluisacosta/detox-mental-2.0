import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Navigation from '../../Components/Navigation/Navigation.jsx';
import { useAuth } from '../../Context/AuthContext.jsx';
import { useJournalTopics } from '../../Context/JournalTopicsContext.jsx';
import { useLocale } from '../../Context/LocaleContext.jsx';
import { apiFetch } from '../../api/client.js';
import { emitToast } from '../../lib/toastBus.js';
import {
  validateImageFile,
  prepareImageForUpload,
  MAX_UPLOAD_BYTES,
} from '../../utils/journalImage.js';
import {
  MAX_CUSTOM_JOURNAL_TOPICS,
  MAX_JOURNAL_TOPICS,
} from '../../data/journalTopics.js';
import { getTopicsFadeEdges } from '../../utils/journalTopicsFade.js';
import {
  FIRST_REFLECTION_MAX_CHARS,
  FIRST_REFLECTION_MIN_CHARS,
  saveFirstReflection,
} from '../../utils/firstReflection.js';
import { createLongPressHandlers } from '../../utils/longPress.js';
import {
  journalMemoryPath,
  readMemorySeenDate,
  writeMemorySeenDate,
} from '../../utils/journalMemory.js';
import JournalConfirmModal from '../../Components/JournalConfirmModal/JournalConfirmModal.jsx';
import JournalImageSourceSheet from '../../Components/JournalImageSourceSheet/JournalImageSourceSheet.jsx';
import JournalTopicNameModal from '../../Components/JournalTopicNameModal/JournalTopicNameModal.jsx';
import OnboardingHelpButton from '../../Components/OnboardingHelpButton/OnboardingHelpButton.jsx';
import JournalMemoryChip from '../../Components/JournalMemoryChip/JournalMemoryChip.jsx';
import JournalMemorySheet from '../../Components/JournalMemorySheet/JournalMemorySheet.jsx';
import JournalSummaryLoadingScreen from '../../Components/JournalSummaryLoadingScreen/JournalSummaryLoadingScreen.jsx';
import WritingIdeaBulb from '../../Components/WritingIdeaBulb/WritingIdeaBulb.jsx';
import WritingIdeasSheet from '../../Components/WritingIdeasSheet/WritingIdeasSheet.jsx';
import {
  createWritingIdea,
  deleteWritingIdea,
  fetchWritingIdeas,
  restoreWritingIdea,
  updateWritingIdea,
} from '../../api/writingIdeas.js';
import {
  WRITING_IDEA_MAX_CHARS,
  WRITING_IDEA_TOAST_MS,
  showWritingIdeaCounter,
  writingIdeaBulbMode,
  writingIdeaLength,
} from '../../utils/writingIdeas.js';
import JournalOnboarding, {
  JOURNAL_ONBOARDING_SEEN_KEY,
} from '../../Components/JournalOnboarding/JournalOnboarding.jsx';
import './Journal.css';

const ONBOARDING_DELAY_MS = 500;
// Must match MAX_ENTRY_CHARS in the backend journal entries controller.
const MAX_ENTRY_CHARS = 10000;

const Journal = () => {
  const navigate = useNavigate();
  const { user, status } = useAuth();
  const { customTopics, allTopics, createTopic, renameTopic } = useJournalTopics();
  const { t, topicLabel } = useLocale();
  const textareaRef = useRef(null);
  const cameraInputRef = useRef(null);
  const libraryInputRef = useRef(null);
  const scanTriggerRef = useRef(null);
  const topicsRef = useRef(null);
  const topicHoldRef = useRef(null);
  const chipPressRef = useRef(new Map());
  const helpButtonRef = useRef(null);
  const memoryChipRef = useRef(null);
  const bulbRef = useRef(null);
  // Set when a programmatic text change should leave the caret at the end and focus the field.
  const caretToEndRef = useRef(false);
  const [text, setText] = useState('');
  const [selectedTopics, setSelectedTopics] = useState([]);
  const [saving, setSaving] = useState(false);
  const [showGuestModal, setShowGuestModal] = useState(false);
  const [imageFile, setImageFile] = useState(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState('');
  const [transcribing, setTranscribing] = useState(false);
  const [fadeEdges, setFadeEdges] = useState({ left: false, right: false });
  const [topicModal, setTopicModal] = useState(null);
  const [topicNameSaving, setTopicNameSaving] = useState(false);
  const [showImageSourceSheet, setShowImageSourceSheet] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [pulseHelp, setPulseHelp] = useState(false);
  const [reflecting, setReflecting] = useState(false);
  const [reflectionReady, setReflectionReady] = useState(false);
  const [journalMemory, setJournalMemory] = useState(null);
  const [memorySeen, setMemorySeen] = useState(false);
  const [showMemory, setShowMemory] = useState(false);
  // Kept in sync on load, save, undo and write-up; the bulb's 'list' state and the ideas sheet read it.
  const [writingIdeas, setWritingIdeas] = useState([]);
  const [showIdeas, setShowIdeas] = useState(false);
  // The idea whose text was put in the composer, as it was when opened ({ id, content }); its
  // content is what an update's Undo puts back. Sent with the entry; released when the field empties.
  const [openedIdea, setOpenedIdea] = useState(null);
  const openedIdeaId = openedIdea?.id ?? null;
  const [savingIdea, setSavingIdea] = useState(false);

  const canUseImages = status === 'ready' && !!user;
  const canManageTopics = status === 'ready' && !!user;
  const canShowAddChip =
    canManageTopics && customTopics.length < MAX_CUSTOM_JOURNAL_TOPICS;
  const busy = saving || transcribing || reflecting;
  const guestCharCount = text.trim().length;
  const canRequestReflection = guestCharCount >= FIRST_REFLECTION_MIN_CHARS;
  const topicLimitReached = selectedTopics.length >= MAX_JOURNAL_TOPICS;
  const signedIn = status === 'ready' && !!user;
  const bulbMode = writingIdeaBulbMode({ signedIn, text, ideaCount: writingIdeas.length });

  const resizeTextarea = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  };

  const updateFadeEdges = () => {
    const el = topicsRef.current;
    if (!el) return;
    const next = getTopicsFadeEdges(el);
    setFadeEdges((prev) =>
      prev.left === next.left && prev.right === next.right ? prev : next
    );
  };

  useEffect(() => {
    resizeTextarea();
    const el = textareaRef.current;
    if (caretToEndRef.current && el) {
      caretToEndRef.current = false;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }
  }, [text]);

  // Let first-time visitors see the page before the slideshow fades in over it.
  useEffect(() => {
    if (localStorage.getItem(JOURNAL_ONBOARDING_SEEN_KEY) !== null) return undefined;
    const timer = setTimeout(() => setShowOnboarding(true), ONBOARDING_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);

  // "On this day" memory: best effort, never blocks or interrupts the composer.
  const userId = user?.id;
  useEffect(() => {
    if (status !== 'ready' || !userId) return undefined;
    let cancelled = false;
    const loadMemory = async () => {
      try {
        const res = await apiFetch(
          journalMemoryPath(window.location.search, import.meta.env.DEV),
        );
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled || !data?.memory?.entries?.length) return;
        setJournalMemory(data);
        setMemorySeen(readMemorySeenDate() === data.today);
      } catch {
        // Any failure simply means no chip.
      }
    };
    loadMemory();
    return () => {
      cancelled = true;
    };
  }, [status, userId]);

  // Writing Ideas load only for signed-in users; a failure just means an empty list.
  useEffect(() => {
    if (status !== 'ready' || !userId) return undefined;
    let cancelled = false;
    fetchWritingIdeas()
      .then((ideas) => {
        if (!cancelled) setWritingIdeas(ideas);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [status, userId]);

  useEffect(() => {
    const el = topicsRef.current;
    if (!el) return undefined;

    updateFadeEdges();
    const resizeObserver = new ResizeObserver(updateFadeEdges);
    resizeObserver.observe(el);
    return () => resizeObserver.disconnect();
  }, []);

  useEffect(() => {
    updateFadeEdges();
  }, [allTopics, canShowAddChip]);

  useEffect(() => {
    return () => {
      if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    };
  }, [imagePreviewUrl]);

  const handleTextChange = (e) => {
    const next = e.target.value;
    setText(next);
    if (!next.trim()) setOpenedIdea(null);
  };

  const clearComposer = () => {
    setText('');
    setSelectedTopics([]);
    setOpenedIdea(null);
  };

  const toggleTopic = (topic) => {
    setSelectedTopics((prev) => {
      if (prev.includes(topic)) {
        return prev.filter((item) => item !== topic);
      }
      if (prev.length >= MAX_JOURNAL_TOPICS) return prev;
      return [...prev, topic];
    });
  };

  const handleTopicHold = (topic) => {
    if (!canManageTopics) return;
    const custom = customTopics.find((item) => item.name === topic);
    if (!custom) {
      emitToast(t('journal.topicBuiltinReadonly'));
      return;
    }
    setTopicModal({ mode: 'rename', id: custom.id, name: custom.name });
  };

  topicHoldRef.current = handleTopicHold;

  const getChipPress = (topic) => {
    let handlers = chipPressRef.current.get(topic);
    if (!handlers) {
      handlers = createLongPressHandlers({
        onLongPress: () => topicHoldRef.current(topic),
      });
      chipPressRef.current.set(topic, handlers);
    }
    return handlers;
  };

  const handleTopicChipClick = (topic) => {
    const handlers = getChipPress(topic);
    if (handlers.consumeClickIfLongPress()) return;
    toggleTopic(topic);
  };

  const handleSaveTopicName = async (name) => {
    if (!topicModal || topicNameSaving) return;
    setTopicNameSaving(true);
    try {
      if (topicModal.mode === 'create') {
        await createTopic(name);
        emitToast(t('journal.topicCreateSuccess'));
      } else {
        const previousName = topicModal.name;
        await renameTopic(topicModal.id, name);
        setSelectedTopics((prev) =>
          prev.map((item) => (item === previousName ? name : item)),
        );
        emitToast(t('journal.topicRenameSuccess'));
      }
      setTopicModal(null);
    } catch (err) {
      emitToast(
        err.message
          || t(
            topicModal.mode === 'create'
              ? 'journal.topicCreateFailed'
              : 'journal.topicRenameFailed',
          ),
      );
    } finally {
      setTopicNameSaving(false);
    }
  };

  const clearImage = () => {
    setImageFile(null);
    setImagePreviewUrl('');
    if (cameraInputRef.current) cameraInputRef.current.value = '';
    if (libraryInputRef.current) libraryInputRef.current.value = '';
  };

  const handleImageSelected = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const validation = validateImageFile(file);
    if (!validation.valid) {
      emitToast(t(validation.messageKey));
      e.target.value = '';
      return;
    }

    setImagePreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
    setImageFile(file);
    setShowImageSourceSheet(false);
  };

  const transcribeImage = async () => {
    if (!imageFile || busy) return;

    setTranscribing(true);
    try {
      const prepared = await prepareImageForUpload(imageFile);
      if (prepared.size > MAX_UPLOAD_BYTES) {
        throw new Error(t('journal.imageTooLarge'));
      }

      const formData = new FormData();
      formData.append('image', prepared, 'journal-image.jpg');

      const res = await apiFetch('/auth/me/journal-entries/transcribe', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || t('journal.transcribeFailed'));
      }

      const transcribed = typeof data.text === 'string' ? data.text : '';
      setText((prev) => (prev.trim() ? `${prev.trimEnd()}\n\n${transcribed}` : transcribed));
      clearImage();
      emitToast(t('journal.transcribeSuccess'));
    } catch (err) {
      console.error('[journal transcribe]', err);
      emitToast(
        err.messageKey ? t(err.messageKey) : err.message || t('journal.transcribeFailed'),
      );
    } finally {
      setTranscribing(false);
    }
  };

  const saveEntry = async () => {
    const content = text.trim();
    if (!content || busy) return;

    const writingIdeaId = openedIdeaId;
    setSaving(true);
    try {
      const res = await apiFetch('/auth/me/journal-entries', {
        method: 'POST',
        body: writingIdeaId
          ? { content, topics: selectedTopics, writingIdeaId }
          : { content, topics: selectedTopics },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || t('journal.saveFailed'));
      }
      // The server deleted the idea with the entry.
      if (writingIdeaId) {
        setWritingIdeas((prev) => prev.filter((idea) => idea.id !== writingIdeaId));
      }
      clearComposer();
      emitToast(t('journal.saveSuccess'));
    } catch (err) {
      console.error('[journal POST]', err);
      emitToast(err.message || t('journal.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  // An Undo puts `typed` back in the field, above anything typed since, so nothing is dropped.
  const putTypedBack = (typed) =>
    setText((prev) => (prev.trim() ? `${typed.trimEnd()}\n${prev}` : typed));

  const undoSaveIdea = async (idea, typed) => {
    try {
      await deleteWritingIdea(idea.id);
    } catch (err) {
      emitToast(err.serverMessage || t('writingIdeas.deleteFailed'));
      return;
    }
    setWritingIdeas((prev) => prev.filter((item) => item.id !== idea.id));
    putTypedBack(typed);
  };

  const replaceIdea = (updated) =>
    setWritingIdeas((prev) =>
      prev.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)),
    );

  const undoUpdateIdea = async (id, oldContent, typed) => {
    try {
      replaceIdea(await updateWritingIdea(id, oldContent));
    } catch (err) {
      emitToast(err.serverMessage || t('writingIdeas.updateFailed'));
      return;
    }
    // The edited text goes back in the field with the idea opened again.
    putTypedBack(typed);
    setOpenedIdea({ id, content: oldContent });
    caretToEndRef.current = true;
  };

  // With an idea opened, the bulb rewords it instead of creating a new one.
  const updateIdea = async ({ id, content: oldContent }, typed) => {
    setSavingIdea(true);
    try {
      replaceIdea(await updateWritingIdea(id, typed.trim()));
      // Clearing the field releases the idea; keep anything typed while the request was in flight.
      if (textareaRef.current?.value === typed) {
        setText('');
        setOpenedIdea(null);
      }
      emitToast(t('writingIdeas.updated'), {
        durationMs: WRITING_IDEA_TOAST_MS,
        action: { label: t('writingIdeas.undo'), onAction: () => undoUpdateIdea(id, oldContent, typed) },
      });
    } catch (err) {
      // The text stays in the composer and the idea stays opened whatever went wrong.
      emitToast(err.serverMessage || t('writingIdeas.updateFailed'));
    } finally {
      setSavingIdea(false);
    }
  };

  const saveIdea = async () => {
    if (bulbMode !== 'save' || savingIdea || busy) return;
    const typed = text;
    if (openedIdea) return updateIdea(openedIdea, typed);
    setSavingIdea(true);
    try {
      const idea = await createWritingIdea(typed.trim());
      setWritingIdeas((prev) => [idea, ...prev]);
      // Only clear what was saved; keep anything typed while the request was in flight.
      setText((prev) => (prev === typed ? '' : prev));
      emitToast(t('writingIdeas.saved'), {
        durationMs: WRITING_IDEA_TOAST_MS,
        action: {
          label: t('writingIdeas.undo'),
          onAction: () => undoSaveIdea(idea, typed),
        },
      });
    } catch (err) {
      // The text stays in the composer whatever went wrong.
      emitToast(err.serverMessage || t('writingIdeas.saveFailed'));
    } finally {
      setSavingIdea(false);
    }
  };

  const handleBulb = () => {
    if (bulbMode === 'save') saveIdea();
    else if (bulbMode === 'list') setShowIdeas(true);
  };

  const closeIdeas = useCallback(() => {
    setShowIdeas(false);
    bulbRef.current?.focus();
  }, []);

  // Never leave an empty sheet open. The bulb is inert with no ideas, so focus goes to the composer.
  useEffect(() => {
    if (!showIdeas || writingIdeas.length > 0) return;
    setShowIdeas(false);
    textareaRef.current?.focus();
  }, [showIdeas, writingIdeas.length]);

  const openIdea = (idea) => {
    setShowIdeas(false);
    setOpenedIdea({ id: idea.id, content: idea.content });
    caretToEndRef.current = true;
    setText(`${idea.content}\n`);
  };

  // Newest first, as the server lists them; a restored idea lands where it was.
  const undoDeleteIdea = async (idea) => {
    let restored;
    try {
      restored = await restoreWritingIdea(idea);
    } catch (err) {
      emitToast(err.serverMessage || t('writingIdeas.restoreFailed'));
      return;
    }
    setWritingIdeas((prev) =>
      [...prev.filter((item) => item.id !== restored.id), restored].sort(
        (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
      ),
    );
  };

  const deleteIdea = async (idea) => {
    let erased;
    try {
      // The server's copy may be newer than the one shown here (reworded on another device).
      erased = (await deleteWritingIdea(idea.id)) ?? idea;
    } catch (err) {
      emitToast(err.serverMessage || t('writingIdeas.deleteFailed'));
      return;
    }
    setWritingIdeas((prev) => prev.filter((item) => item.id !== idea.id));
    if (openedIdeaId === idea.id) setOpenedIdea(null);
    emitToast(t('writingIdeas.deleted'), {
      durationMs: WRITING_IDEA_TOAST_MS,
      action: { label: t('writingIdeas.undo'), onAction: () => undoDeleteIdea(erased) },
    });
  };

  const bulbLabel =
    bulbMode === 'list'
      ? t('writingIdeas.showList', { count: writingIdeas.length })
      : openedIdeaId
        ? t('writingIdeas.update')
        : t('writingIdeas.save');

  const handleComplete = () => {
    if (!text.trim() || busy || status === 'loading') return;

    if (!user) {
      setShowGuestModal(true);
      return;
    }

    saveEntry();
  };

  const closeOnboarding = () => {
    // Point first-time visitors to where the slideshow went; replays stay quiet.
    if (localStorage.getItem(JOURNAL_ONBOARDING_SEEN_KEY) === null) setPulseHelp(true);
    localStorage.setItem(JOURNAL_ONBOARDING_SEEN_KEY, 'true');
    setShowOnboarding(false);
    helpButtonRef.current?.focus();
  };

  const openOnboarding = () => {
    setPulseHelp(false);
    setShowOnboarding(true);
  };

  const openMemory = () => {
    writeMemorySeenDate(journalMemory.today);
    setMemorySeen(true);
    setShowMemory(true);
  };

  const closeMemory = useCallback(() => {
    setShowMemory(false);
    memoryChipRef.current?.focus();
  }, []);

  const handleGuestLogin = () => {
    setShowGuestModal(false);
    navigate('/login');
  };

  const requestFirstReflection = async () => {
    const content = text.trim();
    if (content.length < FIRST_REFLECTION_MIN_CHARS || busy) return;

    setShowGuestModal(false);
    setReflectionReady(false);
    setReflecting(true);
    try {
      const res = await apiFetch('/journal/first-reflection', {
        method: 'POST',
        body: { content },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.reflection) {
        throw new Error(data.message || t('journal.reflectionFailed'));
      }
      saveFirstReflection(data.reflection);
      setReflectionReady(true);
    } catch (err) {
      // The entry stays in the composer; never log it.
      setReflecting(false);
      emitToast(err.message || t('journal.reflectionFailed'));
    }
  };

  const finishFirstReflection = useCallback(() => {
    setText('');
    setSelectedTopics([]);
    navigate('/journal/first-reflection');
  }, [navigate]);

  return (
    <div className="journal-page">
      <Navigation />
      {reflecting && (
        <JournalSummaryLoadingScreen
          ready={reflectionReady}
          readingCopyKey="summary.taskReadingFirst"
          onDone={finishFirstReflection}
        />
      )}
      <main className="journal-page__main" hidden={reflecting}>
        <div className="journal-page__prompt-row">
          <div className="journal-page__prompt-cluster">
            {journalMemory && (
              <div className="journal-page__memory">
                <JournalMemoryChip
                  ref={memoryChipRef}
                  horizon={journalMemory.memory.horizon}
                  seen={memorySeen}
                  onOpen={openMemory}
                />
              </div>
            )}
            <h1 className="journal-page__prompt">{t('journal.prompt')}</h1>
            <OnboardingHelpButton
              ref={helpButtonRef}
              label={t('journalOnboarding.open')}
              pulse={pulseHelp}
              onClick={openOnboarding}
            />
          </div>
        </div>

        <div className="journal-page__composer">
          <div className="journal-page__topics-block">
            {canShowAddChip && (
              <button
                type="button"
                className="journal-page__topic-add"
                onClick={() => setTopicModal({ mode: 'create' })}
                disabled={busy}
                aria-label={t('journal.addTopic')}
              >
                +
              </button>
            )}
            <div
              ref={topicsRef}
              onScroll={updateFadeEdges}
              className={`journal-page__topics${
                fadeEdges.left ? ' journal-page__topics--fade-left' : ''
              }${fadeEdges.right ? ' journal-page__topics--fade-right' : ''}`}
              role="group"
              aria-label={t('journal.topicsLabel')}
              style={{
                '--topic-cols': Math.max(1, Math.ceil(allTopics.length / 2)),
              }}
            >
              {allTopics.map((topic) => {
                const selected = selectedTopics.includes(topic);
                const disabled = busy || (!selected && topicLimitReached);
                const press = getChipPress(topic);
                return (
                  <button
                    key={topic}
                    type="button"
                    className={`journal-page__topic-chip${selected ? ' journal-page__topic-chip--selected' : ''}`}
                    onClick={() => handleTopicChipClick(topic)}
                    onPointerDown={canManageTopics ? press.onPointerDown : undefined}
                    onPointerUp={canManageTopics ? press.onPointerUp : undefined}
                    onPointerLeave={canManageTopics ? press.onPointerLeave : undefined}
                    onPointerCancel={canManageTopics ? press.onPointerCancel : undefined}
                    onContextMenu={canManageTopics ? press.onContextMenu : undefined}
                    onKeyDown={(event) => {
                      if (!canManageTopics || event.key !== 'Enter' || !event.shiftKey) {
                        return;
                      }
                      event.preventDefault();
                      handleTopicHold(topic);
                    }}
                    disabled={disabled}
                    aria-pressed={selected}
                  >
                    {topicLabel(topic)}
                  </button>
                );
              })}
            </div>
          </div>

          <textarea
            ref={textareaRef}
            className="journal-page__textarea"
            value={text}
            onChange={handleTextChange}
            placeholder={t('journal.placeholder')}
            aria-label={t('journal.textLabel')}
            maxLength={user ? MAX_ENTRY_CHARS : FIRST_REFLECTION_MAX_CHARS}
            disabled={busy}
          />

          {canUseImages && (
            <div className="journal-page__scan">
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                className="journal-page__file-input"
                id="journal-image-camera-input"
                onChange={handleImageSelected}
                disabled={busy}
              />
              <input
                ref={libraryInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="journal-page__file-input"
                id="journal-image-library-input"
                onChange={handleImageSelected}
                disabled={busy}
              />
              {!imagePreviewUrl ? (
                <div ref={scanTriggerRef} className="journal-page__scan-trigger">
                  {showImageSourceSheet && (
                    <JournalImageSourceSheet
                      anchorRef={scanTriggerRef}
                      onClose={() => setShowImageSourceSheet(false)}
                      onChooseCamera={() => cameraInputRef.current?.click()}
                      onChooseLibrary={() => libraryInputRef.current?.click()}
                    />
                  )}
                  <button
                    type="button"
                    className="journal-page__scan-button journal-page__scan-button--picker"
                    onClick={() => setShowImageSourceSheet((open) => !open)}
                    disabled={busy}
                    aria-label={t('journal.scanAria')}
                    aria-haspopup="menu"
                    aria-expanded={showImageSourceSheet}
                    aria-controls="journal-image-source-menu"
                  >
                    <span className="journal-page__scan-label">{t('journal.scan')}</span>
                    <span className="journal-page__scan-icon" aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <div className="journal-page__scan-preview">
                  <img
                    src={imagePreviewUrl}
                    alt={t('journal.scanPreviewAlt')}
                    className="journal-page__scan-image"
                  />
                  {transcribing ? (
                    <p
                      className="journal-page__scan-status"
                      role="status"
                      aria-live="polite"
                    >
                      {t('journal.transcribing')}
                    </p>
                  ) : (
                    <div className="journal-page__scan-actions">
                      <button
                        type="button"
                        className="journal-page__scan-button"
                        onClick={transcribeImage}
                        disabled={busy}
                      >
                        {t('journal.transcribe')}
                      </button>
                      <button
                        type="button"
                        className="journal-page__scan-button journal-page__scan-button--secondary"
                        onClick={clearImage}
                        disabled={busy}
                      >
                        {t('journal.cancel')}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {signedIn && showWritingIdeaCounter(text) && (
            <p
              className={`journal-page__idea-counter${
                writingIdeaLength(text) > WRITING_IDEA_MAX_CHARS
                  ? ' journal-page__idea-counter--over'
                  : ''
              }`}
            >
              {t('writingIdeas.counter', {
                count: writingIdeaLength(text),
                max: WRITING_IDEA_MAX_CHARS,
              })}
            </p>
          )}

          <div className="journal-page__complete-row">
            <button
              type="button"
              className="journal-page__complete-button"
              onClick={handleComplete}
              disabled={!text.trim() || busy || status === 'loading'}
            >
              {saving ? t('journal.saving') : t('journal.complete')}
            </button>
            <WritingIdeaBulb
              ref={bulbRef}
              mode={bulbMode}
              label={bulbLabel}
              onClick={handleBulb}
              disabled={busy || savingIdea}
            />
          </div>
          <Link
            to="/journal/history"
            className="journal-page__history-link"
            aria-label={t('journal.viewHistory')}
          >
            <span className="journal-page__history-icon" aria-hidden="true" />
            <span className="journal-page__history-label">{t('journal.history')}</span>
          </Link>
        </div>
      </main>

      {topicModal && (
        <JournalTopicNameModal
          key={topicModal.mode === 'create' ? 'create' : topicModal.id}
          title={
            topicModal.mode === 'create'
              ? t('journal.newTopicTitle')
              : t('journal.renameTopicTitle')
          }
          initialName={topicModal.mode === 'rename' ? topicModal.name : ''}
          submitLabel={t('journal.topicSave')}
          existingNames={customTopics
            .map((topic) => topic.name)
            .filter((name) => topicModal.mode !== 'rename' || name !== topicModal.name)}
          onClose={() => {
            if (!topicNameSaving) setTopicModal(null);
          }}
          onSave={handleSaveTopicName}
          saving={topicNameSaving}
        />
      )}

      {showMemory && journalMemory && (
        <JournalMemorySheet memory={journalMemory.memory} onClose={closeMemory} />
      )}

      {showIdeas && (
        <WritingIdeasSheet
          ideas={writingIdeas}
          onOpen={openIdea}
          onDelete={deleteIdea}
          onClose={closeIdeas}
        />
      )}

      {showOnboarding && <JournalOnboarding onClose={closeOnboarding} />}

      {showGuestModal && (
        <JournalConfirmModal
          labelledById="journal-guest-modal-title"
          title={t('journal.guestTitle')}
          text={t('journal.guestText')}
          note={
            canRequestReflection
              ? t('journal.guestReflectDisclosure')
              : t('journal.guestReflectMin', {
                  min: FIRST_REFLECTION_MIN_CHARS,
                  count: guestCharCount,
                })
          }
          onClose={() => setShowGuestModal(false)}
          primary={{
            label: t('journal.guestReflect'),
            onClick: requestFirstReflection,
            disabled: !canRequestReflection,
          }}
          secondary={{ label: t('journal.guestLogin'), onClick: handleGuestLogin }}
          closeText={t('journal.close')}
        />
      )}
    </div>
  );
};

export default Journal;
