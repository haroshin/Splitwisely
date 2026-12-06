import { z } from 'zod';
import Person from '../models/Person.js';
import SplitSession from '../models/SplitSession.js';
import Settlement from '../models/Settlement.js';
import Bill from '../models/Bill.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { getReceivablesSummary } from '../services/analyticsService.js';

export const createPersonSchema = z.object({
  name: z.string().trim().min(1, 'Person name is required').max(60),
  phone: z.string().trim().max(25).optional().default(''),
  notes: z.string().trim().max(200).optional().default(''),
  color: z.string().trim().max(20).optional(),
});

export const updatePersonSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  phone: z.string().trim().max(25).optional(),
  notes: z.string().trim().max(200).optional(),
  color: z.string().trim().max(20).optional(),
  isArchived: z.boolean().optional(),
});

function formatINR(paise) {
  return `₹${(paise / 100).toFixed(2)}`;
}

export const listPeople = asyncHandler(async (req, res) => {
  const includeArchived = req.query.includeArchived === 'true';
  const filter = { userId: req.user._id };
  if (!includeArchived) filter.isArchived = false;

  const [people, receivables] = await Promise.all([
    Person.find(filter).sort({ name: 1 }).lean(),
    getReceivablesSummary(req.user._id),
  ]);

  const enriched = people.map((p) => {
    const bal = receivables.byPerson.get(p._id.toString()) || {
      totalOwedPaise: 0,
      totalSettledPaise: 0,
      netPendingPaise: 0,
    };
    return { ...p, ...bal };
  });

  // Sort highest pending balance first, then alphabetical
  enriched.sort((a, b) =>
    b.netPendingPaise !== a.netPendingPaise
      ? b.netPendingPaise - a.netPendingPaise
      : a.name.localeCompare(b.name)
  );

  res.json({
    people: enriched,
    totalPendingPaise: receivables.totalPendingPaise,
  });
});

export const createPerson = asyncHandler(async (req, res) => {
  const { name, phone, notes, color } = req.body;

  const person = await Person.create({
    userId: req.user._id,
    name,
    phone,
    notes,
    ...(color ? { color } : {}),
  });

  res.status(201).json({
    person: {
      ...person.toObject(),
      totalOwedPaise: 0,
      totalSettledPaise: 0,
      netPendingPaise: 0,
    },
  });
});

export const updatePerson = asyncHandler(async (req, res) => {
  const person = await Person.findOne({ _id: req.params.id, userId: req.user._id });
  if (!person) throw new AppError('Person not found', 404);

  if (req.body.name !== undefined) person.name = req.body.name;
  if (req.body.phone !== undefined) person.phone = req.body.phone;
  if (req.body.notes !== undefined) person.notes = req.body.notes;
  if (req.body.color !== undefined) person.color = req.body.color;
  if (req.body.isArchived !== undefined) person.isArchived = req.body.isArchived;

  await person.save();
  res.json({ person });
});

export const deletePerson = asyncHandler(async (req, res) => {
  const person = await Person.findOne({ _id: req.params.id, userId: req.user._id });
  if (!person) throw new AppError('Person not found', 404);

  // Detach personId from historical split allocations while keeping personName snapshot intact
  await Promise.all([
    SplitSession.updateMany(
      { userId: req.user._id, 'allocations.personId': person._id },
      { $set: { 'allocations.$[elem].personId': null } },
      { arrayFilters: [{ 'elem.personId': person._id }] }
    ),
    Settlement.deleteMany({ userId: req.user._id, personId: person._id }),
    person.deleteOne(),
  ]);

  res.json({ message: 'Person deleted' });
});

export const getPersonLedger = asyncHandler(async (req, res) => {
  const person = await Person.findOne({ _id: req.params.id, userId: req.user._id }).lean();
  if (!person) throw new AppError('Person not found', 404);

  const [sessions, settlements] = await Promise.all([
    SplitSession.find({
      userId: req.user._id,
      'allocations.personId': person._id,
    })
      .sort({ sessionDate: -1, createdAt: -1 })
      .lean(),
    Settlement.find({
      userId: req.user._id,
      personId: person._id,
    })
      .sort({ settledAt: -1, createdAt: -1 })
      .lean(),
  ]);

  const billIds = [...new Set(sessions.map((s) => s.billId.toString()))];
  const bills = await Bill.find({ _id: { $in: billIds }, userId: req.user._id })
    .select('title category purchaseDate')
    .lean();
  const billMap = new Map(bills.map((b) => [b._id.toString(), b]));

  let totalOwedPaise = 0;
  const splitEntries = sessions.map((s) => {
    const alloc = s.allocations.find(
      (a) => a.personId && a.personId.toString() === person._id.toString()
    );
    const shareAmountPaise = alloc?.shareAmountPaise || 0;
    totalOwedPaise += shareAmountPaise;
    const bill = billMap.get(s.billId.toString());

    return {
      sessionId: s._id,
      billId: s.billId,
      billTitle: bill?.title || 'Deleted Bill',
      billCategory: bill?.category || 'Groceries',
      sessionDate: s.sessionDate,
      label: s.label,
      splitMode: s.splitMode,
      itemUsages: s.itemUsages,
      sessionTotalPaise: s.totalAmountPaise,
      shareAmountPaise,
    };
  });

  const totalSettledPaise = settlements.reduce((sum, st) => sum + st.amountPaise, 0);
  const netPendingPaise = totalOwedPaise - totalSettledPaise;

  // Build WhatsApp/text-friendly shareable summary
  const lines = [
    `Splitwisely Summary for ${person.name}`,
    `Pending Balance: ${formatINR(Math.max(0, netPendingPaise))}`,
    '',
    'Splits:',
  ];

  if (splitEntries.length === 0) {
    lines.push('• No split entries yet.');
  } else {
    for (const entry of splitEntries.slice(0, 20)) {
      const dateTxt = new Date(entry.sessionDate).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
      });
      const itemsTxt = entry.itemUsages
        .map((u) => `${u.itemName} ${formatINR(u.amountPaise)}`)
        .join(', ');
      lines.push(
        `• ${dateTxt} — ${entry.billTitle}${entry.label ? ` (${entry.label})` : ''} [${itemsTxt}]: ${formatINR(entry.shareAmountPaise)}`
      );
    }
  }

  lines.push('');
  lines.push(
    `Total Split: ${formatINR(totalOwedPaise)} | Paid: ${formatINR(totalSettledPaise)} | Pending: ${formatINR(netPendingPaise)}`
  );

  res.json({
    person,
    summary: {
      totalOwedPaise,
      totalSettledPaise,
      netPendingPaise,
    },
    splitEntries,
    settlements,
    shareSummaryText: lines.join('\n'),
  });
});

