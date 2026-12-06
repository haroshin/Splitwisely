import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import Room from '../models/Room.js';
import Bill from '../models/Bill.js';
import SplitSession from '../models/SplitSession.js';
import Expense from '../models/Expense.js';
import RoomSettlement from '../models/RoomSettlement.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { computeSplitAllocations } from '../services/splitCalculator.js';
import { computeRoomBalances } from '../services/roomBalanceService.js';

const ROOM_PREFIXES = {
  HOSTEL: 'HSTL',
  FLAT: 'FLAT',
  VILLA: 'VILA',
  TRIP: 'TRIP',
  OTHER: 'ROOM',
};

async function generateUniqueInviteCode(roomType = 'FLAT') {
  const prefix = ROOM_PREFIXES[roomType] || 'ROOM';
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 10; attempt += 1) {
    let suffix = '';
    const bytes = crypto.randomBytes(4);
    for (let i = 0; i < 4; i += 1) {
      suffix += chars[bytes[i] % chars.length];
    }
    const code = `${prefix}-${suffix}`;
    const exists = await Room.exists({ inviteCode: code });
    if (!exists) return code;
  }
  return `${prefix}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

async function requireRoomMember(roomId, userId) {
  const room = await Room.findById(roomId);
  if (!room) throw new AppError('Room not found', 404);
  const member = room.members.find((m) => m.userId.toString() === userId.toString());
  if (!member) throw new AppError('You are not a member of this room', 403);
  return { room, member };
}

async function syncRoomSessionExpenses({ room, bill, session }) {
  // Remove previous synced expenses for this split session and re-insert current allocations
  await Expense.deleteMany({ splitSessionId: session._id, sourceType: 'ROOM_SPLIT_SHARE' });

  const itemsText = session.itemUsages
    .map((u) => `${u.itemName} ₹${(u.amountPaise / 100).toFixed(2)}`)
    .join(', ');
  const baseTitle = session.label ? `${bill.title} — ${session.label}` : bill.title;
  const expenseNotes = session.notes
    ? `${itemsText} | Paid by ${session.paidByName} | ${session.notes}`
    : `${itemsText} | Paid by ${session.paidByName}`;

  const docs = session.allocations
    .filter((a) => a.memberUserId && a.shareAmountPaise > 0)
    .map((a) => ({
      userId: a.memberUserId,
      title: `${baseTitle} (${room.name})`,
      category: bill.category || 'Groceries',
      amountPaise: a.shareAmountPaise,
      expenseDate: session.sessionDate,
      sourceType: 'ROOM_SPLIT_SHARE',
      roomId: room._id,
      roomName: room.name,
      billId: bill._id,
      splitSessionId: session._id,
      notes: expenseNotes,
    }));

  if (docs.length > 0) {
    await Expense.insertMany(docs);
  }
}

// Validation Schemas
export const createRoomSchema = z.object({
  name: z.string().trim().min(2, 'Room name must be at least 2 characters').max(80),
  roomType: z.enum(['HOSTEL', 'FLAT', 'VILLA', 'TRIP', 'OTHER']).default('FLAT'),
  description: z.string().trim().max(200).optional().default(''),
  passcode: z
    .string()
    .trim()
    .min(4, 'Passcode / PIN must be at least 4 characters')
    .max(32),
});

export const joinRoomSchema = z.object({
  inviteCode: z.string().trim().min(4, 'Room code is required').max(24),
  passcode: z.string().trim().min(1, 'Room passcode is required').max(32),
});

export const updateRoomSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  roomType: z.enum(['HOSTEL', 'FLAT', 'VILLA', 'TRIP', 'OTHER']).optional(),
  description: z.string().trim().max(200).optional(),
  passcode: z.string().trim().min(4).max(32).optional(),
});

const billItemInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  totalAmountPaise: z.number().int().positive(),
});

export const createRoomBillSchema = z.object({
  title: z.string().trim().min(1, 'Bill title is required').max(120),
  category: z.string().trim().min(1).max(50).default('Groceries'),
  purchaseDate: z.string().optional(),
  notes: z.string().trim().max(400).optional().default(''),
  paidByUserId: z.string().optional(),
  items: z.array(billItemInputSchema).min(1, 'Add at least one item'),
});

export const updateRoomBillSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  category: z.string().trim().min(1).max(50).optional(),
  purchaseDate: z.string().optional(),
  notes: z.string().trim().max(400).optional(),
  paidByUserId: z.string().optional(),
  addItems: z.array(billItemInputSchema).optional(),
});

export const updateRoomBillItemSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  totalAmountPaise: z.number().int().positive().optional(),
});

export const closeRoomBillSchema = z.object({
  mode: z.enum(['ASSIGN_PAYER', 'ARCHIVE']).default('ASSIGN_PAYER'),
  sessionDate: z.string().optional(),
  label: z.string().trim().max(100).optional(),
});

export const roomSplitSchema = z.object({
  sessionDate: z.string().optional(),
  label: z.string().trim().max(100).optional().default(''),
  splitMode: z.enum(['EQUAL', 'PER_ITEM', 'CUSTOM']).default('EQUAL'),
  paidByUserId: z.string().optional(),
  itemUsages: z
    .array(
      z.object({
        billItemId: z.string().min(1),
        amountPaise: z.number().int().positive(),
        participantKeys: z.array(z.string().min(1)).optional(),
      })
    )
    .min(1, 'Pick at least one item to split'),
  participantKeys: z.array(z.string().min(1)).optional().default([]),
  customAllocations: z
    .array(
      z.object({
        participantKey: z.string().min(1),
        shareAmountPaise: z.number().int().min(0),
      })
    )
    .optional()
    .default([]),
  notes: z.string().trim().max(300).optional().default(''),
});

export const createRoomSettlementSchema = z.object({
  fromUserId: z.string().min(1, 'Select who paid'),
  toUserId: z.string().min(1, 'Select who received'),
  amountPaise: z.number().int().positive('Amount must be positive'),
  settledAt: z.string().optional(),
  paymentMethod: z.enum(['UPI', 'CASH', 'BANK', 'OTHER']).default('UPI'),
  notes: z.string().trim().max(250).optional().default(''),
});

export const updateRoomSettlementSchema = z.object({
  fromUserId: z.string().min(1).optional(),
  toUserId: z.string().min(1).optional(),
  amountPaise: z.number().int().positive().optional(),
  settledAt: z.string().optional(),
  paymentMethod: z.enum(['UPI', 'CASH', 'BANK', 'OTHER']).optional(),
  notes: z.string().trim().max(250).optional(),
});

// ---- ROOM CONTROLLERS ----

export const listRooms = asyncHandler(async (req, res) => {
  const rooms = await Room.find({ 'members.userId': req.user._id })
    .sort({ updatedAt: -1 })
    .lean();

  const uidStr = req.user._id.toString();

  const enriched = await Promise.all(
    rooms.map(async (room) => {
      const [balData, openBillsAgg] = await Promise.all([
        computeRoomBalances(room),
        Bill.aggregate([
          { $match: { roomId: room._id, status: 'OPEN' } },
          {
            $group: {
              _id: null,
              count: { $sum: 1 },
              remainingPaise: { $sum: '$remainingAmountPaise' },
            },
          },
        ]),
      ]);

      const myBal = balData.memberBalances.find((m) => m.userId === uidStr);
      return {
        _id: room._id,
        name: room.name,
        roomType: room.roomType,
        description: room.description,
        inviteCode: room.inviteCode,
        memberCount: room.members.length,
        members: room.members,
        myRole: room.members.find((m) => m.userId.toString() === uidStr)?.role || 'MEMBER',
        myNetBalancePaise: myBal?.netBalancePaise || 0,
        totalRoomSpendPaise: balData.totalRoomSpendPaise,
        openBillsCount: openBillsAgg[0]?.count || 0,
        openBillsRemainingPaise: openBillsAgg[0]?.remainingPaise || 0,
        pendingTransfersCount: balData.suggestedTransfers.length,
        updatedAt: room.updatedAt,
      };
    })
  );

  res.json({ rooms: enriched });
});

export const createRoom = asyncHandler(async (req, res) => {
  const { name, roomType, description, passcode } = req.body;
  const inviteCode = await generateUniqueInviteCode(roomType);
  const passcodeHash = await bcrypt.hash(passcode, 10);

  const room = await Room.create({
    name,
    roomType,
    description,
    inviteCode,
    passcodeHash,
    createdBy: req.user._id,
    members: [
      {
        userId: req.user._id,
        name: req.user.name,
        email: req.user.email,
        avatarUrl: req.user.avatarUrl || '',
        role: 'ADMIN',
      },
    ],
  });

  res.status(201).json({ room: room.toSafeJSON() });
});

export const joinRoom = asyncHandler(async (req, res) => {
  const normalizedCode = req.body.inviteCode.trim().toUpperCase();
  const room = await Room.findOne({ inviteCode: normalizedCode });
  if (!room) {
    throw new AppError('Invalid room code. Please double-check and try again.', 404);
  }

  const validPass = await bcrypt.compare(req.body.passcode, room.passcodeHash);
  if (!validPass) {
    throw new AppError('Incorrect room passcode', 401);
  }

  const alreadyMember = room.members.some(
    (m) => m.userId.toString() === req.user._id.toString()
  );
  if (!alreadyMember) {
    room.members.push({
      userId: req.user._id,
      name: req.user.name,
      email: req.user.email,
      avatarUrl: req.user.avatarUrl || '',
      role: 'MEMBER',
    });
    await room.save();
  }

  res.json({ room: room.toSafeJSON(), alreadyMember });
});

export const getRoomDetail = asyncHandler(async (req, res) => {
  const { room, member } = await requireRoomMember(req.params.roomId, req.user._id);

  const [balData, bills] = await Promise.all([
    computeRoomBalances(room),
    Bill.find({ roomId: room._id }).sort({ purchaseDate: -1, createdAt: -1 }).lean(),
  ]);

  const billIds = bills.map((b) => b._id);
  const sessionCounts = await SplitSession.aggregate([
    { $match: { roomId: room._id, billId: { $in: billIds } } },
    { $group: { _id: '$billId', count: { $sum: 1 } } },
  ]);
  const countMap = new Map(sessionCounts.map((s) => [s._id.toString(), s.count]));
  const billTitleMap = new Map(bills.map((b) => [b._id.toString(), b.title]));

  const enrichedBills = bills.map((b) => ({
    ...b,
    splitSessionCount: countMap.get(b._id.toString()) || 0,
  }));

  const enrichedSessions = balData.sessions.map((s) => ({
    ...s,
    billTitle: billTitleMap.get(s.billId.toString()) || 'Bill',
  }));

  res.json({
    room: room.toSafeJSON(),
    myRole: member.role,
    totalRoomSpendPaise: balData.totalRoomSpendPaise,
    memberBalances: balData.memberBalances,
    suggestedTransfers: balData.suggestedTransfers,
    bills: enrichedBills,
    sessions: enrichedSessions,
    settlements: balData.settlements,
    shareSummaryText: balData.shareSummaryText,
  });
});

export const updateRoom = asyncHandler(async (req, res) => {
  const { room, member } = await requireRoomMember(req.params.roomId, req.user._id);
  if (member.role !== 'ADMIN') {
    throw new AppError('Only the Room Admin can update room settings', 403);
  }

  if (req.body.name !== undefined) room.name = req.body.name;
  if (req.body.roomType !== undefined) room.roomType = req.body.roomType;
  if (req.body.description !== undefined) room.description = req.body.description;
  if (req.body.passcode !== undefined) {
    room.passcodeHash = await bcrypt.hash(req.body.passcode, 10);
  }

  await room.save();

  if (req.body.name !== undefined) {
    await Expense.updateMany({ roomId: room._id }, { $set: { roomName: room.name } });
  }

  res.json({ room: room.toSafeJSON() });
});

export const deleteRoom = asyncHandler(async (req, res) => {
  const { room, member } = await requireRoomMember(req.params.roomId, req.user._id);
  if (member.role !== 'ADMIN') {
    throw new AppError('Only the Room Admin can delete this room', 403);
  }

  await Promise.all([
    Bill.deleteMany({ roomId: room._id }),
    SplitSession.deleteMany({ roomId: room._id }),
    RoomSettlement.deleteMany({ roomId: room._id }),
    Expense.deleteMany({ roomId: room._id, sourceType: 'ROOM_SPLIT_SHARE' }),
    room.deleteOne(),
  ]);

  res.json({ message: 'Room and all shared room records deleted' });
});

export const leaveRoom = asyncHandler(async (req, res) => {
  const { room, member } = await requireRoomMember(req.params.roomId, req.user._id);
  if (member.role === 'ADMIN') {
    throw new AppError(
      'As the Room Admin, delete the room instead of leaving (or keep managing it).',
      400
    );
  }

  room.members = room.members.filter(
    (m) => m.userId.toString() !== req.user._id.toString()
  );
  await room.save();

  res.json({ message: 'You have left the room' });
});

export const removeRoomMember = asyncHandler(async (req, res) => {
  const { room, member } = await requireRoomMember(req.params.roomId, req.user._id);
  if (member.role !== 'ADMIN') {
    throw new AppError('Only the Room Admin can remove members', 403);
  }
  if (req.params.memberId === req.user._id.toString()) {
    throw new AppError('Admin cannot remove themselves', 400);
  }

  const beforeLen = room.members.length;
  room.members = room.members.filter((m) => m.userId.toString() !== req.params.memberId);
  if (room.members.length === beforeLen) {
    throw new AppError('Member not found in this room', 404);
  }
  await room.save();

  res.json({ room: room.toSafeJSON() });
});

// ---- ROOM BILLS ----

export const createRoomBill = asyncHandler(async (req, res) => {
  const { room } = await requireRoomMember(req.params.roomId, req.user._id);
  const { title, category, purchaseDate, notes, paidByUserId, items } = req.body;

  const payerIdStr = paidByUserId || req.user._id.toString();
  const payer = room.members.find((m) => m.userId.toString() === payerIdStr);
  if (!payer) throw new AppError('Selected payer is not a member of this room', 400);

  const parsedDate = purchaseDate ? new Date(purchaseDate) : new Date();
  if (Number.isNaN(parsedDate.getTime())) throw new AppError('Invalid purchaseDate', 400);

  const normalizedItems = items.map((item) => ({
    name: item.name,
    totalAmountPaise: item.totalAmountPaise,
    usedAmountPaise: 0,
    remainingAmountPaise: item.totalAmountPaise,
  }));
  const totalAmountPaise = normalizedItems.reduce((sum, i) => sum + i.totalAmountPaise, 0);

  const bill = await Bill.create({
    userId: req.user._id,
    roomId: room._id,
    paidByUserId: payer.userId,
    paidByName: payer.name,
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

export const getRoomBillDetail = asyncHandler(async (req, res) => {
  const { room } = await requireRoomMember(req.params.roomId, req.user._id);
  const bill = await Bill.findOne({ _id: req.params.billId, roomId: room._id });
  if (!bill) throw new AppError('Room bill not found', 404);

  const sessions = await SplitSession.find({ roomId: room._id, billId: bill._id })
    .sort({ sessionDate: -1, createdAt: -1 })
    .lean();

  res.json({ room: room.toSafeJSON(), bill, sessions });
});

export const updateRoomBill = asyncHandler(async (req, res) => {
  const { room } = await requireRoomMember(req.params.roomId, req.user._id);
  const bill = await Bill.findOne({ _id: req.params.billId, roomId: room._id });
  if (!bill) throw new AppError('Room bill not found', 404);

  if (req.body.title !== undefined) bill.title = req.body.title;
  if (req.body.category !== undefined) bill.category = req.body.category;
  if (req.body.notes !== undefined) bill.notes = req.body.notes;
  if (req.body.purchaseDate !== undefined) {
    const parsedDate = new Date(req.body.purchaseDate);
    if (Number.isNaN(parsedDate.getTime())) throw new AppError('Invalid purchaseDate', 400);
    bill.purchaseDate = parsedDate;
  }

  if (req.body.paidByUserId !== undefined) {
    const payer = room.members.find(
      (m) => m.userId.toString() === req.body.paidByUserId.toString()
    );
    if (!payer) throw new AppError('Selected payer is not a member of this room', 400);
    bill.paidByUserId = payer.userId;
    bill.paidByName = payer.name;
    // Also update existing sessions of this bill to reflect corrected bill payer
    await SplitSession.updateMany(
      { roomId: room._id, billId: bill._id },
      { $set: { paidByUserId: payer.userId, paidByName: payer.name } }
    );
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

export const updateRoomBillItem = asyncHandler(async (req, res) => {
  const { room } = await requireRoomMember(req.params.roomId, req.user._id);
  const bill = await Bill.findOne({ _id: req.params.billId, roomId: room._id });
  if (!bill) throw new AppError('Room bill not found', 404);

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
  if (req.body.name !== undefined) item.name = req.body.name;

  if (bill.status === 'ARCHIVED' && item.totalAmountPaise > item.usedAmountPaise) {
    bill.status = 'OPEN';
  }
  bill.recalculateTotals();
  await bill.save();

  if (req.body.name !== undefined && req.body.name !== oldName) {
    await SplitSession.updateMany(
      { roomId: room._id, billId: bill._id, 'itemUsages.billItemId': item._id },
      { $set: { 'itemUsages.$[elem].itemName': item.name } },
      { arrayFilters: [{ 'elem.billItemId': item._id }] }
    );
  }

  res.json({ bill });
});

export const deleteRoomBillItem = asyncHandler(async (req, res) => {
  const { room } = await requireRoomMember(req.params.roomId, req.user._id);
  const bill = await Bill.findOne({ _id: req.params.billId, roomId: room._id });
  if (!bill) throw new AppError('Room bill not found', 404);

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

export const closeRoomBill = asyncHandler(async (req, res) => {
  const { room } = await requireRoomMember(req.params.roomId, req.user._id);
  const bill = await Bill.findOne({ _id: req.params.billId, roomId: room._id });
  if (!bill) throw new AppError('Room bill not found', 404);

  const { mode, sessionDate, label } = req.body;
  if (mode === 'ARCHIVE') {
    bill.status = 'ARCHIVED';
    bill.completedAt = new Date();
    await bill.save();
    return res.json({ bill, session: null });
  }

  const remainingUsages = bill.items
    .filter((i) => i.remainingAmountPaise > 0)
    .map((i) => ({
      billItemId: i._id,
      itemName: i.name,
      amountPaise: i.remainingAmountPaise,
      participantKeys: [bill.paidByUserId.toString()],
    }));

  if (remainingUsages.length === 0) {
    bill.recalculateTotals();
    await bill.save();
    return res.json({ bill, session: null });
  }

  const parsedDate = sessionDate ? new Date(sessionDate) : new Date();
  const totalAmountPaise = remainingUsages.reduce((s, u) => s + u.amountPaise, 0);

  for (const item of bill.items) {
    if (item.remainingAmountPaise > 0) item.usedAmountPaise = item.totalAmountPaise;
  }
  bill.recalculateTotals();
  await bill.save();

  const sessionLabel = label || `Remaining used by ${bill.paidByName}`;
  const session = await SplitSession.create({
    userId: req.user._id,
    createdBy: req.user._id,
    roomId: room._id,
    billId: bill._id,
    paidByUserId: bill.paidByUserId,
    paidByName: bill.paidByName,
    sessionDate: Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate,
    label: sessionLabel,
    splitMode: 'EQUAL',
    itemUsages: remainingUsages,
    totalAmountPaise,
    allocations: [
      {
        isSelf: false,
        personId: null,
        memberUserId: bill.paidByUserId,
        personName: bill.paidByName,
        shareAmountPaise: totalAmountPaise,
      },
    ],
    notes: 'Auto-assigned remaining balance to payer',
  });

  await syncRoomSessionExpenses({ room, bill, session });
  res.json({ bill, session });
});

export const deleteRoomBill = asyncHandler(async (req, res) => {
  const { room } = await requireRoomMember(req.params.roomId, req.user._id);
  const bill = await Bill.findOne({ _id: req.params.billId, roomId: room._id });
  if (!bill) throw new AppError('Room bill not found', 404);

  await Promise.all([
    SplitSession.deleteMany({ roomId: room._id, billId: bill._id }),
    Expense.deleteMany({ roomId: room._id, billId: bill._id, sourceType: 'ROOM_SPLIT_SHARE' }),
    bill.deleteOne(),
  ]);

  res.json({ message: 'Room bill deleted' });
});

// ---- ROOM SPLITS ----

function buildRoomParticipantMap(room) {
  const map = new Map();
  for (const m of room.members) {
    map.set(m.userId.toString(), {
      isSelf: false,
      personId: null,
      memberUserId: m.userId,
      personName: m.name,
    });
  }
  return map;
}

export const createRoomSplit = asyncHandler(async (req, res) => {
  const { room } = await requireRoomMember(req.params.roomId, req.user._id);
  const bill = await Bill.findOne({ _id: req.params.billId, roomId: room._id });
  if (!bill) throw new AppError('Room bill not found', 404);
  if (bill.status === 'ARCHIVED') throw new AppError('Cannot split an archived bill', 400);

  const {
    sessionDate,
    label,
    splitMode,
    paidByUserId,
    itemUsages,
    participantKeys,
    customAllocations,
    notes,
  } = req.body;

  const parsedDate = sessionDate ? new Date(sessionDate) : new Date();
  if (Number.isNaN(parsedDate.getTime())) throw new AppError('Invalid sessionDate', 400);

  const payerId = paidByUserId || bill.paidByUserId?.toString() || req.user._id.toString();
  const payerMember = room.members.find((m) => m.userId.toString() === payerId);
  const paidByName = payerMember?.name || bill.paidByName || req.user.name;

  const itemById = new Map(bill.items.map((item) => [item._id.toString(), item]));
  const seenItemIds = new Set();
  const validatedUsages = [];

  for (const usage of itemUsages) {
    if (seenItemIds.has(usage.billItemId)) {
      throw new AppError('Duplicate item in split session', 400);
    }
    seenItemIds.add(usage.billItemId);

    const billItem = itemById.get(usage.billItemId);
    if (!billItem) throw new AppError(`Item ${usage.billItemId} not found on this bill`, 400);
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

  const participantMap = buildRoomParticipantMap(room);
  const { totalAmountPaise, normalizedUsages, allocations } = computeSplitAllocations({
    splitMode,
    itemUsages: validatedUsages,
    participantKeys,
    customAllocations,
    participantMap,
  });

  for (const u of normalizedUsages) {
    const billItem = itemById.get(u.billItemId.toString());
    billItem.usedAmountPaise += u.amountPaise;
  }
  bill.recalculateTotals();
  await bill.save();

  const session = await SplitSession.create({
    userId: req.user._id,
    createdBy: req.user._id,
    roomId: room._id,
    billId: bill._id,
    paidByUserId: payerMember?.userId || bill.paidByUserId || req.user._id,
    paidByName,
    sessionDate: parsedDate,
    label,
    splitMode,
    itemUsages: normalizedUsages,
    totalAmountPaise,
    allocations,
    notes,
  });

  await syncRoomSessionExpenses({ room, bill, session });
  res.status(201).json({ bill, session });
});

export const updateRoomSplit = asyncHandler(async (req, res) => {
  const { room } = await requireRoomMember(req.params.roomId, req.user._id);
  const [bill, session] = await Promise.all([
    Bill.findOne({ _id: req.params.billId, roomId: room._id }),
    SplitSession.findOne({ _id: req.params.sessionId, billId: req.params.billId, roomId: room._id }),
  ]);

  if (!bill) throw new AppError('Room bill not found', 404);
  if (!session) throw new AppError('Split session not found', 404);

  const {
    sessionDate,
    label,
    splitMode,
    paidByUserId,
    itemUsages,
    participantKeys,
    customAllocations,
    notes,
  } = req.body;

  const parsedDate = sessionDate ? new Date(sessionDate) : session.sessionDate;
  if (Number.isNaN(parsedDate.getTime())) throw new AppError('Invalid sessionDate', 400);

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
    if (!billItem) throw new AppError(`Item ${usage.billItemId} not found on this bill`, 400);
    const maxAllowed = billItem.remainingAmountPaise + (oldUsageByItemId.get(usage.billItemId) || 0);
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

  const participantMap = buildRoomParticipantMap(room);
  const { totalAmountPaise, normalizedUsages, allocations } = computeSplitAllocations({
    splitMode,
    itemUsages: validatedUsages,
    participantKeys,
    customAllocations,
    participantMap,
  });

  for (const [itemId, oldPaise] of oldUsageByItemId.entries()) {
    const billItem = itemById.get(itemId);
    if (billItem) billItem.usedAmountPaise = Math.max(0, billItem.usedAmountPaise - oldPaise);
  }
  for (const u of normalizedUsages) {
    const billItem = itemById.get(u.billItemId.toString());
    if (billItem) billItem.usedAmountPaise += u.amountPaise;
  }
  if (bill.status === 'ARCHIVED') bill.status = 'OPEN';
  bill.recalculateTotals();
  await bill.save();

  if (paidByUserId) {
    const payer = room.members.find((m) => m.userId.toString() === paidByUserId);
    if (payer) {
      session.paidByUserId = payer.userId;
      session.paidByName = payer.name;
    }
  }

  session.sessionDate = parsedDate;
  session.label = label;
  session.splitMode = splitMode;
  session.itemUsages = normalizedUsages;
  session.totalAmountPaise = totalAmountPaise;
  session.allocations = allocations;
  session.notes = notes;
  await session.save();

  await syncRoomSessionExpenses({ room, bill, session });
  res.json({ bill, session });
});

export const deleteRoomSplit = asyncHandler(async (req, res) => {
  const { room } = await requireRoomMember(req.params.roomId, req.user._id);
  const [bill, session] = await Promise.all([
    Bill.findOne({ _id: req.params.billId, roomId: room._id }),
    SplitSession.findOne({ _id: req.params.sessionId, billId: req.params.billId, roomId: room._id }),
  ]);

  if (!bill) throw new AppError('Room bill not found', 404);
  if (!session) throw new AppError('Split session not found', 404);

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
    Expense.deleteMany({ splitSessionId: session._id, sourceType: 'ROOM_SPLIT_SHARE' }),
    session.deleteOne(),
  ]);

  res.json({ message: 'Room split undone and item balances restored', bill });
});

// ---- ROOM SETTLEMENTS ----

export const createRoomSettlement = asyncHandler(async (req, res) => {
  const { room } = await requireRoomMember(req.params.roomId, req.user._id);
  const { fromUserId, toUserId, amountPaise, settledAt, paymentMethod, notes } = req.body;

  if (toUserId !== req.user._id.toString()) {
    throw new AppError(
      'Only the person receiving the money can mark this payment as received.',
      403
    );
  }

  if (fromUserId === toUserId) {
    throw new AppError('Payer and receiver must be different room members', 400);
  }

  const fromMember = room.members.find((m) => m.userId.toString() === fromUserId);
  const toMember = room.members.find((m) => m.userId.toString() === toUserId);
  if (!fromMember || !toMember) {
    throw new AppError('Both payer and receiver must be members of this room', 400);
  }

  const parsedDate = settledAt ? new Date(settledAt) : new Date();
  if (Number.isNaN(parsedDate.getTime())) throw new AppError('Invalid settledAt date', 400);

  const settlement = await RoomSettlement.create({
    roomId: room._id,
    fromUserId: fromMember.userId,
    fromUserName: fromMember.name,
    toUserId: toMember.userId,
    toUserName: toMember.name,
    amountPaise,
    settledAt: parsedDate,
    paymentMethod,
    notes,
    createdBy: req.user._id,
  });

  res.status(201).json({ settlement });
});

export const updateRoomSettlement = asyncHandler(async (req, res) => {
  const { room } = await requireRoomMember(req.params.roomId, req.user._id);
  const settlement = await RoomSettlement.findOne({
    _id: req.params.settlementId,
    roomId: room._id,
  });
  if (!settlement) throw new AppError('Room settlement not found', 404);

  if (settlement.toUserId.toString() !== req.user._id.toString()) {
    throw new AppError('Only the person who received this payment can edit it.', 403);
  }

  const nextFrom = req.body.fromUserId || settlement.fromUserId.toString();
  const nextTo = settlement.toUserId.toString();
  if (req.body.toUserId && req.body.toUserId !== nextTo) {
    throw new AppError('Receiver cannot be changed to another member.', 403);
  }
  if (nextFrom === nextTo) {
    throw new AppError('Payer and receiver must be different room members', 400);
  }

  if (req.body.fromUserId) {
    const m = room.members.find((x) => x.userId.toString() === req.body.fromUserId);
    if (!m) throw new AppError('Selected payer is not in this room', 400);
    settlement.fromUserId = m.userId;
    settlement.fromUserName = m.name;
  }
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

export const deleteRoomSettlement = asyncHandler(async (req, res) => {
  const { room } = await requireRoomMember(req.params.roomId, req.user._id);
  const settlement = await RoomSettlement.findOne({
    _id: req.params.settlementId,
    roomId: room._id,
  });
  if (!settlement) throw new AppError('Room settlement not found', 404);

  if (settlement.toUserId.toString() !== req.user._id.toString()) {
    throw new AppError('Only the person who received this payment can delete it.', 403);
  }

  await settlement.deleteOne();
  res.json({ message: 'Room settlement deleted' });
});

