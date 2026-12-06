import mongoose from 'mongoose';
import Expense from '../models/Expense.js';
import Bill from '../models/Bill.js';
import SplitSession from '../models/SplitSession.js';
import Settlement from '../models/Settlement.js';

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function getPeriodBounds(period = 'monthly', dateStr) {
  const ref = dateStr ? new Date(`${dateStr}T12:00:00`) : new Date();
  const base = Number.isNaN(ref.getTime()) ? new Date() : ref;

  const year = base.getFullYear();
  const month = base.getMonth();
  const day = base.getDate();

  let start;
  let end;
  let prevStart;
  let prevEnd;
  let label;

  if (period === 'daily') {
    start = new Date(year, month, day, 0, 0, 0, 0);
    end = new Date(year, month, day, 23, 59, 59, 999);
    prevStart = new Date(year, month, day - 1, 0, 0, 0, 0);
    prevEnd = new Date(year, month, day - 1, 23, 59, 59, 999);
    label = start.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  } else if (period === 'weekly') {
    const jsDay = base.getDay(); // 0=Sun..6=Sat
    const mondayOffset = jsDay === 0 ? -6 : 1 - jsDay;
    start = new Date(year, month, day + mondayOffset, 0, 0, 0, 0);
    end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6, 23, 59, 59, 999);
    prevStart = new Date(start.getFullYear(), start.getMonth(), start.getDate() - 7, 0, 0, 0, 0);
    prevEnd = new Date(start.getFullYear(), start.getMonth(), start.getDate() - 1, 23, 59, 59, 999);
    const fmt = (d) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    label = `${fmt(start)} – ${fmt(end)}, ${end.getFullYear()}`;
  } else if (period === 'yearly') {
    start = new Date(year, 0, 1, 0, 0, 0, 0);
    end = new Date(year, 11, 31, 23, 59, 59, 999);
    prevStart = new Date(year - 1, 0, 1, 0, 0, 0, 0);
    prevEnd = new Date(year - 1, 11, 31, 23, 59, 59, 999);
    label = `${year}`;
  } else {
    // monthly (default)
    start = new Date(year, month, 1, 0, 0, 0, 0);
    end = new Date(year, month + 1, 0, 23, 59, 59, 999);
    prevStart = new Date(year, month - 1, 1, 0, 0, 0, 0);
    prevEnd = new Date(year, month, 0, 23, 59, 59, 999);
    label = start.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  }

  return { period, start, end, prevStart, prevEnd, label };
}

function buildTimeSeries(period, start, end, expenses) {
  if (period === 'daily') {
    const blocks = [
      { key: 0, label: '12am–4am', personalPaise: 0, splitSharePaise: 0, totalPaise: 0 },
      { key: 1, label: '4am–8am', personalPaise: 0, splitSharePaise: 0, totalPaise: 0 },
      { key: 2, label: '8am–12pm', personalPaise: 0, splitSharePaise: 0, totalPaise: 0 },
      { key: 3, label: '12pm–4pm', personalPaise: 0, splitSharePaise: 0, totalPaise: 0 },
      { key: 4, label: '4pm–8pm', personalPaise: 0, splitSharePaise: 0, totalPaise: 0 },
      { key: 5, label: '8pm–12am', personalPaise: 0, splitSharePaise: 0, totalPaise: 0 },
    ];
    for (const exp of expenses) {
      const hour = new Date(exp.expenseDate).getHours();
      const idx = Math.min(5, Math.floor(hour / 4));
      if (exp.sourceType === 'SPLIT_SHARE' || exp.sourceType === 'ROOM_SPLIT_SHARE') blocks[idx].splitSharePaise += exp.amountPaise;
      else blocks[idx].personalPaise += exp.amountPaise;
      blocks[idx].totalPaise += exp.amountPaise;
    }
    return blocks;
  }

  if (period === 'weekly') {
    const buckets = DAY_LABELS.map((label, idx) => ({
      key: idx,
      label,
      personalPaise: 0,
      splitSharePaise: 0,
      totalPaise: 0,
    }));
    for (const exp of expenses) {
      const d = new Date(exp.expenseDate);
      const jsDay = d.getDay();
      const idx = jsDay === 0 ? 6 : jsDay - 1;
      if (exp.sourceType === 'SPLIT_SHARE' || exp.sourceType === 'ROOM_SPLIT_SHARE') buckets[idx].splitSharePaise += exp.amountPaise;
      else buckets[idx].personalPaise += exp.amountPaise;
      buckets[idx].totalPaise += exp.amountPaise;
    }
    return buckets;
  }

  if (period === 'yearly') {
    const buckets = MONTH_LABELS.map((label, idx) => ({
      key: idx,
      label,
      personalPaise: 0,
      splitSharePaise: 0,
      totalPaise: 0,
    }));
    for (const exp of expenses) {
      const m = new Date(exp.expenseDate).getMonth();
      if (exp.sourceType === 'SPLIT_SHARE' || exp.sourceType === 'ROOM_SPLIT_SHARE') buckets[m].splitSharePaise += exp.amountPaise;
      else buckets[m].personalPaise += exp.amountPaise;
      buckets[m].totalPaise += exp.amountPaise;
    }
    return buckets;
  }

  // monthly
  const daysInMonth = end.getDate();
  const buckets = Array.from({ length: daysInMonth }, (_, i) => ({
    key: i + 1,
    label: `${i + 1}`,
    personalPaise: 0,
    splitSharePaise: 0,
    totalPaise: 0,
  }));
  for (const exp of expenses) {
    const d = new Date(exp.expenseDate).getDate() - 1;
    if (d >= 0 && d < buckets.length) {
      if (exp.sourceType === 'SPLIT_SHARE' || exp.sourceType === 'ROOM_SPLIT_SHARE') buckets[d].splitSharePaise += exp.amountPaise;
      else buckets[d].personalPaise += exp.amountPaise;
      buckets[d].totalPaise += exp.amountPaise;
    }
  }
  return buckets;
}

export async function getReceivablesSummary(userId) {
  const uid = new mongoose.Types.ObjectId(userId);

  const [owedAgg, settledAgg] = await Promise.all([
    SplitSession.aggregate([
      { $match: { userId: uid, roomId: null } },
      { $unwind: '$allocations' },
      { $match: { 'allocations.isSelf': false, 'allocations.personId': { $ne: null } } },
      {
        $group: {
          _id: '$allocations.personId',
          totalOwedPaise: { $sum: '$allocations.shareAmountPaise' },
        },
      },
    ]),
    Settlement.aggregate([
      { $match: { userId: uid } },
      {
        $group: {
          _id: '$personId',
          totalSettledPaise: { $sum: '$amountPaise' },
        },
      },
    ]),
  ]);

  const owedMap = new Map(owedAgg.map((r) => [r._id.toString(), r.totalOwedPaise]));
  const settledMap = new Map(settledAgg.map((r) => [r._id.toString(), r.totalSettledPaise]));
  const allIds = new Set([...owedMap.keys(), ...settledMap.keys()]);

  let totalPendingPaise = 0;
  const byPerson = new Map();
  for (const pid of allIds) {
    const totalOwedPaise = owedMap.get(pid) || 0;
    const totalSettledPaise = settledMap.get(pid) || 0;
    const netPendingPaise = totalOwedPaise - totalSettledPaise;
    byPerson.set(pid, { totalOwedPaise, totalSettledPaise, netPendingPaise });
    if (netPendingPaise > 0) totalPendingPaise += netPendingPaise;
  }

  return { totalPendingPaise, byPerson };
}

export async function getAnalyticsSummary(userId, period = 'monthly', dateStr) {
  const uid = new mongoose.Types.ObjectId(userId);
  const bounds = getPeriodBounds(period, dateStr);

  const [periodExpenses, prevExpensesAgg, openBillsAgg, receivables] = await Promise.all([
    Expense.find({
      userId: uid,
      expenseDate: { $gte: bounds.start, $lte: bounds.end },
    })
      .sort({ expenseDate: -1, createdAt: -1 })
      .lean(),
    Expense.aggregate([
      {
        $match: {
          userId: uid,
          expenseDate: { $gte: bounds.prevStart, $lte: bounds.prevEnd },
        },
      },
      { $group: { _id: null, totalPaise: { $sum: '$amountPaise' } } },
    ]),
    Bill.aggregate([
      { $match: { userId: uid, roomId: null, status: 'OPEN' } },
      {
        $group: {
          _id: null,
          remainingPaise: { $sum: '$remainingAmountPaise' },
          totalPaise: { $sum: '$totalAmountPaise' },
          count: { $sum: 1 },
        },
      },
    ]),
    getReceivablesSummary(userId),
  ]);

  let personalExpensesPaise = 0;
  let splitShareExpensesPaise = 0;
  const catMap = new Map();

  for (const exp of periodExpenses) {
    if (exp.sourceType === 'SPLIT_SHARE' || exp.sourceType === 'ROOM_SPLIT_SHARE') splitShareExpensesPaise += exp.amountPaise;
    else personalExpensesPaise += exp.amountPaise;

    const cat = exp.category || 'Other';
    const existing = catMap.get(cat) || { category: cat, amountPaise: 0, count: 0 };
    existing.amountPaise += exp.amountPaise;
    existing.count += 1;
    catMap.set(cat, existing);
  }

  const myExpensesPaise = personalExpensesPaise + splitShareExpensesPaise;
  const previousPeriodExpensesPaise = prevExpensesAgg[0]?.totalPaise || 0;
  const activeBillsBalancePaise = openBillsAgg[0]?.remainingPaise || 0;
  const activeBillsCount = openBillsAgg[0]?.count || 0;

  const categoryBreakdown = [...catMap.values()].sort((a, b) => b.amountPaise - a.amountPaise);
  const timeSeries = buildTimeSeries(bounds.period, bounds.start, bounds.end, periodExpenses);

  return {
    period: bounds.period,
    label: bounds.label,
    range: {
      start: bounds.start,
      end: bounds.end,
    },
    kpis: {
      myExpensesPaise,
      personalExpensesPaise,
      splitShareExpensesPaise,
      previousPeriodExpensesPaise,
      owedToMePaise: receivables.totalPendingPaise,
      activeBillsBalancePaise,
      activeBillsCount,
      expenseCount: periodExpenses.length,
    },
    timeSeries,
    categoryBreakdown,
    recentExpenses: periodExpenses.slice(0, 8),
  };
}

