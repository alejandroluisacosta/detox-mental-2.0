// PROTOTYPE — throwaway (prototype/books-podcasts-source branch).
// Question: what should the inline Source row look like when Books or Podcasts is selected?
// Four variants on the real /journal route, switched with ?variant=A|B|C|D.
import { useState } from 'react';
import './JournalSourcePrototype.css';

export const PROTOTYPE_SOURCE_TOPICS = ['books', 'podcasts'];

export const SOURCE_VARIANTS = [
  { key: 'A', name: 'Underlined fields' },
  { key: 'B', name: 'Add-source pill' },
  { key: 'C', name: 'Title page' },
  { key: 'D', name: 'Fill-in sentence' },
];

const COPY = {
  es: {
    books: 'Libros',
    podcasts: 'Podcasts',
    title: 'Título',
    author: 'Autor',
    show: 'Programa',
    episode: 'Episodio',
    by: 'de',
    from: 'De',
    sampleTitle: 'Meditaciones',
    sampleAuthor: 'Marco Aurelio',
    addBook: 'Añadir libro',
    addPodcast: 'Añadir podcast',
    optional: 'opcional',
    done: 'Listo',
    bookLabel: 'Libro',
    podcastLabel: 'Podcast',
    episodeLabel: 'Episodio',
    authorLabel: 'Autor',
    preview: 'Así se verá en el Historial',
    close: 'Cerrar',
  },
  en: {
    books: 'Books',
    podcasts: 'Podcasts',
    title: 'Title',
    author: 'Author',
    show: 'Show',
    episode: 'Episode',
    by: 'by',
    from: 'From',
    sampleTitle: 'Meditations',
    sampleAuthor: 'Marcus Aurelius',
    addBook: 'Add book',
    addPodcast: 'Add podcast',
    optional: 'optional',
    done: 'Done',
    bookLabel: 'Book',
    podcastLabel: 'Podcast',
    episodeLabel: 'Episode',
    authorLabel: 'Author',
    preview: 'How it will look in History',
    close: 'Close',
  },
};

export const prototypeCopy = (locale) => COPY[locale] ?? COPY.en;

// Field config per Source kind: [first field, second field].
const fieldsFor = (kind, c) =>
  kind === 'books'
    ? [
        { key: 'title', label: c.title, placeholder: c.sampleTitle },
        { key: 'author', label: c.author, placeholder: c.sampleAuthor },
      ]
    : [
        { key: 'show', label: c.show, placeholder: 'Founders' },
        { key: 'episode', label: c.episode, placeholder: '#312' },
      ];

const isEmpty = (source) => !Object.values(source).some((v) => v.trim());

// The one-line summary that would render in History and be sent to the AI.
export const sourceSummary = (kind, source, c) => {
  if (isEmpty(source)) return '';
  if (kind === 'books') {
    const title = source.title.trim() ? `«${source.title.trim()}»` : '';
    const author = source.author.trim();
    return [c.from, title, author && `${c.by} ${author}`].filter(Boolean).join(' ');
  }
  const show = source.show.trim() ? `«${source.show.trim()}»` : '';
  const episode = source.episode.trim();
  return [c.from, show, episode && `· ${episode}`].filter(Boolean).join(' ');
};

/* A — plain underlined fields directly under the topic chips. */
const VariantA = ({ kind, source, onChange, c }) => (
  <div className="source-proto-a">
    {fieldsFor(kind, c).map((f) => (
      <label key={f.key} className="source-proto-a__field">
        <span className="source-proto-a__label">{f.label}</span>
        <input
          value={source[f.key]}
          onChange={(e) => onChange(f.key, e.target.value)}
          placeholder={f.placeholder}
        />
      </label>
    ))}
  </div>
);

/* B — a dashed "Add book" pill; tapping opens a small card; Done collapses to a summary chip. */
const VariantB = ({ kind, source, onChange, c }) => {
  const [open, setOpen] = useState(false);
  const summary = sourceSummary(kind, source, c);

  if (!open) {
    return (
      <button type="button" className="source-proto-b__pill" onClick={() => setOpen(true)}>
        {summary ? (
          <>
            <span className="source-proto-b__icon" aria-hidden="true">{kind === 'books' ? '📖' : '🎧'}</span>
            <span className="source-proto-b__summary">{summary}</span>
            <span className="source-proto-b__edit" aria-hidden="true">✎</span>
          </>
        ) : (
          <>+ {kind === 'books' ? c.addBook : c.addPodcast} <em>({c.optional})</em></>
        )}
      </button>
    );
  }

  return (
    <div className="source-proto-b__card">
      {fieldsFor(kind, c).map((f) => (
        <input
          key={f.key}
          className="source-proto-b__input"
          value={source[f.key]}
          onChange={(e) => onChange(f.key, e.target.value)}
          placeholder={`${f.label} · ${f.placeholder}`}
        />
      ))}
      <button type="button" className="source-proto-b__done" onClick={() => setOpen(false)}>
        {c.done}
      </button>
    </div>
  );
};

/* C — the source becomes a title page at the top of the writing sheet. */
const VariantC = ({ kind, source, onChange, c }) => {
  const [first, second] = fieldsFor(kind, c);
  return (
    <div className="source-proto-c">
      <span className="source-proto-c__kicker">{kind === 'books' ? c.bookLabel : c.podcastLabel}</span>
      <input
        className="source-proto-c__title"
        value={source[first.key]}
        onChange={(e) => onChange(first.key, e.target.value)}
        placeholder={first.label}
      />
      <div className="source-proto-c__byline">
        <span>{kind === 'books' ? c.by : c.episodeLabel}</span>
        <input
          value={source[second.key]}
          onChange={(e) => onChange(second.key, e.target.value)}
          placeholder={second.placeholder}
        />
      </div>
      <hr className="source-proto-c__rule" />
    </div>
  );
};

/* D — one sentence with blanks to fill in. */
const VariantD = ({ kind, source, onChange, c }) => {
  const [first, second] = fieldsFor(kind, c);
  const width = (value, placeholder) => `${Math.max(value.length, placeholder.length) + 1}ch`;
  return (
    <p className="source-proto-d">
      {c.from} «
      <input
        className="source-proto-d__blank"
        style={{ width: width(source[first.key], first.label) }}
        value={source[first.key]}
        onChange={(e) => onChange(first.key, e.target.value)}
        placeholder={first.label.toLowerCase()}
      />
      » {kind === 'books' ? c.by : `· ${c.episode.toLowerCase()}`}{' '}
      <input
        className="source-proto-d__blank"
        style={{ width: width(source[second.key], second.label) }}
        value={source[second.key]}
        onChange={(e) => onChange(second.key, e.target.value)}
        placeholder={kind === 'books' ? second.label.toLowerCase() : second.placeholder}
      />
    </p>
  );
};

const VARIANTS = { A: VariantA, B: VariantB, C: VariantC, D: VariantD };

export const JournalSourcePrototype = ({ variant, kind, source, onChange, locale }) => {
  const c = prototypeCopy(locale);
  const Variant = VARIANTS[variant] ?? VariantA;
  return (
    <div className="source-proto">
      <Variant kind={kind} source={source} onChange={onChange} c={c} />
      <pre className="source-proto__state">
        source = {JSON.stringify(isEmpty(source) ? null : { kind, ...source })}
      </pre>
    </div>
  );
};

/* What a saved entry would look like on the History page. */
export const JournalSourceHistoryPreview = ({ kind, source, text, locale, onClose }) => {
  const c = prototypeCopy(locale);
  const [first, second] = fieldsFor(kind, c);
  const hasSource = kind && !isEmpty(source);
  return (
    <div className="source-proto-preview" role="dialog" aria-label={c.preview}>
      <div className="source-proto-preview__sheet">
        <p className="source-proto-preview__heading">{c.preview}</p>
        <article className="source-proto-preview__entry">
          {hasSource && (
            <dl className="source-proto-preview__source">
              {source[first.key].trim() && (
                <>
                  <dt>{kind === 'books' ? c.bookLabel : c.podcastLabel}</dt>
                  <dd>{source[first.key]}</dd>
                </>
              )}
              {source[second.key].trim() && (
                <>
                  <dt>{kind === 'books' ? c.authorLabel : c.episodeLabel}</dt>
                  <dd>{source[second.key]}</dd>
                </>
              )}
            </dl>
          )}
          <p className="source-proto-preview__text">{text || '…'}</p>
          {hasSource && <p className="source-proto-preview__ai">AI sees: {sourceSummary(kind, source, c)}</p>}
        </article>
        <button type="button" className="source-proto-preview__close" onClick={onClose}>
          {c.close}
        </button>
      </div>
    </div>
  );
};
