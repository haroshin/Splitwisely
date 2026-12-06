import { z } from 'zod';
import Expense from '../models/Expense.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { getPeriodBounds } from '../services/analyticsService.js';

export const createExpenseSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(140),
  category: z.string().trim().min(1).max(50).default('Other'),
  amountPaise: z.number().int().positive('Amount must be greater than zero'),
  expenseDate: z.string().optional(),
  notes: z.string().trim().max(400).optional().default(''),
});

export const updateExpenseSchema = z.object({
  title: z.string().trim().min(1).max(140).optional(),
  category: z.string().trim().min(1).max(50).optional(),
  amountPaise: z.number().int().positive().optional(),
  expenseDate: z.string().optional(),
  notes: z.string().trim().max(400).optional(),
});

export const listExpenses = asyncHandler(async (req, res) => {
  const { period, date, from, to, category, sourceType, q } = req.query;
  const filter = { userId: req.user._id };

  if (period && ['daily', 'weekly', 'monthly', 'yearly'].includes(period)) {
    const { start, end } = getPeriodBounds(period, date);
    filter.expenseDate = { $gte: start, $lte: end };
  } else if (from || to) {
    filter.expenseDate = {};
    if (from) filter.expenseDate.$gte = new Date(`${from}T00:00:00`);
    if (to) filter.expenseDate.$lte = new Date(`${to}T23:59:59.999`);
  }

  if (category && category !== 'ALL') filter.category = category;
  if (sourceType && ['PERSONAL', 'SPLIT_SHARE', 'ROOM_SPLIT_SHARE'].includes(sourceType)) {
    filter.sourceType = sourceType;
  }
  if (q && q.trim()) {
    const regex = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ title: regex }, { notes: regex }, { category: regex }];
  }

  const expenses = await Expense.find(filter)
    .sort({ expenseDate: -1, createdAt: -1 })
    .limit(500)
    .lean();

  const totalPaise = expenses.reduce((sum, e) => sum + e.amountPaise, 0);

  res.json({ expenses, totalPaise, count: expenses.length });
});

export const createExpense = asyncHandler(async (req, res) => {
  const { title, category, amountPaise, expenseDate, notes } = req.body;
  const parsedDate = expenseDate ? new Date(expenseDate) : new Date();
  if (Number.isNaN(parsedDate.getTime())) {
    throw new AppError('Invalid expenseDate', 400);
  }

  const expense = await Expense.create({
    userId: req.user._id,
    title,
    category,
    amountPaise,
    expenseDate: parsedDate,
    sourceType: 'PERSONAL',
    notes,
  });

  res.status(201).json({ expense });
});

export const updateExpense = asyncHandler(async (req, res) => {
  const expense = await Expense.findOne({ _id: req.params.id, userId: req.user._id });
  if (!expense) throw new AppError('Expense not found', 404);

  if (expense.sourceType !== 'PERSONAL') {
    throw new AppError(
      'Split-share expenses are synced from their bill split session. Edit or undo the split session on the bill instead.',
      400
    );
  }

  if (req.body.title !== undefined) expense.title = req.body.title;
  if (req.body.category !== undefined) expense.category = req.body.category;
  if (req.body.amountPaise !== undefined) expense.amountPaise = req.body.amountPaise;
  if (req.body.notes !== undefined) expense.notes = req.body.notes;
  if (req.body.expenseDate !== undefined) {
    const parsedDate = new Date(req.body.expenseDate);
    if (Number.isNaN(parsedDate.getTime())) throw new AppError('Invalid expenseDate', 400);
    expense.expenseDate = parsedDate;
  }

  await expense.save();
  res.json({ expense });
});

export const deleteExpense = asyncHandler(async (req, res) => {
  const expense = await Expense.findOne({ _id: req.params.id, userId: req.user._id });
  if (!expense) throw new AppError('Expense not found', 404);

  if (expense.sourceType !== 'PERSONAL') {
    throw new AppError(
      'Split-share expenses are managed by their bill split session. Undo the split session from the bill instead.',
      400
    );
  }

  await expense.deleteOne();
  res.json({ message: 'Expense deleted' });
});

