import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../../api/client.js';
import { useLocale } from '../../Context/LocaleContext.jsx';
import './Stats.css';

const monthDate = (month) => new Date(`${month}-01T00:00:00Z`);

/** The last two months with published counts, newest last. */
const lastTwoShownMonths = (monthly) => monthly.filter((m) => m.entries !== null).slice(-2);

const changeLabel = (previous, latest) => {
  if (!previous || !previous.entries) return null;
  const pct = Math.round(((latest.entries - previous.entries) / previous.entries) * 1000) / 10;
  return `${pct >= 0 ? '+' : ''}${pct}%`;
};

export default function Stats() {
  const { t, locale, topicLabel } = useLocale();
  const [state, setState] = useState({ status: 'loading', stats: null });

  const load = useCallback(async () => {
    setState({ status: 'loading', stats: null });
    try {
      const res = await apiFetch('/public/stats');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setState({ status: 'ok', stats: await res.json() });
    } catch {
      setState({ status: 'error', stats: null });
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const number = new Intl.NumberFormat(locale, { useGrouping: 'always' });
  const fmt = (value) => number.format(value);
  const monthShort = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' });
  const monthLong = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' });

  const { status, stats } = state;
  const hasTotals = status === 'ok' && stats.totals.entries !== null;
  const [previous, latest] = hasTotals
    ? (() => {
        const shown = lastTwoShownMonths(stats.monthly);
        return shown.length === 2 ? shown : [null, shown[0] ?? null];
      })()
    : [null, null];
  const change = latest ? changeLabel(previous, latest) : null;
  const firstMonth = hasTotals && stats.monthly.length ? monthLong.format(monthDate(stats.monthly[0].month)) : null;
  // The chart shows the most recent year; totals and the "since" line cover all of it.
  const chartMonths = hasTotals ? stats.monthly.slice(-12) : [];
  const maxMonth = Math.max(1, ...chartMonths.map((m) => m.entries ?? 0));
  const maxTopic = hasTotals && stats.topics.length ? stats.topics[0].entries : 1;

  return (
    <div className="stats-page">
      <div className="stats-page__wrap">
        <header className="stats-page__top">
          <Link className="stats-page__brand" to="/">
            Detox Mental
          </Link>
          <Link className="stats-page__cta" to="/journal">
            {t('stats.cta')}
          </Link>
        </header>

        <section className="stats-page__hero">
          <h1 className="stats-page__title">
            {t('stats.titleStart')} <em>{t('stats.titleAccent')}</em>.
          </h1>
          {hasTotals && firstMonth && (
            <p className="stats-page__lede">
              {t('stats.lede', {
                since: firstMonth,
                people: fmt(stats.totals.journalers),
                entries: fmt(stats.totals.entries),
              })}
            </p>
          )}
        </section>

        {status === 'loading' && (
          <div className="stats-page__kpis" aria-busy="true" aria-label={t('stats.loading')}>
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="stats-page__card stats-page__card--skeleton" />
            ))}
          </div>
        )}

        {status === 'error' && (
          <div className="stats-page__card stats-page__notice" role="alert">
            <p>{t('stats.error')}</p>
            <button type="button" className="stats-page__retry" onClick={load}>
              {t('stats.retry')}
            </button>
          </div>
        )}

        {status === 'ok' && !hasTotals && (
          <div className="stats-page__card stats-page__notice">
            <p>{t('stats.notYet')}</p>
          </div>
        )}

        {hasTotals && (
          <>
            <section className="stats-page__kpis">
              <div className="stats-page__card">
                <p className="stats-page__label">{t('stats.entries')}</p>
                <span className="stats-page__value" data-testid="stats-entries">
                  {fmt(stats.totals.entries)}
                </span>
                <p className="stats-page__note">{t('stats.allTime')}</p>
              </div>
              <div className="stats-page__card">
                <p className="stats-page__label">{t('stats.journalers')}</p>
                <span className="stats-page__value" data-testid="stats-journalers">
                  {fmt(stats.totals.journalers)}
                </span>
                <p className="stats-page__note">{t('stats.journalersNote')}</p>
              </div>
              {latest && (
                <div className="stats-page__card">
                  <p className="stats-page__label">{t('stats.lastMonth')}</p>
                  <span className="stats-page__value" data-testid="stats-last-month">
                    {fmt(latest.entries)}
                  </span>
                  <p className="stats-page__note">
                    {change ? (
                      <>
                        <span
                          className={change.startsWith('-') ? 'stats-page__down' : 'stats-page__up'}
                          data-testid="stats-last-month-change"
                        >
                          {change}
                        </span>{' '}
                        {t('stats.vsPrevious')}
                      </>
                    ) : (
                      monthLong.format(monthDate(latest.month))
                    )}
                  </p>
                </div>
              )}
              <div className="stats-page__card">
                <p className="stats-page__label">{t('stats.members')}</p>
                <span className="stats-page__value" data-testid="stats-members">
                  {fmt(stats.totals.members)}
                </span>
                <p className="stats-page__note">{t('stats.membersNote')}</p>
              </div>
            </section>

            <section className="stats-page__charts">
              {chartMonths.length > 0 && (
                <div className="stats-page__card">
                  <h2 className="stats-page__heading">{t('stats.perMonth')}</h2>
                  <p className="stats-page__sub">{t('stats.perMonthNote', { min: stats.minGroupSize })}</p>
                  <ol className="stats-page__months">
                    {chartMonths.map((m, i) => {
                      const hidden = m.entries === null;
                      const label = monthLong.format(monthDate(m.month));
                      return (
                        <li
                          key={m.month}
                          className="stats-page__month"
                          data-testid={`stats-month-${m.month}`}
                          title={hidden ? `${label}: ${t('stats.hidden', { min: stats.minGroupSize })}` : `${label}: ${fmt(m.entries)}`}
                        >
                          {hidden ? (
                            <span className="stats-page__sr">
                              {label}: {t('stats.hidden', { min: stats.minGroupSize })}
                            </span>
                          ) : (
                            <span className="stats-page__month-value">{fmt(m.entries)}</span>
                          )}
                          <span
                            className={`stats-page__bar${hidden ? ' stats-page__bar--hidden' : ''}${i === chartMonths.length - 1 ? ' stats-page__bar--latest' : ''}`}
                            style={{ height: hidden ? '6%' : `${Math.max(2, (m.entries / maxMonth) * 100)}%` }}
                            aria-hidden="true"
                          />
                          <span className="stats-page__month-label" aria-hidden="true">
                            {monthShort.format(monthDate(m.month))}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              )}

              {stats.topics.length > 0 && (
                <div className="stats-page__card">
                  <h2 className="stats-page__heading">{t('stats.topics')}</h2>
                  <p className="stats-page__sub">{t('stats.topicsNote')}</p>
                  <ul className="stats-page__topics">
                    {stats.topics.map((topic, i) => (
                      <li key={topic.topic} className="stats-page__topic" data-testid={`stats-topic-${topic.topic}`}>
                        <span className="stats-page__topic-name">{topicLabel(topic.topic)}</span>
                        <span className="stats-page__topic-track" aria-hidden="true">
                          <span
                            className={`stats-page__topic-bar${i === 0 ? ' stats-page__topic-bar--top' : ''}`}
                            style={{ width: `${Math.max(2, (topic.entries / maxTopic) * 100)}%` }}
                          />
                        </span>
                        <span className="stats-page__topic-value">{fmt(topic.entries)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          </>
        )}

        <section className="stats-page__promise">
          <span className="stats-page__quote" aria-hidden="true">
            “
          </span>
          <p>
            <strong>{t('stats.promiseTitle')}</strong> {t('stats.promise', { min: stats?.minGroupSize ?? 10 })}
          </p>
        </section>
      </div>
    </div>
  );
}
