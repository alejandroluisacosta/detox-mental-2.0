import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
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
import { MAX_CUSTOM_JOURNAL_TOPICS } from '../../data/journalTopics.js';
import { THREAD_QUERY_PARAM } from '../../data/journalThreads.js';
import {
  canSelectJournalTopic,
  sourceTopicOf,
  toggleJournalTopic,
} from '../../utils/journalTopics.js';
import {
  EMPTY_SOURCE_FIELDS,
  buildSourcePayload,
  fieldsFromSavedSource,
  sourceKindOfTopic,
} from '../../utils/journalSource.js';
import { getTopicsFadeEdges } from '../../utils/journalTopicsFade.js';
import {
  FIRST_REFLECTION_MAX_CHARS,
  FIRST_REFLECTION_MIN_CHARS,
  saveFirstReflection,
} from '../../utils/firstReflection.js';
import {
  EMPTY_COMPOSER,
  appendText,
  openIdeaIn,
  putBack,
  releaseIdea,
  takeOutSaved,
  typeText,
} from '../../utils/journalComposer.js';
import { createLongPressHandlers } from '../../utils/longPress.js';
import {
  journalMemoryPath,
  readMemorySeenDate,
  writeMemorySeenDate,
} from '../../utils/journalMemory.js';
import JournalConfirmModal from '../../Components/JournalConfirmModal/JournalConfirmModal.jsx';
import JournalSourcePage from '../../Components/JournalSourcePage/JournalSourcePage.jsx';
import JournalImageSourceSheet from '../../Components/JournalImageSourceSheet/JournalImageSourceSheet.jsx';
import JournalTopicNameModal from '../../Components/JournalTopicNameModal/JournalTopicNameModal.jsx';
import OnboardingHelpButton from '../../Components/OnboardingHelpButton/OnboardingHelpButton.jsx';
import JournalMemoryChip from '../../Components/JournalMemoryChip/JournalMemoryChip.jsx';
import JournalMemorySheet from '../../Components/JournalMemorySheet/JournalMemorySheet.jsx';
import JournalThreadSheet from '../../Components/JournalThreadSheet/JournalThreadSheet.jsx';
import SpoolIcon from '../../Components/SpoolIcon/SpoolIcon.jsx';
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

// An idea toast outlives the page that showed it. Its Undo acts on the journal now on screen, if any.
let mountedJournal = null;
// The save the composer is running, if any. An Undo tapped meanwhile waits for it, so the two do
// not race on the server. Resolves with the id of the idea it reworded, if it did.
let runningSave = null;
const trackSave = async (save) => {
  runningSave = save;
  await save;
  if (runningSave === save) runningSave = null;
};

const Journal = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { user, status } = useAuth();
  const { customTopics, allTopics, createTopic, renameTopic, deleteTopic, refreshTopics } =
    useJournalTopics();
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
  const handedUndoRef = useRef(null);
  const threadPillRef = useRef(null);
  // `idea` is the Writing Idea whose text was put in the field. Its content is what an update's
  // Undo puts back; its id is sent with the entry.
  const [composer, setComposer] = useState(EMPTY_COMPOSER);
  const { text, idea: openedIdea } = composer;
  const openedIdeaId = openedIdea?.id ?? null;
  const [selectedTopics, setSelectedTopics] = useState([]);
  const [sourceFields, setSourceFields] = useState(EMPTY_SOURCE_FIELDS);
  const [savedSources, setSavedSources] = useState({ kind: null, sources: [] });
  const [saving, setSaving] = useState(false);
  const [showGuestModal, setShowGuestModal] = useState(false);
  const [imageFile, setImageFile] = useState(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState('');
  const [transcribing, setTranscribing] = useState(false);
  const [fadeEdges, setFadeEdges] = useState({ left: false, right: false });
  const [topicModal, setTopicModal] = useState(null);
  const [topicNameSaving, setTopicNameSaving] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(null);
  const [topicDeleting, setTopicDeleting] = useState(false);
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
  const [savingIdea, setSavingIdea] = useState(false);
  const [loadedThread, setLoadedThread] = useState(null);
  const [showThread, setShowThread] = useState(false);

  // Thread mode: the route names a thread, and the composer adds its next Step.
  const threadId = status === 'ready' && user ? searchParams.get(THREAD_QUERY_PARAM) : null;
  const threadMode = !!threadId;
  const thread = loadedThread?.id === threadId ? loadedThread : null;
  const canUseImages = status === 'ready' && !!user;
  const canManageTopics = status === 'ready' && !!user && !threadMode;
  const canShowAddChip =
    canManageTopics && customTopics.length < MAX_CUSTOM_JOURNAL_TOPICS;
  const busy = saving || transcribing || reflecting;
  const guestCharCount = text.trim().length;
  const canRequestReflection = guestCharCount >= FIRST_REFLECTION_MIN_CHARS;
  const signedIn = status === 'ready' && !!user;
  const bulbMode = writingIdeaBulbMode({ signedIn, text, ideaCount: writingIdeas.length });
  // A Step takes its thread's Topics and never has a Source.
  const shownTopics = threadMode ? thread?.topics ?? [] : selectedTopics;
  const sourceTopic = threadMode ? null : sourceTopicOf(selectedTopics);
  const sourceKind = sourceKindOfTopic(sourceTopic);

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
  }, [composer]);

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
    if (!threadId) return undefined;
    let cancelled = false;
    const leaveThreadMode = (messageKey) => {
      if (cancelled) return;
      emitToast(t(messageKey));
      navigate('/journal', { replace: true });
    };
    const loadThread = async () => {
      try {
        const res = await apiFetch('/auth/me/journal-threads');
        if (!res.ok) throw new Error('threads request failed');
        const data = await res.json();
        const found = data?.threads?.find((candidate) => candidate.id === threadId);
        if (!found) {
          leaveThreadMode('threads.notFound');
          return;
        }
        if (!cancelled) setLoadedThread(found);
      } catch (err) {
        console.error('[journal-threads GET]', err);
        leaveThreadMode('threads.loadFailed');
      }
    };
    loadThread();
    return () => {
      cancelled = true;
    };
    // `t` changes with the locale; reloading the thread for that is not wanted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threadId, navigate]);

  useEffect(() => {
    if (status !== 'ready' || !userId || !sourceKind) return undefined;
    let cancelled = false;
    const loadSavedSources = async () => {
      try {
        const res = await apiFetch(`/auth/me/journal-sources?kind=${sourceKind}`);
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) setSavedSources({ kind: sourceKind, sources: data?.sources ?? [] });
      } catch {
        // Without the list the field is still free text.
      }
    };
    loadSavedSources();
    return () => {
      cancelled = true;
    };
  }, [status, userId, sourceKind]);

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
    setComposer((prev) => typeText(prev, next));
  };

  const toggleTopic = (topic) => {
    const next = toggleJournalTopic(selectedTopics, topic);
    setSelectedTopics(next);
    // The title page belongs to its topic: deselecting or switching discards it.
    if (sourceTopicOf(next) !== sourceTopic) setSourceFields(EMPTY_SOURCE_FIELDS);
  };

  const updateSourceField = (name, value) =>
    setSourceFields((prev) => ({ ...prev, [name]: value }));

  const pickSavedSource = (source) =>
    setSourceFields((prev) => ({ ...prev, ...fieldsFromSavedSource(source) }));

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

  const handleRequestDeleteTopic = async () => {
    if (!topicModal || topicModal.mode !== 'rename' || topicNameSaving) return;
    const { id, name } = topicModal;
    let topics;
    try {
      topics = await refreshTopics();
    } catch (err) {
      console.error('[journal-topics refresh]', err);
    }
    // A cached count could understate how many entries lose the tag for good.
    if (!topics) {
      emitToast(t('journal.topicDeleteFailed'));
      return;
    }
    const current = topics.find((item) => item.id === id);
    if (!current) {
      setTopicModal(null);
      emitToast(t('journal.topicDeleteFailed'));
      return;
    }
    setTopicModal(null);
    setDeleteConfirm({ id, name, entryCount: current.entryCount });
  };

  const handleConfirmDeleteTopic = async () => {
    if (!deleteConfirm || topicDeleting) return;
    setTopicDeleting(true);
    try {
      await deleteTopic(deleteConfirm.id);
      setSelectedTopics((prev) => prev.filter((item) => item !== deleteConfirm.name));
      emitToast(t('journal.topicDeleteSuccess'));
      setDeleteConfirm(null);
    } catch (err) {
      emitToast(err.message || t('journal.topicDeleteFailed'));
    } finally {
      setTopicDeleting(false);
    }
  };

  const deleteConfirmText = (count) => {
    if (count === 0) return t('journal.deleteTopicTextNone');
    if (count === 1) return t('journal.deleteTopicTextOne');
    return t('journal.deleteTopicTextMany', { count });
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
      setComposer((prev) => appendText(prev, transcribed));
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

  const dropIdea = (id) => setWritingIdeas((prev) => prev.filter((idea) => idea.id !== id));

  const saveStep = async () => {
    const content = text.trim();
    if (!content || busy || !thread) return;

    const writingIdeaId = openedIdeaId;
    setSaving(true);
    try {
      const res = await apiFetch(`/auth/me/journal-threads/${encodeURIComponent(thread.id)}/steps`, {
        method: 'POST',
        body: { content, ...(writingIdeaId && { writingIdeaId }) },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || t('journal.saveFailed'));
      dropIdea(writingIdeaId);
      setComposer((prev) => takeOutSaved(prev, text, writingIdeaId));
      setShowThread(false);
      emitToast(
        t('threads.stepSaved', { step: data.entry?.thread?.step ?? '', name: thread.name }),
      );
      navigate('/journal', { replace: true });
    } catch (err) {
      console.error('[journal-threads steps POST]', err);
      emitToast(err.message || t('journal.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const saveEntry = async () => {
    const content = text.trim();
    if (!content || busy) return;

    const writingIdeaId = openedIdeaId;
    setSaving(true);
    try {
      const source = buildSourcePayload(sourceTopic, sourceFields);
      const res = await apiFetch('/auth/me/journal-entries', {
        method: 'POST',
        body: {
          content,
          topics: selectedTopics,
          ...(source && { source }),
          ...(writingIdeaId && { writingIdeaId }),
        },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || t('journal.saveFailed'));
      }
      // The server deleted the idea with the entry.
      dropIdea(writingIdeaId);
      setComposer((prev) => takeOutSaved(prev, text, writingIdeaId));
      setSelectedTopics([]);
      setSourceFields(EMPTY_SOURCE_FIELDS);
      emitToast(t('journal.saveSuccess'));
    } catch (err) {
      console.error('[journal POST]', err);
      emitToast(err.message || t('journal.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  // `reworded` is the idea with its old wording back, or null when a save was undone.
  const applyUndo = ({ typed, ideaId, reworded = null }) => {
    if (reworded) {
      replaceIdea(reworded);
      caretToEndRef.current = true;
    } else {
      dropIdea(ideaId);
    }
    setComposer((prev) => {
      const next = putBack(prev, typed, ideaId);
      return reworded
        ? { ...next, idea: { id: reworded.id, content: reworded.content } }
        : releaseIdea(next, ideaId);
    });
  };

  // With no journal on screen, go back to it and hand it the text.
  const finishUndo = (undoneIdea) => {
    if (mountedJournal) mountedJournal.applyUndo(undoneIdea);
    else navigate('/journal', { state: { undoneIdea } });
  };

  // Newest first, as the server lists them; a restored idea lands where it was.
  const listRestoredIdea = (restored) =>
    setWritingIdeas((prev) =>
      [...prev.filter((item) => item.id !== restored.id), restored].sort(
        (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
      ),
    );

  useEffect(() => {
    mountedJournal = { applyUndo, listRestoredIdea };
    return () => {
      mountedJournal = null;
    };
    // The callbacks only set state, so the first render's are as good as any.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const undoneIdea = location.state?.undoneIdea;
    if (!undoneIdea || handedUndoRef.current === undoneIdea) return;
    handedUndoRef.current = undoneIdea;
    applyUndo(undoneIdea);
    // Taken out of the history entry, so Back or a reload does not bring the text again.
    navigate('/journal', { replace: true });
    // Runs once per handed-over undo; the callbacks only set state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state]);

  const undoSaveIdea = async (idea, typed) => {
    // Reworded since: erasing it now would lose the new wording, which has its own Undo.
    if ((await runningSave) === idea.id) return;
    try {
      await deleteWritingIdea(idea.id);
    } catch (err) {
      emitToast(err.serverMessage || t('writingIdeas.deleteFailed'));
      return;
    }
    finishUndo({ typed, ideaId: idea.id });
  };

  const replaceIdea = (updated) =>
    setWritingIdeas((prev) =>
      prev.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)),
    );

  const undoUpdateIdea = async (id, oldContent, typed) => {
    if ((await runningSave) === id) return;
    let reworded;
    try {
      reworded = await updateWritingIdea(id, oldContent);
    } catch (err) {
      emitToast(err.serverMessage || t('writingIdeas.updateFailed'));
      return;
    }
    // The edited text goes back in the field with the idea opened again.
    finishUndo({ typed, ideaId: id, reworded });
  };

  // With an idea opened, the bulb rewords it instead of creating a new one. Returns its id once done.
  const updateIdea = async ({ id, content: oldContent }, typed) => {
    setSavingIdea(true);
    try {
      replaceIdea(await updateWritingIdea(id, typed.trim()));
      setComposer((prev) => takeOutSaved(prev, typed, id));
      emitToast(t('writingIdeas.updated'), {
        durationMs: WRITING_IDEA_TOAST_MS,
        action: { label: t('writingIdeas.undo'), onAction: () => undoUpdateIdea(id, oldContent, typed) },
      });
      return id;
    } catch (err) {
      // The text stays in the composer and the idea stays opened whatever went wrong.
      emitToast(err.serverMessage || t('writingIdeas.updateFailed'));
      return null;
    } finally {
      setSavingIdea(false);
    }
  };

  const saveIdea = async () => {
    const typed = text;
    setSavingIdea(true);
    try {
      const idea = await createWritingIdea(typed.trim());
      setWritingIdeas((prev) => [idea, ...prev]);
      setComposer((prev) => takeOutSaved(prev, typed));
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
    if (bulbMode === 'list') setShowIdeas(true);
    if (bulbMode !== 'save' || savingIdea || busy) return;
    trackSave(openedIdea ? updateIdea(openedIdea, text) : saveIdea());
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
    caretToEndRef.current = true;
    setComposer((prev) => openIdeaIn(prev, idea));
  };

  const undoDeleteIdea = async (idea) => {
    let restored;
    try {
      restored = await restoreWritingIdea(idea);
    } catch (err) {
      emitToast(err.serverMessage || t('writingIdeas.restoreFailed'));
      return;
    }
    // On another page there is no list to update; the journal loads it again when opened.
    mountedJournal?.listRestoredIdea(restored);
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
    dropIdea(idea.id);
    setComposer((prev) => releaseIdea(prev, idea.id));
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

    trackSave(threadMode ? saveStep() : saveEntry());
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

  const closeThread = useCallback(() => {
    setShowThread(false);
    threadPillRef.current?.focus();
  }, []);

  const closeMemory = useCallback(() => {
    setShowMemory(false);
    memoryChipRef.current?.focus();
  }, []);

  const replaceMemoryEntry = (step) =>
    setJournalMemory((prev) => ({
      ...prev,
      memory: {
        ...prev.memory,
        entries: prev.memory.entries.map((entry) =>
          entry.id === step.id ? { ...entry, ...step } : entry,
        ),
      },
    }));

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
    setComposer(EMPTY_COMPOSER);
    setSelectedTopics([]);
    setSourceFields(EMPTY_SOURCE_FIELDS);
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
        <div
          className={`journal-page__prompt-row${
            threadMode ? ' journal-page__prompt-row--thread' : ''
          }`}
        >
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
            <h1 className="journal-page__prompt">
              {t(threadMode ? 'threads.nextStepPrompt' : 'journal.prompt')}
            </h1>
            <OnboardingHelpButton
              ref={helpButtonRef}
              label={t('journalOnboarding.open')}
              pulse={pulseHelp}
              onClick={openOnboarding}
            />
          </div>
        </div>

        {threadMode && (
          <div className="journal-page__thread-row">
            {thread && (
              <button
                ref={threadPillRef}
                type="button"
                className="journal-page__thread-pill"
                onClick={() => setShowThread(true)}
                aria-haspopup="dialog"
                aria-label={t('threads.openThread', { name: thread.name })}
              >
                <SpoolIcon size={20} />
                <span className="journal-page__thread-name">{thread.name}</span>
                <span className="journal-page__thread-chevron" aria-hidden="true" />
              </button>
            )}
            {thread && (
              <button
                type="button"
                className="journal-page__thread-exit"
                onClick={() => navigate('/journal', { replace: true })}
                disabled={busy}
                aria-label={t('threads.leave')}
              >
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 12 12"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  aria-hidden="true"
                  focusable="false"
                >
                  <path d="M2 2l8 8M10 2l-8 8" />
                </svg>
              </button>
            )}
          </div>
        )}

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
              }${fadeEdges.right ? ' journal-page__topics--fade-right' : ''}${
                threadMode ? ' journal-page__topics--locked' : ''
              }`}
              role="group"
              aria-label={t('journal.topicsLabel')}
              style={{
                '--topic-cols': Math.max(1, Math.ceil(allTopics.length / 2)),
              }}
            >
              {allTopics.map((topic) => {
                const selected = shownTopics.includes(topic);
                const disabled =
                  threadMode || busy || !canSelectJournalTopic(selectedTopics, topic);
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

          {sourceTopic && (
            <JournalSourcePage
              key={sourceTopic}
              kind={sourceKind}
              values={sourceFields}
              onChange={updateSourceField}
              savedSources={savedSources.kind === sourceKind ? savedSources.sources : []}
              onPickSaved={pickSavedSource}
              autoFocus={!text.trim()}
              disabled={busy}
            />
          )}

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
              disabled={
                !text.trim() || busy || status === 'loading' || (threadMode && !thread)
              }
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
          onDelete={topicModal.mode === 'rename' ? handleRequestDeleteTopic : undefined}
          saving={topicNameSaving}
        />
      )}

      {showThread && thread && <JournalThreadSheet thread={thread} onClose={closeThread} />}

      {deleteConfirm && (
        <JournalConfirmModal
          labelledById="journal-delete-topic-title"
          title={t('journal.deleteTopicTitle')}
          text={deleteConfirmText(deleteConfirm.entryCount)}
          onClose={() => {
            if (!topicDeleting) setDeleteConfirm(null);
          }}
          primary={{
            label: t('journal.deleteTopicConfirm'),
            onClick: handleConfirmDeleteTopic,
            disabled: topicDeleting,
          }}
          secondary={{
            label: t('journal.cancel'),
            onClick: () => setDeleteConfirm(null),
            disabled: topicDeleting,
          }}
        />
      )}

      {showMemory && journalMemory && (
        <JournalMemorySheet
          memory={journalMemory.memory}
          onClose={closeMemory}
          onEntryChange={replaceMemoryEntry}
        />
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
