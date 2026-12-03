import pool from '../db/db.js';
import { getPublicStats as readPublicStats } from './publicStats.service.js';

// Shared caches (the Vercel CDN) serve the same answer for 10 minutes, so
// readers of a public page do not each query the database.
const CACHE_CONTROL = 'public, max-age=300, s-maxage=600, stale-while-revalidate=3600';

export const getPublicStats = async (req, res) => {
  try {
    const stats = await readPublicStats(req.now ?? new Date(), req.db ?? pool);
    res.set('Cache-Control', CACHE_CONTROL);
    return res.json(stats);
  } catch (error) {
    console.error('Public stats failed:', error);
    return res.status(500).json({ message: 'Stats are unavailable right now.' });
  }
};
