import { z } from 'zod';
import Person from '../models/Person.js';
import Settlement from '../models/Settlement.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';

export const createSettlementSchema = z.object({
  amountPaise: z.number().int().positive('Settlement amount must be positive'),
  settledAt: z.string().optional(),
  paymentMethod: z.enum(['UPI', 'CASH', 'BANK', 'OTHER']).default('UPI'),
  notes: z.string().trim().max(250).optional().default(''),
});

export const updateSettlementSchema = z.object({
  amountPaise: z.number().int().positive('Settlement amount must be positive').optional(),
  settledAt: z.string().optional(),
  paymentMethod: z.enum(['UPI', 'CASH', 'BANK', 'OTHER']).optional(),
  notes: z.string().trim().max(250).optional(),
});

export const createSettlement = asyncHandler(async (req, res) => {
  const person = await Person.findOne({ _id: req.params.id, userId: req.user._id });
  if (!person) throw new AppError('Person not found', 404);

  const { amountPaise, settledAt, paymentMethod, notes } = req.body;
  const parsedDate = settledAt ? new Date(settledAt) : new Date();
  if (Number.isNaN(parsedDate.getTime())) {
    throw new AppError('Invalid settledAt date', 400);
  }

  const settlement = await Settlement.create({
    userId: req.user._id,
    personId: person._id,
    amountPaise,
    settledAt: parsedDate,
    paymentMethod,
    notes,
  });

  res.status(201).json({ settlement });
});

export const updateSettlement = asyncHandler(async (req, res) => {
  const settlement = await Settlement.findOne({ _id: req.params.id, userId: req.user._id });
  if (!settlement) throw new AppError('Settlement not found', 404);

  if (req.body.amountPaise !== undefined) settlement.amountPaise = req.body.amountPaise;
  if (req.body.paymentMethod !== undefined) settlement.paymentMethod = req.body.paymentMethod;
  if (req.body.notes !== undefined) settlement.notes = req.body.notes;
  if (req.body.settledAt !== undefined) {
    const parsedDate = new Date(req.body.settledAt);
    if (Number.isNaN(parsedDate.getTime())) throw new AppError('Invalid settledAt date', 400);
    settlement.settledAt = parsedDate;
  }

  await settlement.save();
  res.json({ settlement });
});

export const deleteSettlement = asyncHandler(async (req, res) => {
  const settlement = await Settlement.findOne({ _id: req.params.id, userId: req.user._id });
  if (!settlement) throw new AppError('Settlement not found', 404);

  await settlement.deleteOne();
  res.json({ message: 'Settlement deleted' });
});

