import { useLocale } from '../../Context/LocaleContext.jsx';
import {
  MAX_SOURCE_PERSON_CHARS,
  MAX_SOURCE_TITLE_CHARS,
} from '../../data/journalTopics.js';
import './JournalSourcePage.css';

const KINDS = {
  book: { kicker: 'journal.source.book', main: 'title', second: 'author', byline: 'journal.source.by' },
  podcast: {
    kicker: 'journal.source.podcast',
    main: 'show',
    second: 'episode',
    byline: 'journal.source.episode',
  },
};

const JournalSourcePage = ({ kind, values, readOnly = false, onChange, autoFocus, disabled }) => {
  const { t } = useLocale();
  const { kicker, main, second, byline } = KINDS[kind];

  if (readOnly) {
    return (
      <div className="journal-source-page journal-source-page--view">
        <span className="journal-source-page__kicker">{t(kicker)}</span>
        {values[main] && <p className="journal-source-page__title">{values[main]}</p>}
        {values[second] && (
          <p className="journal-source-page__byline">{`${t(byline)} ${values[second]}`}</p>
        )}
        <hr className="journal-source-page__rule" />
      </div>
    );
  }

  return (
    <div className="journal-source-page journal-source-page--editor">
      <span className="journal-source-page__kicker">{t(kicker)}</span>
      <input
        className="journal-source-page__title"
        type="text"
        value={values[main]}
        onChange={(e) => onChange(main, e.target.value)}
        placeholder={t(`journal.source.${main}`)}
        aria-label={t(`journal.source.${main}`)}
        maxLength={MAX_SOURCE_TITLE_CHARS}
        autoFocus={autoFocus}
        disabled={disabled}
      />
      <div className="journal-source-page__byline">
        <span>{t(byline)}</span>
        <input
          className="journal-source-page__byline-input"
          type="text"
          value={values[second]}
          onChange={(e) => onChange(second, e.target.value)}
          placeholder={t(`journal.source.${second}`)}
          aria-label={t(`journal.source.${second}`)}
          maxLength={MAX_SOURCE_PERSON_CHARS}
          disabled={disabled}
        />
      </div>
      <hr className="journal-source-page__rule" />
    </div>
  );
};

export default JournalSourcePage;
