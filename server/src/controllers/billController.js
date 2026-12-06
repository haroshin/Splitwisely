import { z } from 'zod';
import Bill from '../models/Bill.js';
import SplitSession from '../models/SplitSession.js';
import Expense from '../models/Expense.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';

const billItemInputSchema = z.object({
  name: z.string().trim().min(1, 'Item name is required').max(80),
  totalAmountPaise: z.number().int().positive('Item amount must be positive'),
});

export const createBillSchema = z.object({
  title: z.string().trim().min(1, 'Bill title is required').max(120),
  category: z.string().trim().min(1).max(50).default('Groceries'),
  purchaseDate: z.string().optional(),
  notes: z.string().trim().max(400).optional().default(''),
  items: z.array(billItemInputSchema).min(1, 'Add at least one item to the bill'),
});

export const updateBillSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  category: z.string().trim().min(1).max(50).optional(),
  purchaseDate: z.string().optional(),
  notes: z.string().trim().max(400).optional(),
  addItems: z.array(billItemInputSchema).optional(),
});

export const updateBillItemSchema = z.object({
  name: z.string().trim().min(1, 'Item name is required').max(80).optional(),
  totalAmountPaise: z.number().int().positive('Item amount must be positive').optional(),
});

export const closeBillSchema = z.object({
  mode: z.enum(['ASSIGN_SELF', 'ARCHIVE']).default('ASSIGN_SELF'),
  sessionDate: z.string().optional(),
  label: z.string().trim().max(100).optional(),
});

export const listBills = asyncHandler(async (req, res) => {
  const { status = 'ALL', q } = req.query;
  const filter = { userId: req.user._id, roomId: null };

  if (status === 'OPEN') {
    filter.status = 'OPEN';
  } else if (status === 'COMPLETED') {
    filter.status = { $in: ['COMPLETED', 'ARCHIVED'] };
  }

  if (q && q.trim()) {
    const regex = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ title: regex }, { category: regex }, { 'items.name': regex }];
  }

  const [bills, allStats] = await Promise.all([
    Bill.find(filter).sort({ purchaseDate: -1, createdAt: -1 }).lean(),
    Bill.aggregate([
      { $match: { userId: req.user._id, roomId: null } },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          remainingPaise: { $sum: '$remainingAmountPaise' },
        },
      },
    ]),
  ]);

  let openCount = 0;
  let completedCount = 0;
  let totalRemainingPaise = 0;
  for (const row of allStats) {
    if (row._id === 'OPEN') {
      openCount += row.count;
      totalRemainingPaise += row.remainingPaise;
    } else {
      completedCount += row.count;
    }
  }

  // Attach split session counts per bill for card badges
  const billIds = bills.map((b) => b._id);
  const sessionCounts = await SplitSession.aggregate([
    { $match: { userId: req.user._id, billId: { $in: billIds } } },
    { $group: { _id: '$billId', count: { $sum: 1 } } },
  ]);
  const countMap = new Map(sessionCounts.map((s) => [s._id.toString(), s.count]));
  const enriched = bills.map((b) => ({
    ...b,
    splitSessionCount: countMap.get(b._id.toString()) || 0,
  }));

  res.json({
    bills: enriched,
    stats: { openCount, completedCount, totalRemainingPaise },
  });
});

export const createBill = asyncHandler(async (req, res) => {
  const { title, category, purchaseDate, notes, items } = req.body;
  const parsedDate = purchaseDate ? new Date(purchaseDate) : new Date();
  if (Number.isNaN(parsedDate.getTime())) {
    throw new AppError('Invalid purchaseDate', 400);
  }

  const normalizedItems = items.map((item) => ({
    name: item.name,
    totalAmountPaise: item.totalAmountPaise,
    usedAmountPaise: 0,
    remainingAmountPaise: item.totalAmountPaise,
  }));

  const totalAmountPaise = normalizedItems.reduce((sum, i) => sum + i.totalAmountPaise, 0);

  const bill = await Bill.create({
    userId: req.user._id,
    title,
    category,
    purchaseDate: parsedDate,
    notes,
    items: normalizedItems,
    totalAmountPaise,
    usedAmountPaise: 0,
    remainingAmountPaise: totalAmountPaise,
    status: 'OPEN',
  });

  res.status(201).json({ bill });
});

export const getBillDetail = asyncHandler(async (req, res) => {
  const bill = await Bill.findOne({ _id: req.params.id, userId: req.user._id });
  if (!bill) throw new AppError('Bill not found', 404);

  const sessions = await SplitSession.find({
    userId: req.user._id,
    billId: bill._id,
  })
    .sort({ sessionDate: -1, createdAt: -1 })
    .lean();

  res.json({ bill, sessions });
});

export const updateBill = asyncHandler(async (req, res) => {
  const bill = await Bill.findOne({ _id: req.params.id, userId: req.user._id });
  if (!bill) throw new AppError('Bill not found', 404);

  if (req.body.title !== undefined) bill.title = req.body.title;
  if (req.body.category !== undefined) bill.category = req.body.category;
  if (req.body.notes !== undefined) bill.notes = req.body.notes;
  if (req.body.purchaseDate !== undefined) {
    const parsedDate = new Date(req.body.purchaseDate);
    if (Number.isNaN(parsedDate.getTime())) throw new AppError('Invalid purchaseDate', 400);
    bill.purchaseDate = parsedDate;
  }

  if (Array.isArray(req.body.addItems) && req.body.addItems.length > 0) {
    for (const item of req.body.addItems) {
      bill.items.push({
        name: item.name,
        totalAmountPaise: item.totalAmountPaise,
        usedAmountPaise: 0,
        remainingAmountPaise: item.totalAmountPaise,
      });
    }
    if (bill.status === 'ARCHIVED') bill.status = 'OPEN';
    bill.recalculateTotals();
  }

  await bill.save();
  res.json({ bill });
});

export const closeBill = asyncHandler(async (req, res) => {
  const bill = await Bill.findOne({ _id: req.params.id, userId: req.user._id });
  if (!bill) throw new AppError('Bill not found', 404);

  const { mode, sessionDate, label } = req.body;

  if (mode === 'ARCHIVE') {
    bill.status = 'ARCHIVED';
    bill.completedAt = new Date();
    await bill.save();
    return res.json({ bill, session: null });
  }

  // ASSIGN_SELF: allocate all remaining items 100% to self
  const remainingUsages = bill.items
    .filter((i) => i.remainingAmountPaise > 0)
    .map((i) => ({
      billItemId: i._id,
      itemName: i.name,
      amountPaise: i.remainingAmountPaise,
      participantKeys: ['SELF'],
    }));

  if (remainingUsages.length === 0) {
    bill.recalculateTotals();
    await bill.save();
    return res.json({ bill, session: null });
  }

  const parsedDate = sessionDate ? new Date(sessionDate) : new Date();
  const totalAmountPaise = remainingUsages.reduce((s, u) => s + u.amountPaise, 0);

  for (const item of bill.items) {
    if (item.remainingAmountPaise > 0) {
      item.usedAmountPaise = item.totalAmountPaise;
    }
  }
  bill.recalculateTotals();
  await bill.save();

  const sessionLabel = label || 'Remaining used by me';
  const session = await SplitSession.create({
    userId: req.user._id,
    billId: bill._id,
    sessionDate: Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate,
    label: sessionLabel,
    splitMode: 'EQUAL',
    itemUsages: remainingUsages,
    totalAmountPaise,
    allocations: [
      {
        isSelf: true,
        personId: null,
        personName: req.user.name || 'Me',
        shareAmountPaise: totalAmountPaise,
      },
    ],
    notes: 'Auto-assigned remaining balance to self',
  });

  await Expense.create({
    userId: req.user._id,
    title: `${bill.title} — ${sessionLabel}`,
    category: bill.category || 'Groceries',
    amountPaise: totalAmountPaise,
    expenseDate: session.sessionDate,
    sourceType: 'SPLIT_SHARE',
    billId: bill._id,
    splitSessionId: session._id,
    notes: remainingUsages.map((u) => `${u.itemName} ₹${(u.amountPaise / 100).toFixed(2)}`).join(', '),
  });

  res.json({ bill, session });
});

export const deleteBill = asyncHandler(async (req, res) => {
  const bill = await Bill.findOne({ _id: req.params.id, userId: req.user._id });
  if (!bill) throw new AppError('Bill not found', 404);

  await Promise.all([
    SplitSession.deleteMany({ userId: req.user._id, billId: bill._id }),
    Expense.deleteMany({ billId: bill._id, sourceType: { $in: ['SPLIT_SHARE', 'ROOM_SPLIT_SHARE'] } }),
    bill.deleteOne(),
  ]);

  res.json({ message: 'Bill and linked split sessions deleted' });
});

export const updateBillItem = asyncHandler(async (req, res) => {
  const bill = await Bill.findOne({ _id: req.params.id, userId: req.user._id });
  if (!bill) throw new AppError('Bill not found', 404);

  const item = bill.items.id(req.params.itemId);
  if (!item) throw new AppError('Bill item not found', 404);

  if (req.body.totalAmountPaise !== undefined) {
    if (req.body.totalAmountPaise < item.usedAmountPaise) {
      throw new AppError(
        `Cannot reduce "${item.name}" below already-split amount (₹${(item.usedAmountPaise / 100).toFixed(2)})`,
        400
      );
    }
    item.totalAmountPaise = req.body.totalAmountPaise;
  }

  const oldName = item.name;
  if (req.body.name !== undefined) {
    item.name = req.body.name;
  }

  if (bill.status === 'ARCHIVED' && item.totalAmountPaise > item.usedAmountPaise) {
    bill.status = 'OPEN';
  }
  bill.recalculateTotals();
  await bill.save();

  // Keep item name in sync on existing split sessions for this bill
  if (req.body.name !== undefined && req.body.name !== oldName) {
    await SplitSession.updateMany(
      { userId: req.user._id, billId: bill._id, 'itemUsages.billItemId': item._id },
      { $set: { 'itemUsages.$[elem].itemName': item.name } },
      { arrayFilters: [{ 'elem.billItemId': item._id }] }
    );
  }

  res.json({ bill });
});

export const deleteBillItem = asyncHandler(async (req, res) => {
  const bill = await Bill.findOne({ _id: req.params.id, userId: req.user._id });
  if (!bill) throw new AppError('Bill not found', 404);

  const item = bill.items.id(req.params.itemId);
  if (!item) throw new AppError('Bill item not found', 404);

  if (item.usedAmountPaise > 0) {
    throw new AppError(
      `"${item.name}" already has ₹${(item.usedAmountPaise / 100).toFixed(2)} split. Undo or edit those split sessions first.`,
      400
    );
  }

  if (bill.items.length <= 1) {
    throw new AppError('A bill must have at least one item. Delete the entire bill instead.', 400);
  }

  item.deleteOne();
  bill.recalculateTotals();
  await bill.save();

  res.json({ bill });
});

