import { Link } from 'react-router-dom';
import { useLocale } from '../../Context/LocaleContext.jsx';
import { threadComposerPath } from '../../data/journalThreads.js';
import SpoolIcon from '../SpoolIcon/SpoolIcon.jsx';
import './JournalThreadPill.css';

// "Continue thread" for a Step, "Start thread" for any other entry.
const JournalThreadPill = ({ thread, onStart, onContinue }) => {
  const { t } = useLocale();

  if (thread) {
    return (
      <Link to={threadComposerPath(thread.id)} className="journal-thread-pill" onClick={onContinue}>
        <SpoolIcon size={16} />
        {t('threads.continue')}
      </Link>
    );
  }

  return (
    <button type="button" className="journal-thread-pill" onClick={onStart}>
      <SpoolIcon size={16} />
      {t('threads.start')}
    </button>
  );
};

export default JournalThreadPill;
