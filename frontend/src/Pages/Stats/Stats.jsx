import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../../api/client.js';
import { useLocale } from '../../Context/LocaleContext.jsx';
import './Stats.css';

const monthDate = (month) => new Date(`${month}-01T00:00:00Z`);

// Rounded to one decimal of a percent. `|| 0` keeps a tiny drop from reading "-0%".
const changeRatio = (previous, latest) => {
  if (!previous || !previous.entries) return null;
  return Math.round(((latest.entries - previous.entries) / previous.entries) * 1000) / 1000 || 0;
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
  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1, signDisplay: 'always' });
  const monthShort = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' });
  const monthLong = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' });

  const { status, stats } = state;
  const hasTotals = status === 'ok';
  const recent = hasTotals ? stats.monthly.slice(-2) : [];
  const latest = recent[recent.length - 1] ?? null;
  const previous = recent.length === 2 ? recent[0] : null;
  const change = latest ? changeRatio(previous, latest) : null;
  // The chart shows the most recent year; totals cover all of it.
  const chartMonths = hasTotals ? stats.monthly.slice(-12) : [];
  const maxMonth = Math.max(1, ...chartMonths.map((m) => m.entries));
  const maxTopic = hasTotals && stats.topics.length ? stats.topics[0].entries : 1;

  return (
    <div className="stats-page">
      <div className="stats-page__wrap">
        <header className="stats-page__top">
          <h1 className="stats-page__title">
            {t('stats.titleStart')} <em>{t('stats.titleAccent')}</em>
          </h1>
          <Link className="stats-page__cta" to="/journal">
            {t('stats.cta')}
          </Link>
        </header>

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
                    {change !== null ? (
                      <>
                        <span
                          className={change < 0 ? 'stats-page__down' : 'stats-page__up'}
                          data-testid="stats-last-month-change"
                        >
                          {percent.format(change)}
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
                  <p className="stats-page__sub">{t('stats.perMonthNote')}</p>
                  <ol className="stats-page__months">
                    {chartMonths.map((m, i) => {
                      const label = monthLong.format(monthDate(m.month));
                      return (
                        <li
                          key={m.month}
                          className="stats-page__month"
                          data-testid={`stats-month-${m.month}`}
                          title={`${label}: ${fmt(m.entries)}`}
                        >
                          <span className="stats-page__sr">
                            {label}: {fmt(m.entries)}
                          </span>
                          <span className="stats-page__column" aria-hidden="true">
                            <span className="stats-page__month-value">{fmt(m.entries)}</span>
                            <span className="stats-page__bar-track">
                              <span
                                className={`stats-page__bar${i === chartMonths.length - 1 ? ' stats-page__bar--latest' : ''}`}
                                style={{ '--ratio': Math.max(0.02, m.entries / maxMonth) }}
                              />
                            </span>
                          </span>
                          <span className="stats-page__month-label" aria-hidden="true">
                            {monthShort.format(monthDate(m.month))}
                            {(i === 0 || m.month.endsWith('-01')) && (
                              <small className="stats-page__year">{m.month.slice(0, 4)}</small>
                            )}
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
          <p>
            <strong>{t('stats.promiseTitle')}</strong> {t('stats.promise')}
          </p>
        </section>
      </div>
    </div>
  );
}
