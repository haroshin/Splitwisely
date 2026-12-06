import SplitSession from '../models/SplitSession.js';
import RoomSettlement from '../models/RoomSettlement.js';

function formatINR(paise = 0) {
  return `₹${(paise / 100).toFixed(2)}`;
}

/**
 * Computes exact paise net balances for every member of a room and simplifies
 * debts into the minimum number of "Person A pays Person B ₹X" transfers.
 */
export async function computeRoomBalances(room) {
  const [sessions, settlements] = await Promise.all([
    SplitSession.find({ roomId: room._id }).sort({ sessionDate: -1, createdAt: -1 }).lean(),
    RoomSettlement.find({ roomId: room._id }).sort({ settledAt: -1, createdAt: -1 }).lean(),
  ]);

  const map = new Map();
  const ensureMember = (userId, fallbackName = 'Member') => {
    const key = userId.toString();
    if (!map.has(key)) {
      map.set(key, {
        userId: key,
        name: fallbackName,
        email: '',
        avatarUrl: '',
        role: 'MEMBER',
        isCurrentMember: false,
        totalPaidPaise: 0,
        totalConsumedPaise: 0,
        settlementsPaidPaise: 0,
        settlementsReceivedPaise: 0,
        netBalancePaise: 0,
      });
    }
    return map.get(key);
  };

  for (const m of room.members || []) {
    const entry = ensureMember(m.userId, m.name);
    entry.name = m.name;
    entry.email = m.email || '';
    entry.avatarUrl = m.avatarUrl || '';
    entry.role = m.role || 'MEMBER';
    entry.isCurrentMember = true;
  }

  let totalRoomSpendPaise = 0;

  for (const session of sessions) {
    totalRoomSpendPaise += session.totalAmountPaise || 0;

    if (session.paidByUserId) {
      const payer = ensureMember(session.paidByUserId, session.paidByName || 'Member');
      payer.totalPaidPaise += session.totalAmountPaise || 0;
    }

    for (const alloc of session.allocations || []) {
      if (!alloc.memberUserId) continue;
      const member = ensureMember(alloc.memberUserId, alloc.personName || 'Member');
      member.totalConsumedPaise += alloc.shareAmountPaise || 0;
    }
  }

  for (const st of settlements) {
    const from = ensureMember(st.fromUserId, st.fromUserName || 'Member');
    const to = ensureMember(st.toUserId, st.toUserName || 'Member');
    from.settlementsPaidPaise += st.amountPaise || 0;
    to.settlementsReceivedPaise += st.amountPaise || 0;
  }

  const memberBalances = [];
  for (const entry of map.values()) {
    entry.netBalancePaise =
      entry.totalPaidPaise -
      entry.totalConsumedPaise +
      entry.settlementsPaidPaise -
      entry.settlementsReceivedPaise;
    memberBalances.push(entry);
  }

  memberBalances.sort((a, b) => b.netBalancePaise - a.netBalancePaise || a.name.localeCompare(b.name));

  // Greedy minimum-transfer debt simplifier
  const creditors = memberBalances
    .filter((m) => m.netBalancePaise > 0)
    .map((m) => ({ userId: m.userId, name: m.name, remaining: m.netBalancePaise }))
    .sort((a, b) => b.remaining - a.remaining);

  const debtors = memberBalances
    .filter((m) => m.netBalancePaise < 0)
    .map((m) => ({ userId: m.userId, name: m.name, remaining: -m.netBalancePaise }))
    .sort((a, b) => b.remaining - a.remaining);

  const suggestedTransfers = [];
  let ci = 0;
  let di = 0;

  while (ci < creditors.length && di < debtors.length) {
    const creditor = creditors[ci];
    const debtor = debtors[di];
    const amount = Math.min(creditor.remaining, debtor.remaining);

    if (amount > 0) {
      suggestedTransfers.push({
        fromUserId: debtor.userId,
        fromUserName: debtor.name,
        toUserId: creditor.userId,
        toUserName: creditor.name,
        amountPaise: amount,
      });
    }

    creditor.remaining -= amount;
    debtor.remaining -= amount;

    if (creditor.remaining === 0) ci += 1;
    if (debtor.remaining === 0) di += 1;
  }

  // WhatsApp-friendly summary text for the whole room
  const lines = [
    `Splitwisely Room Summary — ${room.name}`,
    `Total Split Spend: ${formatINR(totalRoomSpendPaise)}`,
    '',
    'Who Needs to Pay Whom:',
  ];

  if (suggestedTransfers.length === 0) {
    lines.push('• All settled up! Nobody owes anything.');
  } else {
    for (const t of suggestedTransfers) {
      lines.push(`• ${t.fromUserName} pays ${t.toUserName}: ${formatINR(t.amountPaise)}`);
    }
  }

  lines.push('');
  lines.push('Member Standings:');
  for (const m of memberBalances) {
    const status =
      m.netBalancePaise > 0
        ? `gets back ${formatINR(m.netBalancePaise)}`
        : m.netBalancePaise < 0
          ? `owes ${formatINR(-m.netBalancePaise)}`
          : 'settled';
    lines.push(
      `• ${m.name}: Paid ${formatINR(m.totalPaidPaise)} | Share ${formatINR(m.totalConsumedPaise)} (${status})`
    );
  }

  return {
    totalRoomSpendPaise,
    memberBalances,
    suggestedTransfers,
    sessions,
    settlements,
    shareSummaryText: lines.join('\n'),
  };
}

