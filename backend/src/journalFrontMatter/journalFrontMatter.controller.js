import pool from '../db/db.js';
import { AppError, failsWith } from '../errors/AppError.js';
import {
  getMeditationFrontMatterForUser,
  patchMeditationFrontMatterForUser,
} from './journalFrontMatter.service.js';

const dbFor = (req) => req.db ?? pool;

export const getMeditationFrontMatter = failsWith('frontMatterLoadFailed', async (req, res) => {
  const frontMatter = await getMeditationFrontMatterForUser(req.user.id, dbFor(req));
  return res.status(200).json({ frontMatter });
});

export const patchMeditationFrontMatter = failsWith('frontMatterSaveFailed', async (req, res) => {
  const body = req.body;

  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'frontMatterInvalid');
  }

  const hasTitle = Object.prototype.hasOwnProperty.call(body, 'title');
  const hasAuthorName = Object.prototype.hasOwnProperty.call(body, 'authorName');
  const hasIntroduction = Object.prototype.hasOwnProperty.call(body, 'introduction');

  if (!hasTitle && !hasAuthorName && !hasIntroduction) {
    throw new AppError(400, 'frontMatterNothingToSave');
  }

  if (hasTitle && typeof body.title !== 'string') {
    throw new AppError(400, 'frontMatterInvalid');
  }
  if (hasAuthorName && typeof body.authorName !== 'string') {
    throw new AppError(400, 'frontMatterInvalid');
  }
  if (hasIntroduction && typeof body.introduction !== 'string') {
    throw new AppError(400, 'frontMatterInvalid');
  }

  const frontMatter = await patchMeditationFrontMatterForUser(
    req.user.id,
    {
      title: hasTitle ? body.title.trim() : '',
      authorName: hasAuthorName ? body.authorName.trim() : '',
      introduction: hasIntroduction ? body.introduction.trim() : '',
      setTitle: hasTitle,
      setAuthorName: hasAuthorName,
      setIntroduction: hasIntroduction,
    },
    dbFor(req),
  );
  return res.status(200).json({ frontMatter });
});
