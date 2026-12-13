import { useLocale } from '../../Context/LocaleContext.jsx';
import {
  MAX_SOURCE_PERSON_CHARS,
  MAX_SOURCE_TITLE_CHARS,
} from '../../data/journalTopics.js';
import './JournalSourcePage.css';

const KINDS = {
  books: { kicker: 'journal.source.book', main: 'title', second: 'author', byline: 'journal.source.by' },
  podcasts: {
    kicker: 'journal.source.podcast',
    main: 'show',
    second: 'episode',
    byline: 'journal.source.episode',
  },
};

/**
 * The editable title page under the topic chips. Remount it (key by topic) to
 * start from a clean page; `autoFocus` only takes effect on mount.
 */
export const JournalSourceEditor = ({ topic, values, onChange, autoFocus, disabled }) => {
  const { t } = useLocale();
  const kind = KINDS[topic];
  return (
    <div className="journal-source-page journal-source-page--editor">
      <span className="journal-source-page__kicker">{t(kind.kicker)}</span>
      <input
        className="journal-source-page__title"
        type="text"
        value={values[kind.main]}
        onChange={(e) => onChange(kind.main, e.target.value)}
        placeholder={t(`journal.source.${kind.main}`)}
        aria-label={t(`journal.source.${kind.main}`)}
        maxLength={MAX_SOURCE_TITLE_CHARS}
        autoFocus={autoFocus}
        disabled={disabled}
      />
      <div className="journal-source-page__byline">
        <span>{t(kind.byline)}</span>
        <input
          className="journal-source-page__byline-input"
          type="text"
          value={values[kind.second]}
          onChange={(e) => onChange(kind.second, e.target.value)}
          placeholder={t(`journal.source.${kind.second}`)}
          aria-label={t(`journal.source.${kind.second}`)}
          maxLength={MAX_SOURCE_PERSON_CHARS}
          disabled={disabled}
        />
      </div>
      <hr className="journal-source-page__rule" />
    </div>
  );
};

/** The read-only title page in History; empty lines are left out. */
export const JournalSourceView = ({ source }) => {
  const { t } = useLocale();
  const podcast = source.kind === 'podcast';
  const main = podcast ? source.show : source.title;
  const second = podcast ? source.episode : source.author;
  const byline = podcast ? t('journal.source.episode') : t('journal.source.by');
  return (
    <div className="journal-source-page journal-source-page--view">
      <span className="journal-source-page__kicker">
        {t(podcast ? 'journal.source.podcast' : 'journal.source.book')}
      </span>
      {main && <p className="journal-source-page__title">{main}</p>}
      {second && <p className="journal-source-page__byline">{`${byline} ${second}`}</p>}
      <hr className="journal-source-page__rule" />
    </div>
  );
};
