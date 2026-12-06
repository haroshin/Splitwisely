import { z } from 'zod';
import Bill from '../models/Bill.js';
import Person from '../models/Person.js';
import Room from '../models/Room.js';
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

/**
 * Resolves participant keys of three types:
 *  - 'SELF'
 *  - '<personObjectId>' (personal contact)
 *  - 'ROOM:<roomId>:<memberUserId>' (roommate from a shared Room)
 */
async function buildParticipantMap({ user, participantKeys, itemUsages, customAllocations }) {
  const personIds = new Set();
  const roomRefs = []; // { key, roomId, memberUserId }
  const roomIds = new Set();

  const inspectKey = (k) => {
    if (!k || k === 'SELF') return;
    if (k.startsWith('ROOM:')) {
      const parts = k.split(':');
      if (parts.length === 3 && parts[1] && parts[2]) {
        roomIds.add(parts[1]);
        roomRefs.push({ key: k, roomId: parts[1], memberUserId: parts[2] });
      }
      return;
    }
    personIds.add(k);
  };

  (participantKeys || []).forEach(inspectKey);
  (itemUsages || []).forEach((u) => (u.participantKeys || []).forEach(inspectKey));
  (customAllocations || []).forEach((c) => inspectKey(c.participantKey));

  const [peopleDocs, roomDocs] = await Promise.all([
    personIds.size > 0
      ? Person.find({ _id: { $in: [...personIds] }, userId: user._id }).lean()
      : [],
    roomIds.size > 0
      ? Room.find({ _id: { $in: [...roomIds] }, 'members.userId': user._id }).lean()
      : [],
  ]);

  // Also load any rooms referenced by linked personal contacts (e.g., Suru -> Sooraj in Villa 4B)
  const linkedRoomIds = peopleDocs
    .map((p) => p.linkedRoomId?.toString())
    .filter((id) => id && !roomIds.has(id));
  const extraRooms =
    linkedRoomIds.length > 0
      ? await Room.find({ _id: { $in: [...new Set(linkedRoomIds)] }, 'members.userId': user._id }).lean()
      : [];

  const roomById = new Map([...roomDocs, ...extraRooms].map((r) => [r._id.toString(), r]));

  const participantMap = new Map();
  participantMap.set('SELF', {
    isSelf: true,
    personId: null,
    memberUserId: user._id,
    roomId: null,
    personName: user.name || 'Me',
  });

  for (const p of peopleDocs) {
    const linkedRoom = p.linkedRoomId ? roomById.get(p.linkedRoomId.toString()) : null;
    const isValidLink =
      linkedRoom &&
      p.linkedUserId &&
      linkedRoom.members.some((m) => m.userId.toString() === p.linkedUserId.toString());

    participantMap.set(p._id.toString(), {
      isSelf: false,
      personId: p._id,
      memberUserId: isValidLink ? p.linkedUserId : null,
      roomId: isValidLink ? linkedRoom._id : null,
      roomName: isValidLink ? linkedRoom.name : '',
      personName: p.name,
    });
  }

  for (const ref of roomRefs) {
    const room = roomById.get(ref.roomId);
    if (!room) continue;
    const member = room.members.find((m) => m.userId.toString() === ref.memberUserId);
    if (!member) continue;
    if (member.userId.toString() === user._id.toString()) continue;
    participantMap.set(ref.key, {
      isSelf: false,
      personId: null,
      memberUserId: member.userId,
      roomId: room._id,
      roomName: room.name,
      personName: member.name,
    });
  }

  return { participantMap, roomById };
}

async function syncSplitExpenses({ user, bill, session, roomById }) {
  // Cleanly re-sync all synced expenses (self share + roommate shares) for this split session
  await Expense.deleteMany({ splitSessionId: session._id });

  const itemsText = session.itemUsages
    .map((u) => `${u.itemName} ₹${(u.amountPaise / 100).toFixed(2)}`)
    .join(', ');
  const baseTitle = session.label ? `${bill.title} — ${session.label}` : bill.title;

  const docs = [];
  for (const alloc of session.allocations) {
    if (alloc.shareAmountPaise <= 0) continue;

    if (alloc.isSelf) {
      docs.push({
        userId: user._id,
        title: session.label ? `${bill.title} — ${session.label}` : `${bill.title} (My split share)`,
        category: bill.category || 'Groceries',
        amountPaise: alloc.shareAmountPaise,
        expenseDate: session.sessionDate,
        sourceType: 'SPLIT_SHARE',
        billId: bill._id,
        splitSessionId: session._id,
        notes: session.notes ? `${itemsText} | ${session.notes}` : itemsText,
      });
    } else if (alloc.roomId && alloc.memberUserId) {
      const room = roomById.get(alloc.roomId.toString());
      const roomName = room?.name || 'Shared Room';
      docs.push({
        userId: alloc.memberUserId,
        title: `${baseTitle} (${roomName})`,
        category: bill.category || 'Groceries',
        amountPaise: alloc.shareAmountPaise,
        expenseDate: session.sessionDate,
        sourceType: 'ROOM_SPLIT_SHARE',
        roomId: alloc.roomId,
        roomName,
        billId: bill._id,
        splitSessionId: session._id,
        notes: `${itemsText} | Paid by ${user.name}`,
      });
    }
  }

  if (docs.length > 0) {
    await Expense.insertMany(docs);
  }

  return docs.find((d) => d.sourceType === 'SPLIT_SHARE') || null;
}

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

  const { participantMap, roomById } = await buildParticipantMap({
    user: req.user,
    participantKeys,
    itemUsages: validatedUsages,
    customAllocations,
  });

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
    paidByUserId: req.user._id,
    paidByName: req.user.name || 'Me',
    createdBy: req.user._id,
    billId: bill._id,
    sessionDate: parsedDate,
    label,
    splitMode,
    itemUsages: normalizedUsages,
    totalAmountPaise,
    allocations,
    notes,
  });

  const syncedExpense = await syncSplitExpenses({
    user: req.user,
    bill,
    session,
    roomById,
  });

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

  const { participantMap, roomById } = await buildParticipantMap({
    user: req.user,
    participantKeys,
    itemUsages: validatedUsages,
    customAllocations,
  });

  const { totalAmountPaise, normalizedUsages, allocations } = computeSplitAllocations({
    splitMode,
    itemUsages: validatedUsages,
    participantKeys,
    customAllocations,
    participantMap,
  });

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

  session.paidByUserId = req.user._id;
  session.paidByName = req.user.name || 'Me';
  session.sessionDate = parsedDate;
  session.label = label;
  session.splitMode = splitMode;
  session.itemUsages = normalizedUsages;
  session.totalAmountPaise = totalAmountPaise;
  session.allocations = allocations;
  session.notes = notes;
  await session.save();

  await syncSplitExpenses({
    user: req.user,
    bill,
    session,
    roomById,
  });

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
    Expense.deleteMany({ splitSessionId: session._id }),
    session.deleteOne(),
  ]);

  res.json({ message: 'Split session undone and bill balances restored', bill });
});
