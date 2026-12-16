import pool from '../db/db.js';
import { countJournalEntriesInRange } from '../journalSummaries/journalSummaries.service.js';
import { journalMessage } from '../i18n/journalMessages.js';
import { localeFromRequest } from '../i18n/locale.js';
import { buildMonthFacts } from './monthFacts.js';
import { listEntriesForFacts } from './monthlyReflections.service.js';
import { getOpenReflectionMonth } from './reflectionMonth.js';

const dbFor = (req) => req.db ?? pool;

export const getCurrentMonthlyReflectionFacts = async (req, res) => {
  const db = dbFor(req);
  const userId = req.user.id;
  try {
    const open = getOpenReflectionMonth(new Date());
    const [entries, previousMonthCount] = await Promise.all([
      listEntriesForFacts(userId, open.periodStart, open.periodEnd, db),
      countJournalEntriesInRange(userId, open.previousPeriodStart, open.periodStart, db),
    ]);
    return res.status(200).json({
      month: open.month,
      timezone: open.timezone,
      facts: buildMonthFacts({
        entries,
        previousMonthCount,
        daysSoFar: open.daysSoFar,
        timeZone: open.timezone,
        locale: localeFromRequest(req),
      }),
    });
  } catch (err) {
    console.error('[monthly-reflections GET facts]', err);
    return res.status(500).json({
      message: journalMessage(localeFromRequest(req), 'monthlyReflectionLoadFailed'),
    });
  }
};
