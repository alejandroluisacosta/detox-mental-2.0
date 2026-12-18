import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import LoadingStatus from '../../Components/LoadingStatus/LoadingStatus.jsx';
import MonthlyAcknowledgement from '../../Components/MonthlyAcknowledgement/MonthlyAcknowledgement.jsx';
import MonthlyConcern from '../../Components/MonthlyConcern/MonthlyConcern.jsx';
import MonthlyReflection from '../../Components/MonthlyReflection/MonthlyReflection.jsx';
import MonthlyStory from '../../Components/MonthlyStory/MonthlyStory.jsx';
import Navigation from '../../Components/Navigation/Navigation.jsx';
import ReflectionsToggle from '../../Components/ReflectionsToggle/ReflectionsToggle.jsx';
import WriteComposer from '../../Components/WriteComposer/WriteComposer.jsx';
import { useAuth } from '../../Context/AuthContext.jsx';
import { useLocale } from '../../Context/LocaleContext.jsx';
import {
  acknowledgeNotTherapy,
  fetchCurrentMonthlyReflection,
  fetchMonthlyFacts,
  generateMonthlyReflection,
} from '../../api/monthlyReflections.js';
import { COMPASS_SUGGESTIONS_ID, monthName } from '../../utils/reflectionMonth.js';
import './JournalMonthly.css';

/** 'none' | 'pending' | 'ready' | 'failed', as the story's bridge reads it. */
const reflectionStatusOf = (current, generation) => {
  if (current?.reflection) return 'ready';
  if (generation.status === 'pending' || generation.status === 'failed') return generation.status;
  return 'none';
};

// The current reflection is optional for the page: without it the story still
// shows the facts. Its acknowledgement state then reads as false, so the user is
// asked again rather than skipping the not-therapy notice.
const loadCurrent = () => fetchCurrentMonthlyReflection().catch(() => null);

const JournalMonthly = () => {
  const { user, status: authStatus } = useAuth();
  const { t, locale } = useLocale();
  const [state, setState] = useState({ status: 'idle', data: null });
  const [storyOpen, setStoryOpen] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const [ackState, setAckState] = useState({ open: false, pending: false, failed: false });
  const [current, setCurrent] = useState(null);
  const [generation, setGeneration] = useState({ status: 'idle', message: null });
  // Suggestions the user accepted or dismissed on the page, so the story counts only the rest.
  const [settledSuggestions, setSettledSuggestions] = useState(() => new Set());
  const [scrollToSuggestions, setScrollToSuggestions] = useState(false);
  // The question the Write composer is answering, or null when it is closed.
  const [composerQuestion, setComposerQuestion] = useState(null);
  // Generating spends quota: start it at most once per visit, even if effects re-run.
  const generationStarted = useRef(false);

  useEffect(() => {
    if (!user) return undefined;
    let cancelled = false;
    setState({ status: 'loading', data: null });
    // The story waits for the current reflection, so a flagged one never flashes it.
    Promise.all([
      fetchMonthlyFacts(),
      loadCurrent(),
    ])
      .then(([data, currentData]) => {
        if (cancelled) return;
        const isAcknowledged = currentData?.acknowledged === true;
        setCurrent(currentData);
        setState({ status: 'ready', data });
        setAcknowledged(isAcknowledged);
        if (data.facts.count.entryCount > 0) {
          if (isAcknowledged) setStoryOpen(true);
          else setAckState({ open: true, pending: false, failed: false });
        }
      })
      .catch(() => {
        if (!cancelled) setState({ status: 'error', data: null });
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  // Once the not-therapy notice is acknowledged, opening the monthly tab with quota and
  // entries starts the reflection; the fact slides cover the wait.
  const shouldGenerate = Boolean(
    acknowledged && current && !current.reflection && current.availability?.canGenerate,
  );
  // Resolves to whether a new reflection was stored.
  const runGeneration = useCallback(() => {
    setGeneration({ status: 'pending', message: null });
    return generateMonthlyReflection()
      .then((data) => {
        setCurrent(data);
        setGeneration({ status: 'done', message: null });
        return true;
      })
      .catch((err) => {
        setGeneration({ status: 'failed', message: err.message || null });
        return false;
      });
  }, []);

  useEffect(() => {
    if (!shouldGenerate || generationStarted.current) return;
    generationStarted.current = true;
    runGeneration();
  }, [shouldGenerate, runGeneration]);

  // Spends the month's remaining generation, then replays the story with the new reflection.
  const regenerate = () => {
    runGeneration().then((stored) => {
      if (stored) setStoryOpen(true);
    });
  };

  const closeStory = useCallback(() => setStoryOpen(false), []);
  const openComposer = useCallback((question) => setComposerQuestion(question), []);
  const closeComposer = useCallback(() => setComposerQuestion(null), []);

  const reviewSuggestions = useCallback(() => {
    setStoryOpen(false);
    setScrollToSuggestions(true);
  }, []);

  // Scroll once the story has closed and released the page.
  useEffect(() => {
    if (!scrollToSuggestions || storyOpen) return;
    setScrollToSuggestions(false);
    document.getElementById(COMPASS_SUGGESTIONS_ID)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [scrollToSuggestions, storyOpen]);

  const settleSuggestion = useCallback((suggestion) => {
    setSettledSuggestions((prev) => new Set(prev).add(suggestion.id));
  }, []);

  const openStory = () => {
    if (acknowledged) setStoryOpen(true);
    else setAckState({ open: true, pending: false, failed: false });
  };

  const acknowledge = async () => {
    setAckState({ open: true, pending: true, failed: false });
    try {
      await acknowledgeNotTherapy();
      setAcknowledged(true);
      setAckState({ open: false, pending: false, failed: false });
      setStoryOpen(true);
    } catch {
      setAckState({ open: true, pending: false, failed: true });
    }
  };

  const data = state.data;
  const month = data ? monthName(data.month, locale) : '';
  const hasEntries = data?.facts.count.entryCount > 0;
  const reflection = current?.reflection ?? null;
  const compassSuggestions = current?.compassSuggestions ?? [];
  const pendingSuggestionCount = compassSuggestions.filter(
    (suggestion) => !settledSuggestions.has(suggestion.id),
  ).length;
  // Concern Flag: no story and no analysis, only the calm screen.
  const concern = reflection?.concern === true;
  // A reflection that can be generated but hasn't been is waiting to be opened.
  const monthlyNew = Boolean(current && !reflection && current.availability?.canGenerate);
  const remaining = current?.quota?.remaining ?? 0;
  const canRegenerate = Boolean(
    reflection && !concern && remaining > 0 && generation.status !== 'pending',
  );

  return (
    <div className="journal-page journal-page--monthly">
      <Navigation />
      <main className="journal-page__main journal-monthly__main">
        <header className="journal-monthly__header">
          <h1 className="journal-monthly__title">{t('reflections.title')}</h1>
          <ReflectionsToggle current="monthly" monthlyNew={monthlyNew} />
          {current?.quota && (
            <p className="journal-monthly__quota">
              {t('monthly.quota', { remaining: current.quota.remaining, limit: current.quota.limit })}
            </p>
          )}
        </header>

        {authStatus === 'ready' && !user && (
          <div className="journal-monthly__empty">
            <p>{t('monthly.guest')}</p>
            <Link to="/login" className="journal-monthly__link">{t('monthly.login')}</Link>
          </div>
        )}

        {state.status === 'loading' && <LoadingStatus>{t('monthly.loading')}</LoadingStatus>}

        {state.status === 'error' && (
          <p className="journal-monthly__empty">{t('monthly.loadFailed')}</p>
        )}

        {state.status === 'ready' && !hasEntries && (
          <div className="journal-monthly__empty">
            <p>{t('monthly.empty', { month })}</p>
            <p>{t('monthly.emptyHint')}</p>
          </div>
        )}

        {concern && <MonthlyConcern />}

        {state.status === 'ready' && hasEntries && !concern && (
          <button
            type="button"
            className="journal-monthly__replay"
            onClick={openStory}
          >
            {t('monthly.replay', { month })}
          </button>
        )}

        {canRegenerate && (
          <button
            type="button"
            className="journal-monthly__regenerate"
            onClick={regenerate}
          >
            {t(`monthly.regenerate.${remaining === 1 ? 'one' : 'other'}`, { remaining })}
          </button>
        )}

        {hasEntries && current?.availability?.reason === 'not_enough_entries' && !reflection && (
          <p className="journal-monthly__notice">
            {t('monthly.needEntries', { minEntries: current.minEntries })}
          </p>
        )}

        {generation.status === 'pending' && (
          <LoadingStatus>{t('monthly.generating')}</LoadingStatus>
        )}

        {generation.status === 'failed' && (
          <p className="journal-monthly__notice">
            {generation.message || t('monthly.generateFailed')}
          </p>
        )}

        {data && reflection && !concern && (
          <MonthlyReflection
            month={data.month}
            reflection={reflection}
            compassSuggestions={compassSuggestions}
            onSuggestionSettled={settleSuggestion}
            onWrite={openComposer}
          />
        )}
      </main>

      {ackState.open && (
        <MonthlyAcknowledgement
          onAcknowledge={acknowledge}
          pending={ackState.pending}
          failed={ackState.failed}
        />
      )}

      {storyOpen && data && !concern && (
        <MonthlyStory
          month={data.month}
          facts={data.facts}
          reflection={reflection}
          reflectionStatus={reflectionStatusOf(current, generation)}
          onClose={closeStory}
          onOpenPage={reflection ? closeStory : undefined}
          suggestionCount={reflection ? pendingSuggestionCount : 0}
          onReviewSuggestions={reviewSuggestions}
          onWrite={openComposer}
          paused={composerQuestion !== null}
        />
      )}

      {composerQuestion !== null && (
        <WriteComposer
          question={composerQuestion}
          closeLabel={storyOpen ? t('writeComposer.backToStory') : undefined}
          onClose={closeComposer}
          onSaved={closeComposer}
        />
      )}
    </div>
  );
};

export default JournalMonthly;
