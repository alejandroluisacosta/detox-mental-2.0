import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import LoadingStatus from '../../Components/LoadingStatus/LoadingStatus.jsx';
import MonthlyAcknowledgement from '../../Components/MonthlyAcknowledgement/MonthlyAcknowledgement.jsx';
import MonthlyStory from '../../Components/MonthlyStory/MonthlyStory.jsx';
import Navigation from '../../Components/Navigation/Navigation.jsx';
import ReflectionsToggle from '../../Components/ReflectionsToggle/ReflectionsToggle.jsx';
import { useAuth } from '../../Context/AuthContext.jsx';
import { useLocale } from '../../Context/LocaleContext.jsx';
import { apiFetch } from '../../api/client.js';
import { monthName } from '../../utils/reflectionMonth.js';
import './JournalMonthly.css';

const FACTS_PATH = '/auth/me/monthly-reflections/current/facts';
const ACK_PATH = '/auth/me/monthly-reflections/acknowledgement';

// If the acknowledgement state can't be read, ask again rather than skip it.
const loadAcknowledged = () =>
  apiFetch(ACK_PATH)
    .then(async (response) => (response.ok ? (await response.json()).acknowledged === true : false))
    .catch(() => false);

const JournalMonthly = () => {
  const { user, status: authStatus } = useAuth();
  const { t, locale } = useLocale();
  const [state, setState] = useState({ status: 'idle', data: null });
  const [storyOpen, setStoryOpen] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const [ackState, setAckState] = useState({ open: false, pending: false, failed: false });

  useEffect(() => {
    if (!user) return undefined;
    let cancelled = false;
    setState({ status: 'loading', data: null });
    Promise.all([
      apiFetch(FACTS_PATH).then(async (response) => {
        if (!response.ok) throw new Error('facts request failed');
        return response.json();
      }),
      loadAcknowledged(),
    ])
      .then(([data, isAcknowledged]) => {
        if (cancelled) return;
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

  const closeStory = useCallback(() => setStoryOpen(false), []);

  const openStory = () => {
    if (acknowledged) setStoryOpen(true);
    else setAckState({ open: true, pending: false, failed: false });
  };

  const acknowledge = async () => {
    setAckState({ open: true, pending: true, failed: false });
    try {
      const response = await apiFetch(ACK_PATH, { method: 'POST' });
      if (!response.ok) throw new Error('acknowledgement request failed');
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

  return (
    <div className="journal-page journal-page--monthly">
      <Navigation />
      <main className="journal-page__main journal-monthly__main">
        <header className="journal-monthly__header">
          <h1 className="journal-monthly__title">{t('reflections.title')}</h1>
          <ReflectionsToggle current="monthly" />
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

        {state.status === 'ready' && hasEntries && (
          <button
            type="button"
            className="journal-monthly__replay"
            onClick={openStory}
          >
            {t('monthly.replay', { month })}
          </button>
        )}
      </main>

      {ackState.open && (
        <MonthlyAcknowledgement
          onAcknowledge={acknowledge}
          pending={ackState.pending}
          failed={ackState.failed}
        />
      )}

      {storyOpen && data && (
        <MonthlyStory month={data.month} facts={data.facts} onClose={closeStory} />
      )}
    </div>
  );
};

export default JournalMonthly;
