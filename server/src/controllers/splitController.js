import { z } from 'zod';
import Bill from '../models/Bill.js';
import Person from '../models/Person.js';
import SplitSession from '../models/SplitSession.js';
import Expense from '../models/Expense.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { computeSplitAllocations } from '../services/splitCalculator.js';

const itemUsageInputSchema = z.object({
  billItemId: z.string().min(1),
  amountPaise: z.number().int().positive('Used item amount must be positive'),
  participantKeys: z.array(z.string().min(1)).optional(),
});

const customAllocationInputSchema = z.object({
  participantKey: z.string().min(1),
  shareAmountPaise: z.number().int().min(0),
});

export const createSplitSessionSchema = z.object({
  sessionDate: z.string().optional(),
  label: z.string().trim().max(100).optional().default(''),
  splitMode: z.enum(['EQUAL', 'PER_ITEM', 'CUSTOM']).default('EQUAL'),
  itemUsages: z.array(itemUsageInputSchema).min(1, 'Pick at least one item to split'),
  participantKeys: z.array(z.string().min(1)).optional().default([]),
  customAllocations: z.array(customAllocationInputSchema).optional().default([]),
  notes: z.string().trim().max(300).optional().default(''),
});

export const createSplitSession = asyncHandler(async (req, res) => {
  const bill = await Bill.findOne({ _id: req.params.id, userId: req.user._id });
  if (!bill) throw new AppError('Bill not found', 404);
  if (bill.status === 'ARCHIVED') {
    throw new AppError('Cannot split an archived bill', 400);
  }

  const { sessionDate, label, splitMode, itemUsages, participantKeys, customAllocations, notes } =
    req.body;

  const parsedDate = sessionDate ? new Date(sessionDate) : new Date();
  if (Number.isNaN(parsedDate.getTime())) {
    throw new AppError('Invalid sessionDate', 400);
  }

  // Validate item usages against bill items & remaining balances
  const itemById = new Map(bill.items.map((item) => [item._id.toString(), item]));
  const seenItemIds = new Set();
  const validatedUsages = [];

  for (const usage of itemUsages) {
    if (seenItemIds.has(usage.billItemId)) {
      throw new AppError('Duplicate item in split session', 400);
    }
    seenItemIds.add(usage.billItemId);

    const billItem = itemById.get(usage.billItemId);
    if (!billItem) {
      throw new AppError(`Item ${usage.billItemId} not found on this bill`, 400);
    }
    if (usage.amountPaise > billItem.remainingAmountPaise) {
      throw new AppError(
        `Cannot use ₹${(usage.amountPaise / 100).toFixed(2)} of "${billItem.name}" — only ₹${(billItem.remainingAmountPaise / 100).toFixed(2)} remaining`,
        400
      );
    }

    validatedUsages.push({
      billItemId: billItem._id,
      itemName: billItem.name,
      amountPaise: usage.amountPaise,
      participantKeys: usage.participantKeys,
    });
  }

  // Gather all referenced non-SELF person IDs and verify ownership
  const referencedPersonIds = new Set();
  const collectKeys = (keys = []) => {
    for (const k of keys) {
      if (k !== 'SELF') referencedPersonIds.add(k);
    }
  };
  collectKeys(participantKeys);
  validatedUsages.forEach((u) => collectKeys(u.participantKeys));
  customAllocations.forEach((c) => {
    if (c.participantKey !== 'SELF') referencedPersonIds.add(c.participantKey);
  });

  const personIdList = [...referencedPersonIds];
  const peopleDocs =
    personIdList.length > 0
      ? await Person.find({ _id: { $in: personIdList }, userId: req.user._id }).lean()
      : [];

  const participantMap = new Map();
  participantMap.set('SELF', {
    isSelf: true,
    personId: null,
    personName: req.user.name || 'Me',
  });
  for (const p of peopleDocs) {
    participantMap.set(p._id.toString(), {
      isSelf: false,
      personId: p._id,
      personName: p.name,
    });
  }

  const { totalAmountPaise, normalizedUsages, allocations } = computeSplitAllocations({
    splitMode,
    itemUsages: validatedUsages,
    participantKeys,
    customAllocations,
    participantMap,
  });

  // Apply item usage deductions to the bill
  for (const u of normalizedUsages) {
    const billItem = itemById.get(u.billItemId.toString());
    billItem.usedAmountPaise += u.amountPaise;
  }
  bill.recalculateTotals();
  await bill.save();

  const session = await SplitSession.create({
    userId: req.user._id,
    billId: bill._id,
    sessionDate: parsedDate,
    label,
    splitMode,
    itemUsages: normalizedUsages,
    totalAmountPaise,
    allocations,
    notes,
  });

  // Sync user's own share into Expenses so Daily/Weekly/Monthly/Yearly analytics stay accurate
  let syncedExpense = null;
  const selfAllocation = allocations.find((a) => a.isSelf && a.shareAmountPaise > 0);
  if (selfAllocation) {
    const itemsText = normalizedUsages
      .map((u) => `${u.itemName} ₹${(u.amountPaise / 100).toFixed(2)}`)
      .join(', ');
    const expenseTitle = label ? `${bill.title} — ${label}` : `${bill.title} (My split share)`;

    syncedExpense = await Expense.create({
      userId: req.user._id,
      title: expenseTitle,
      category: bill.category || 'Groceries',
      amountPaise: selfAllocation.shareAmountPaise,
      expenseDate: parsedDate,
      sourceType: 'SPLIT_SHARE',
      billId: bill._id,
      splitSessionId: session._id,
      notes: notes ? `${itemsText} | ${notes}` : itemsText,
    });
  }

  res.status(201).json({ bill, session, syncedExpense });
});

export const updateSplitSession = asyncHandler(async (req, res) => {
  const { id: billId, sessionId } = req.params;

  const [bill, session] = await Promise.all([
    Bill.findOne({ _id: billId, userId: req.user._id }),
    SplitSession.findOne({ _id: sessionId, billId, userId: req.user._id }),
  ]);

  if (!bill) throw new AppError('Bill not found', 404);
  if (!session) throw new AppError('Split session not found', 404);

  const { sessionDate, label, splitMode, itemUsages, participantKeys, customAllocations, notes } =
    req.body;

  const parsedDate = sessionDate ? new Date(sessionDate) : session.sessionDate;
  if (Number.isNaN(parsedDate.getTime())) {
    throw new AppError('Invalid sessionDate', 400);
  }

  // Build map of old usages from this session so available remaining includes them
  const oldUsageByItemId = new Map(
    session.itemUsages.map((u) => [u.billItemId.toString(), u.amountPaise])
  );
  const itemById = new Map(bill.items.map((item) => [item._id.toString(), item]));
  const seenItemIds = new Set();
  const validatedUsages = [];

  for (const usage of itemUsages) {
    if (seenItemIds.has(usage.billItemId)) {
      throw new AppError('Duplicate item in split session', 400);
    }
    seenItemIds.add(usage.billItemId);

    const billItem = itemById.get(usage.billItemId);
    if (!billItem) {
      throw new AppError(`Item ${usage.billItemId} not found on this bill`, 400);
    }
    const previouslyUsedHere = oldUsageByItemId.get(usage.billItemId) || 0;
    const maxAllowed = billItem.remainingAmountPaise + previouslyUsedHere;
    if (usage.amountPaise > maxAllowed) {
      throw new AppError(
        `Cannot use ₹${(usage.amountPaise / 100).toFixed(2)} of "${billItem.name}" — only ₹${(maxAllowed / 100).toFixed(2)} available`,
        400
      );
    }

    validatedUsages.push({
      billItemId: billItem._id,
      itemName: billItem.name,
      amountPaise: usage.amountPaise,
      participantKeys: usage.participantKeys,
    });
  }

  const referencedPersonIds = new Set();
  const collectKeys = (keys = []) => {
    for (const k of keys) {
      if (k !== 'SELF') referencedPersonIds.add(k);
    }
  };
  collectKeys(participantKeys);
  validatedUsages.forEach((u) => collectKeys(u.participantKeys));
  customAllocations.forEach((c) => {
    if (c.participantKey !== 'SELF') referencedPersonIds.add(c.participantKey);
  });

  const personIdList = [...referencedPersonIds];
  const peopleDocs =
    personIdList.length > 0
      ? await Person.find({ _id: { $in: personIdList }, userId: req.user._id }).lean()
      : [];

  const participantMap = new Map();
  participantMap.set('SELF', {
    isSelf: true,
    personId: null,
    personName: req.user.name || 'Me',
  });
  for (const p of peopleDocs) {
    participantMap.set(p._id.toString(), {
      isSelf: false,
      personId: p._id,
      personName: p.name,
    });
  }

  const { totalAmountPaise, normalizedUsages, allocations } = computeSplitAllocations({
    splitMode,
    itemUsages: validatedUsages,
    participantKeys,
    customAllocations,
    participantMap,
  });

  // Restore old usages, then apply new usages
  for (const [itemId, oldPaise] of oldUsageByItemId.entries()) {
    const billItem = itemById.get(itemId);
    if (billItem) {
      billItem.usedAmountPaise = Math.max(0, billItem.usedAmountPaise - oldPaise);
    }
  }
  for (const u of normalizedUsages) {
    const billItem = itemById.get(u.billItemId.toString());
    if (billItem) {
      billItem.usedAmountPaise += u.amountPaise;
    }
  }
  if (bill.status === 'ARCHIVED') bill.status = 'OPEN';
  bill.recalculateTotals();
  await bill.save();

  session.sessionDate = parsedDate;
  session.label = label;
  session.splitMode = splitMode;
  session.itemUsages = normalizedUsages;
  session.totalAmountPaise = totalAmountPaise;
  session.allocations = allocations;
  session.notes = notes;
  await session.save();

  // Sync linked self-share Expense
  const selfAllocation = allocations.find((a) => a.isSelf && a.shareAmountPaise > 0);
  const existingExpense = await Expense.findOne({
    userId: req.user._id,
    splitSessionId: session._id,
  });

  if (selfAllocation) {
    const itemsText = normalizedUsages
      .map((u) => `${u.itemName} ₹${(u.amountPaise / 100).toFixed(2)}`)
      .join(', ');
    const expenseTitle = label ? `${bill.title} — ${label}` : `${bill.title} (My split share)`;
    const expenseNotes = notes ? `${itemsText} | ${notes}` : itemsText;

    if (existingExpense) {
      existingExpense.title = expenseTitle;
      existingExpense.category = bill.category || 'Groceries';
      existingExpense.amountPaise = selfAllocation.shareAmountPaise;
      existingExpense.expenseDate = parsedDate;
      existingExpense.notes = expenseNotes;
      await existingExpense.save();
    } else {
      await Expense.create({
        userId: req.user._id,
        title: expenseTitle,
        category: bill.category || 'Groceries',
        amountPaise: selfAllocation.shareAmountPaise,
        expenseDate: parsedDate,
        sourceType: 'SPLIT_SHARE',
        billId: bill._id,
        splitSessionId: session._id,
        notes: expenseNotes,
      });
    }
  } else if (existingExpense) {
    await existingExpense.deleteOne();
  }

  res.json({ bill, session });
});

export const deleteSplitSession = asyncHandler(async (req, res) => {
  const { id: billId, sessionId } = req.params;

  const [bill, session] = await Promise.all([
    Bill.findOne({ _id: billId, userId: req.user._id }),
    SplitSession.findOne({ _id: sessionId, billId, userId: req.user._id }),
  ]);

  if (!bill) throw new AppError('Bill not found', 404);
  if (!session) throw new AppError('Split session not found', 404);

  // Restore used amounts back to the bill items
  const itemById = new Map(bill.items.map((item) => [item._id.toString(), item]));
  for (const usage of session.itemUsages) {
    const billItem = itemById.get(usage.billItemId.toString());
    if (billItem) {
      billItem.usedAmountPaise = Math.max(0, billItem.usedAmountPaise - usage.amountPaise);
    }
  }
  if (bill.status === 'ARCHIVED') bill.status = 'OPEN';
  bill.recalculateTotals();
  await bill.save();

  await Promise.all([
    Expense.deleteMany({ userId: req.user._id, splitSessionId: session._id }),
    session.deleteOne(),
  ]);

  res.json({ message: 'Split session undone and bill balances restored', bill });
});

