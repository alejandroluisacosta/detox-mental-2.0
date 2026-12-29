import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Navigation from '../../Components/Navigation/Navigation.jsx';
import DemoModeToggle from '../../Components/DemoModeToggle/DemoModeToggle.jsx';
import LoadingStatus from '../../Components/LoadingStatus/LoadingStatus.jsx';
import JournalTopicsEditor from '../../Components/JournalTopicsEditor/JournalTopicsEditor.jsx';
import JournalThreadLine from '../../Components/JournalThreadLine/JournalThreadLine.jsx';
import JournalThreadNameModal from '../../Components/JournalThreadNameModal/JournalThreadNameModal.jsx';
import JournalConfirmModal from '../../Components/JournalConfirmModal/JournalConfirmModal.jsx';
import { useAuth } from '../../Context/AuthContext.jsx';
import { useDemoMode } from '../../Context/DemoModeContext.jsx';
import { useLocale } from '../../Context/LocaleContext.jsx';
import { apiFetch } from '../../api/client.js';
import { THREAD_QUERY_PARAM } from '../../data/journalThreads.js';
import { emitToast } from '../../lib/toastBus.js';
import { formatLocaleDate } from '../../utils/locale.js';
import './JournalThreads.css';

// Matches the grid-template-rows transition in JournalThreads.css.
const EXPAND_MS = 350;
const SEARCH_DEBOUNCE_MS = 250;
const ACTIVITY_DATE = { day: 'numeric', month: 'short', year: 'numeric' };
const STEP_DATE = { day: 'numeric', month: 'short' };

const prefersReducedMotion = () =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const ThreadComposer = ({ thread, draft, saving, onChange, onCancel, onSubmit }) => {
  const { t } = useLocale();
  const textareaRef = useRef(null);

  useEffect(() => {
    textareaRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <form
      className="journal-threads__composer"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <textarea
        ref={textareaRef}
        className="journal-threads__draft"
        aria-label={t('threads.draftLabel', { name: thread.name })}
        placeholder={t('threads.nextStepPrompt')}
        value={draft}
        onChange={(event) => onChange(event.target.value)}
        disabled={saving}
      />
      <div className="journal-threads__composer-actions">
        <button
          type="button"
          className="journal-threads__cancel"
          onClick={onCancel}
          disabled={saving}
        >
          {t('threads.cancel')}
        </button>
        <button
          type="submit"
          className="journal-threads__complete"
          disabled={saving || !draft.trim()}
        >
          {saving ? t('threads.saving') : t('threads.complete')}
        </button>
      </div>
    </form>
  );
};

const JournalThreads = () => {
  const { user, status } = useAuth();
  const { demoMode } = useDemoMode();
  const { locale, t, topicLabel } = useLocale();
  const [searchParams] = useSearchParams();
  const linkedThreadId = searchParams.get(THREAD_QUERY_PARAM);
  const [threads, setThreads] = useState([]);
  const [loading, setLoading] = useState(false);
  const [openId, setOpenId] = useState(null);
  // A card that is closing keeps its Steps mounted until the collapse finishes.
  const [closingId, setClosingId] = useState(null);
  // Unsaved Steps by thread id. A thread with an entry here shows its composer when open.
  const [drafts, setDrafts] = useState({});
  const [savingStep, setSavingStep] = useState(false);
  const [topicsThreadId, setTopicsThreadId] = useState(null);
  const [savingTopics, setSavingTopics] = useState(false);
  const [renameThreadId, setRenameThreadId] = useState(null);
  const [renaming, setRenaming] = useState(false);
  const [deleteThreadId, setDeleteThreadId] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [query, setQuery] = useState('');
  // Ids the server matched, tagged with their term: the last answer stays up while the next loads.
  const [matches, setMatches] = useState(null);
  const endRef = useRef(null);
  const closeTimer = useRef(null);
  const scrollTimer = useRef(null);
  const signedIn = !demoMode && status === 'ready' && !!user;
  const term = query.trim();
  const isHidden = (threadId) => !!term && !!matches && !matches.ids.has(threadId);
  const nothingMatches = matches?.term === term && threads.every((thread) => isHidden(thread.id));

  useEffect(
    () => () => {
      clearTimeout(closeTimer.current);
      clearTimeout(scrollTimer.current);
    },
    [],
  );

  // Scheduled from an effect so the open card's end marker is committed first.
  const [scrollRequest, setScrollRequest] = useState(null);
  const scrollToDot = (delay) => setScrollRequest({ delay });

  useEffect(() => {
    if (!scrollRequest) return;
    const reduced = prefersReducedMotion();
    clearTimeout(scrollTimer.current);
    scrollTimer.current = setTimeout(
      () => {
        endRef.current?.scrollIntoView({ block: 'end', behavior: reduced ? 'auto' : 'smooth' });
      },
      reduced ? 0 : scrollRequest.delay,
    );
  }, [scrollRequest]);

  useEffect(() => {
    setThreads([]);
    setOpenId(null);
    setClosingId(null);
    setDrafts({});
    setTopicsThreadId(null);
    setRenameThreadId(null);
    setDeleteThreadId(null);
    setLoading(false);
    setQuery('');
    setMatches(null);
    if (!signedIn) return undefined;

    let cancelled = false;
    const loadThreads = async () => {
      setLoading(true);
      try {
        const res = await apiFetch('/auth/me/journal-threads');
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.message || t('threads.listLoadFailed'));
        if (cancelled) return;
        const loaded = Array.isArray(data.threads) ? data.threads : [];
        setThreads(loaded);
        if (linkedThreadId && loaded.some((thread) => thread.id === linkedThreadId)) {
          setOpenId(linkedThreadId);
          scrollToDot(0);
        }
      } catch (err) {
        console.error('[journal-threads GET]', err);
        if (!cancelled) emitToast(err.message || t('threads.listLoadFailed'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadThreads();
    return () => {
      cancelled = true;
    };
    // The linked thread is read once per load, not followed afterwards.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn, t]);

  useEffect(() => {
    if (!signedIn || !term) return undefined;

    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch(`/auth/me/journal-threads?q=${encodeURIComponent(term)}`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !Array.isArray(data.threads)) {
          throw new Error(data.message || t('threads.searchFailed'));
        }
        if (!cancelled) setMatches({ term, ids: new Set(data.threads.map((thread) => thread.id)) });
      } catch (err) {
        console.error('[journal-threads search]', err);
        if (cancelled) return;
        setMatches(null);
        emitToast(err.message || t('threads.searchFailed'));
      }
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [signedIn, term, t]);

  const changeQuery = (value) => {
    setQuery(value);
    if (!value.trim()) setMatches(null);
  };

  const changeDraft = (threadId, text) => setDrafts((prev) => ({ ...prev, [threadId]: text }));

  const discardDraft = (threadId) =>
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[threadId];
      return next;
    });

  const toggleThread = (threadId) => {
    if (savingStep) return;
    clearTimeout(closeTimer.current);
    const closing = openId;
    setClosingId(closing);
    if (closing) {
      closeTimer.current = setTimeout(
        () => setClosingId(null),
        prefersReducedMotion() ? 0 : EXPAND_MS,
      );
    }
    if (closing && !drafts[closing]?.trim()) discardDraft(closing);
    if (closing === threadId) {
      setOpenId(null);
      return;
    }
    setOpenId(threadId);
    scrollToDot(EXPAND_MS + 30);
  };

  const openComposer = (threadId) => {
    changeDraft(threadId, drafts[threadId] ?? '');
    scrollToDot(60);
  };

  const submitStep = async (thread) => {
    const content = drafts[thread.id].trim();
    if (!content || savingStep) return;

    setSavingStep(true);
    try {
      const res = await apiFetch(`/auth/me/journal-threads/${thread.id}/steps`, {
        method: 'POST',
        body: { content },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.entry) throw new Error(data.message || t('threads.stepFailed'));

      // Built on the current list: the thread may have been renamed or deleted meanwhile.
      setThreads((prev) => {
        const current = prev.find((candidate) => candidate.id === thread.id);
        if (!current) return prev;
        const grown = {
          ...current,
          steps: [...current.steps, data.entry],
          stepCount: current.stepCount + 1,
          latestActivityAt: data.entry.createdAt,
        };
        return [grown, ...prev.filter((candidate) => candidate !== current)];
      });
      discardDraft(thread.id);
      emitToast(
        t('threads.stepSaved', {
          step: data.entry.thread?.step ?? thread.stepCount + 1,
          name: data.entry.thread?.name ?? thread.name,
        }),
      );
      scrollToDot(60);
    } catch (err) {
      console.error('[journal-threads steps POST]', err);
      emitToast(err.message || t('threads.stepFailed'));
    } finally {
      setSavingStep(false);
    }
  };

  const saveTopics = async (topics) => {
    if (savingTopics) return;

    setSavingTopics(true);
    try {
      const res = await apiFetch(`/auth/me/journal-threads/${topicsThreadId}`, {
        method: 'PATCH',
        body: { topics },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.thread) {
        throw new Error(data.message || t('history.topicsUpdateFailed'));
      }
      setThreads((prev) =>
        prev.map((thread) => (thread.id === data.thread.id ? data.thread : thread)),
      );
      setTopicsThreadId(null);
      emitToast(t('history.topicsUpdateSuccess'));
    } catch (err) {
      console.error('[journal-threads PATCH]', err);
      emitToast(err.message || t('history.topicsUpdateFailed'));
    } finally {
      setSavingTopics(false);
    }
  };

  const renameThread = async (name) => {
    if (renaming) return;

    setRenaming(true);
    try {
      const res = await apiFetch(`/auth/me/journal-threads/${renameThreadId}`, {
        method: 'PATCH',
        body: { name },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.thread) throw new Error(data.message || t('threads.renameFailed'));
      setThreads((prev) =>
        prev.map((thread) => (thread.id === data.thread.id ? data.thread : thread)),
      );
      setRenameThreadId(null);
      emitToast(t('threads.renameSuccess'));
    } catch (err) {
      console.error('[journal-threads PATCH]', err);
      emitToast(err.message || t('threads.renameFailed'));
    } finally {
      setRenaming(false);
    }
  };

  const closeDeleteModal = () => {
    if (deleting) return;
    setDeleteThreadId(null);
  };

  const deleteThread = async () => {
    if (deleting) return;

    const threadId = deleteThreadId;
    setDeleting(true);
    try {
      const res = await apiFetch(`/auth/me/journal-threads/${threadId}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || t('threads.deleteFailed'));
      }
      setThreads((prev) => prev.filter((thread) => thread.id !== threadId));
      if (openId === threadId) setOpenId(null);
      discardDraft(threadId);
      emitToast(t('threads.deleteSuccess'));
    } catch (err) {
      console.error('[journal-threads DELETE]', err);
      emitToast(err.message || t('threads.deleteFailed'));
    } finally {
      setDeleteThreadId(null);
      setDeleting(false);
    }
  };

  const topicsThread = threads.find((thread) => thread.id === topicsThreadId);
  const threadToRename = threads.find((thread) => thread.id === renameThreadId);
  const threadToDelete = threads.find((thread) => thread.id === deleteThreadId);

  const renderStepSummary = (step, open) => (
    <div className="journal-threads__step">
      <div className="journal-threads__step-meta">
        <span>{t('threads.stepNumber', { step: step.thread?.step ?? 1 })}</span>
        <time className="journal-threads__step-date" dateTime={step.createdAt}>
          {formatLocaleDate(step.createdAt, locale, STEP_DATE)}
        </time>
      </div>
      <p
        className={`journal-threads__step-text${open ? '' : ' journal-threads__step-text--clamped'}`}
      >
        {step.content}
      </p>
    </div>
  );

  return (
    <div className="journal-page journal-page--history journal-page--threads">
      <Navigation />
      <main className="journal-page__main journal-page__main--history">
        <header className="journal-history__header">
          <div className="journal-history__header-top">
            <h1 className="journal-history__title">{t('threads.pageTitle')}</h1>
            <DemoModeToggle />
          </div>
        </header>

        {demoMode && (
          <div className="journal-history__empty">
            <p>{t('threads.demoEmpty')}</p>
          </div>
        )}

        {!demoMode && status === 'loading' && <LoadingStatus>{t('threads.loading')}</LoadingStatus>}

        {!demoMode && status === 'ready' && !user && (
          <div className="journal-history__empty">
            <p>{t('threads.guestEmpty')}</p>
            <Link to="/login" className="journal-history__action-link">
              {t('threads.login')}
            </Link>
          </div>
        )}

        {signedIn && loading && <LoadingStatus>{t('threads.loadingThreads')}</LoadingStatus>}

        {signedIn && !loading && threads.length === 0 && (
          <div className="journal-history__empty">
            <p>{t('threads.noThreads')}</p>
            <Link to="/journal/history" className="journal-history__action-link">
              {t('threads.startFromHistory')}
            </Link>
          </div>
        )}

        {signedIn && !loading && threads.length > 0 && (
          <label className="journal-threads__search">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
              focusable="false"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-4-4" />
            </svg>
            <input
              type="search"
              className="journal-threads__search-input"
              aria-label={t('threads.searchLabel')}
              placeholder={t('threads.searchLabel')}
              value={query}
              onChange={(event) => changeQuery(event.target.value)}
            />
          </label>
        )}

        {signedIn && !loading && threads.length > 0 && nothingMatches && (
          <p className="journal-threads__no-matches" role="status">
            {t('threads.noMatches', { query: term })}
          </p>
        )}

        {signedIn && !loading && threads.length > 0 && (
          <ul className="journal-threads__list">
            {threads.map((thread) => {
              const open = thread.id === openId;
              const mounted = open || thread.id === closingId;
              const [firstStep, ...laterSteps] = thread.steps;
              const regionId = `journal-thread-${thread.id}-steps`;
              const activityDate = formatLocaleDate(thread.latestActivityAt, locale, ACTIVITY_DATE);

              return (
                // Hidden, not unmounted: a remounted composer would steal focus from the search box.
                <li key={thread.id} className="journal-threads__card" hidden={isHidden(thread.id)}>
                  <div className="journal-threads__card-top">
                    {thread.topics.length > 0 ? (
                      <ul className="journal-threads__topics" aria-label={t('threads.topics')}>
                        {thread.topics.map((topic) => (
                          <li key={topic} className="journal-threads__topic-chip">
                            {topicLabel(topic)}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <span className="journal-threads__no-topics">{t('threads.noTopics')}</span>
                    )}
                    {open && (
                      <button
                        type="button"
                        className="journal-threads__icon-button"
                        onClick={() => setTopicsThreadId(thread.id)}
                        aria-label={t('history.editTopics')}
                      >
                        <img src="/icons/edit.svg" alt="" width="20" height="20" aria-hidden="true" />
                      </button>
                    )}
                  </div>

                  <div className="journal-threads__head">
                    <h2 className="journal-threads__name">
                      <button
                        type="button"
                        className="journal-threads__toggle"
                        aria-expanded={open}
                        aria-controls={regionId}
                        onClick={() => toggleThread(thread.id)}
                      >
                        <span className="journal-threads__name-text">{thread.name}</span>
                        <svg
                          className={`journal-threads__chevron${open ? ' journal-threads__chevron--open' : ''}`}
                          width="20"
                          height="20"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                          focusable="false"
                        >
                          <path d="M6 9l6 6 6-6" />
                        </svg>
                      </button>
                    </h2>
                    {open && (
                      <>
                        <button
                          type="button"
                          className="journal-threads__icon-button"
                          onClick={() => setRenameThreadId(thread.id)}
                          aria-label={t('threads.rename')}
                        >
                          <img src="/icons/edit.svg" alt="" width="18" height="18" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="journal-threads__icon-button"
                          onClick={() => setDeleteThreadId(thread.id)}
                          aria-label={t('threads.delete')}
                        >
                          <img src="/icons/trash.svg" alt="" width="18" height="18" aria-hidden="true" />
                        </button>
                      </>
                    )}
                  </div>

                  {/* Mouse and touch can tap anywhere on the summary; keyboards use the name button. */}
                  <div className="journal-threads__summary" onClick={() => toggleThread(thread.id)}>
                    <p className="journal-threads__meta">
                      {t(thread.stepCount === 1 ? 'threads.activityOne' : 'threads.activityMany', {
                        count: thread.stepCount,
                        date: activityDate,
                      })}
                    </p>
                    {firstStep && renderStepSummary(firstStep, open)}
                  </div>

                  <div
                    id={regionId}
                    className={`journal-threads__expand${open ? ' journal-threads__expand--open' : ''}`}
                    aria-hidden={!open}
                    inert={!open}
                  >
                    <div className="journal-threads__expand-inner">
                      {mounted && (
                        <div className="journal-threads__expand-body">
                          <JournalThreadLine
                            className="journal-threads__line"
                            steps={laterSteps}
                            onNextStep={() => openComposer(thread.id)}
                          />
                          {drafts[thread.id] !== undefined && (
                            <ThreadComposer
                              thread={thread}
                              draft={drafts[thread.id]}
                              saving={savingStep}
                              onChange={(text) => changeDraft(thread.id, text)}
                              onCancel={() => discardDraft(thread.id)}
                              onSubmit={() => submitStep(thread)}
                            />
                          )}
                          <div ref={open ? endRef : undefined} className="journal-threads__end" />
                        </div>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </main>

      {topicsThread && (
        <JournalTopicsEditor
          key={topicsThread.id}
          initialTopics={topicsThread.topics}
          sources={topicsThread.steps.map((step) => step.source).filter(Boolean)}
          onClose={() => setTopicsThreadId(null)}
          onSave={saveTopics}
          saving={savingTopics}
        />
      )}

      {threadToRename && (
        <JournalThreadNameModal
          key={threadToRename.id}
          title={t('threads.renameTitle')}
          submitLabel={t('threads.renameSubmit')}
          initialName={threadToRename.name}
          onClose={() => setRenameThreadId(null)}
          onSave={renameThread}
          saving={renaming}
        />
      )}

      {threadToDelete && (
        <JournalConfirmModal
          labelledById="journal-thread-delete-title"
          title={t('threads.deleteTitle')}
          text={t('threads.deleteText', { name: threadToDelete.name })}
          onClose={closeDeleteModal}
          primary={{
            label: deleting ? t('history.deleting') : t('history.delete'),
            onClick: deleteThread,
            disabled: deleting,
          }}
          secondary={{
            label: t('journal.cancel'),
            onClick: closeDeleteModal,
            disabled: deleting,
          }}
        />
      )}
    </div>
  );
};

export default JournalThreads;
