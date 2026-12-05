import { asyncHandler } from '../middleware/errorHandler.js';
import { getAnalyticsSummary } from '../services/analyticsService.js';

export const getSummary = asyncHandler(async (req, res) => {
  const period = ['daily', 'weekly', 'monthly', 'yearly'].includes(req.query.period)
    ? req.query.period
    : 'monthly';
  const dateStr = typeof req.query.date === 'string' ? req.query.date : undefined;

  const summary = await getAnalyticsSummary(req.user._id, period, dateStr);
  res.json(summary);
});

