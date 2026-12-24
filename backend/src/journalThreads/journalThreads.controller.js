import pool from '../db/db.js';
import { journalMessage } from '../i18n/journalMessages.js';
import { localeFromRequest } from '../i18n/locale.js';
import { startJournalThreadForUser } from './journalThreads.service.js';

export const MAX_THREAD_NAME_CHARS = 80;

const parseThreadName = (raw, locale) => {
  const name = typeof raw === 'string' ? raw.trim() : '';
  if (!name) return { ok: false, message: journalMessage(locale, 'threadNameRequired') };
  if (name.length > MAX_THREAD_NAME_CHARS) {
    return {
      ok: false,
      message: journalMessage(locale, 'threadNameTooLong', { max: MAX_THREAD_NAME_CHARS }),
    };
  }
  return { ok: true, name };
};

const ERROR_STATUS = { entryNotFound: 404, entryInThread: 409 };

export const postJournalThread = async (req, res) => {
  const locale = localeFromRequest(req);
  const rawEntryId = req.body?.entryId;
  const entryId = typeof rawEntryId === 'string' ? rawEntryId.trim() : '';
  if (!entryId) {
    return res.status(400).json({ message: journalMessage(locale, 'invalidEntryId') });
  }

  const parsedName = parseThreadName(req.body?.name, locale);
  if (!parsedName.ok) {
    return res.status(400).json({ message: parsedName.message });
  }

  try {
    const result = await startJournalThreadForUser(
      req.user.id,
      entryId,
      parsedName.name,
      req.db ?? pool,
    );
    if (result.error) {
      return res
        .status(ERROR_STATUS[result.error])
        .json({ message: journalMessage(locale, result.error) });
    }
    return res.status(201).json({ thread: result.thread });
  } catch (err) {
    console.error('[journal-threads POST]', err);
    return res.status(500).json({ message: journalMessage(locale, 'threadStartFailed') });
  }
};
