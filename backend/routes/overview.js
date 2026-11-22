/**
 * Today and Insights data.
 *
 * GET /api/today[?date=YYYY-MM-DD]   today (or a past date) against the previous 14 days
 * GET /api/insights                   weekly tiles, movers, lists, volume, dawn chorus, weather
 */

import express from 'express';
import { computeToday } from '../services/today.js';
import { computeInsights } from '../services/insights.js';
import { isIsoDate } from '../utils/validate.js';
import { localDate } from '../utils/localDate.js';

export const todayRouter = express.Router();
export const insightsRouter = express.Router();

todayRouter.get('/', (req, res) => {
  const { date } = req.query;
  if (date !== undefined && (!isIsoDate(date) || date > localDate())) {
    return res.status(400).json({ error: 'Invalid date', message: 'Use a past or current date, YYYY-MM-DD' });
  }
  try {
    res.json(computeToday(date || localDate()));
  } catch (error) {
    console.error('Error computing today:', error);
    res.status(500).json({ error: 'Failed to compute today' });
  }
});

insightsRouter.get('/', (req, res) => {
  try {
    res.json(computeInsights());
  } catch (error) {
    console.error('Error computing insights:', error);
    res.status(500).json({ error: 'Failed to compute insights' });
  }
});
