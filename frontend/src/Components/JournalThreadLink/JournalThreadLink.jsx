import { Link } from 'react-router-dom';
import { useLocale } from '../../Context/LocaleContext.jsx';
import { threadsPagePath } from '../../data/journalThreads.js';
import SpoolIcon from '../SpoolIcon/SpoolIcon.jsx';
import './JournalThreadLink.css';

// The spool icon on a Step: opens its thread expanded on the Threads page.
const JournalThreadLink = ({ thread, className = '', onClick }) => {
  const { t } = useLocale();
  return (
    <Link
      to={threadsPagePath(thread.id)}
      className={`journal-thread-link ${className}`.trim()}
      aria-label={t('threads.openThread', { name: thread.name })}
      onClick={onClick}
    >
      <SpoolIcon size={20} />
    </Link>
  );
};

export default JournalThreadLink;
