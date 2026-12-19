import { useLocale } from '../../Context/LocaleContext.jsx';
import {
  MAX_SOURCE_PERSON_CHARS,
  MAX_SOURCE_TITLE_CHARS,
} from '../../data/journalTopics.js';
import { SOURCE_KINDS } from '../../utils/journalSource.js';
import JournalSourceCombobox from '../JournalSourceCombobox/JournalSourceCombobox.jsx';
import './JournalSourcePage.css';

const LABELS = {
  book: {
    kicker: 'journal.source.book',
    byline: 'journal.source.by',
    saved: 'journal.source.savedBooks',
  },
  podcast: {
    kicker: 'journal.source.podcast',
    byline: 'journal.source.episode',
    saved: 'journal.source.savedShows',
  },
};

const JournalSourcePage = ({
  kind,
  values,
  readOnly = false,
  onChange,
  savedSources = [],
  onPickSaved,
  autoFocus,
  disabled,
}) => {
  const { t } = useLocale();
  const { kicker, byline, saved } = LABELS[kind];
  const { primary: main, secondary: second } = SOURCE_KINDS[kind];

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
      <JournalSourceCombobox
        className="journal-source-page__title"
        sources={savedSources}
        value={values[main]}
        onChange={(value) => onChange(main, value)}
        onPick={onPickSaved}
        buttonLabel={t(`${saved}Button`)}
        listLabel={t(saved)}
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
