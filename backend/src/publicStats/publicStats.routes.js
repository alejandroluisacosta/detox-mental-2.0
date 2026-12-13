import { Router } from 'express';
import { getPublicStats } from './publicStats.controller.js';

// Public, unauthenticated: aggregate counts only.
const router = Router();
router.get('/stats', getPublicStats);

export default router;
