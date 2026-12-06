import Bill from '../models/Bill.js';
import Person from '../models/Person.js';
import SplitSession from '../models/SplitSession.js';
import RoomSettlement from '../models/RoomSettlement.js';

function formatINR(paise = 0) {
  return `₹${(paise / 100).toFixed(2)}`;
}

/**
 * Computes pairwise balances strictly from the perspective of `currentUserId`:
 *  - Only shows who owes YOU (`owedToMe`) and who YOU need to pay (`iNeedToPay`)
 *  - Aggregates both splits from personal bills linked to room members (`allocations.roomId`)
 *    and any legacy room-level splits (`session.roomId`)
 *  - Only includes settlements involving `currentUserId`
 */
export async function computeMyRoomBalances(room, currentUserId) {
  const meId = currentUserId.toString();

  const [sessions, settlements, linkedPeople] = await Promise.all([
    SplitSession.find({
      $or: [{ roomId: room._id }, { 'allocations.roomId': room._id }],
    })
      .sort({ sessionDate: -1, createdAt: -1 })
      .lean(),
    RoomSettlement.find({
      roomId: room._id,
      $or: [{ fromUserId: currentUserId }, { toUserId: currentUserId }],
    })
      .sort({ settledAt: -1, createdAt: -1 })
      .lean(),
    Person.find({
      userId: currentUserId,
      linkedRoomId: room._id,
      linkedUserId: { $ne: null },
    })
      .select('name linkedUserId')
      .lean(),
  ]);

  // Map of linked roommate userId -> personal nickname (e.g., Sooraj's userId -> "Suru")
  const nicknameMap = new Map(
    linkedPeople.map((p) => [p.linkedUserId.toString(), { personId: p._id.toString(), nickname: p.name }])
  );

  const billIds = [...new Set(sessions.map((s) => s.billId?.toString()).filter(Boolean))];
  const bills =
    billIds.length > 0
      ? await Bill.find({ _id: { $in: billIds } }).select('title category').lean()
      : [];
  const billTitleMap = new Map(bills.map((b) => [b._id.toString(), b.title]));

  // Map of otherUserId -> pairwise ledger with me
  const pairwise = new Map();
  const ensureOther = (uid, fallbackName = 'Roommate') => {
    const key = uid.toString();
    if (!pairwise.has(key)) {
      const m = (room.members || []).find((x) => x.userId.toString() === key);
      const nick = nicknameMap.get(key);
      pairwise.set(key, {
        userId: key,
        name: m?.name || fallbackName,
        nickname: nick?.nickname || '',
        linkedPersonId: nick?.personId || null,
        email: m?.email || '',
        avatarUrl: m?.avatarUrl || '',
        theyOweMePaise: 0,
        iOweThemPaise: 0,
        theyPaidMePaise: 0,
        iPaidThemPaise: 0,
        netPaise: 0, // > 0 => they owe me; < 0 => I need to pay them
        entries: [],
      });
    }
    return pairwise.get(key);
  };

  for (const m of room.members || []) {
    if (m.userId.toString() !== meId) {
      ensureOther(m.userId, m.name);
    }
  }

  for (const s of sessions) {
    const payerId = (s.paidByUserId || s.userId)?.toString();
    if (!payerId) continue;
    const payerName = s.paidByName || 'Member';
    const billTitle = billTitleMap.get(s.billId?.toString()) || 'Bill';
    const itemsSummary = (s.itemUsages || [])
      .map((u) => `${u.itemName} ${formatINR(u.amountPaise)}`)
      .join(', ');

    const isRoomWideSession = s.roomId && s.roomId.toString() === room._id.toString();

    for (const alloc of s.allocations || []) {
      const memberId = alloc.memberUserId?.toString();
      if (!memberId || alloc.shareAmountPaise <= 0) continue;

      const allocBelongsToRoom =
        isRoomWideSession ||
        (alloc.roomId && alloc.roomId.toString() === room._id.toString());
      if (!allocBelongsToRoom) continue;

      // Case 1: I paid, and another roommate consumed -> they owe me
      if (payerId === meId && memberId !== meId) {
        const other = ensureOther(memberId, alloc.personName);
        other.theyOweMePaise += alloc.shareAmountPaise;
        other.entries.push({
          type: 'THEY_OWE_ME',
          sessionId: s._id,
          billId: s.billId,
          billTitle,
          label: s.label || '',
          date: s.sessionDate,
          itemsSummary,
          amountPaise: alloc.shareAmountPaise,
        });
      }

      // Case 2: Another roommate paid, and I consumed -> I owe them
      if (payerId !== meId && memberId === meId) {
        const other = ensureOther(payerId, payerName);
        other.iOweThemPaise += alloc.shareAmountPaise;
        other.entries.push({
          type: 'I_OWE_THEM',
          sessionId: s._id,
          billId: s.billId,
          billTitle,
          label: s.label || '',
          date: s.sessionDate,
          itemsSummary,
          amountPaise: alloc.shareAmountPaise,
        });
      }
    }
  }

  for (const st of settlements) {
    const fromId = st.fromUserId.toString();
    const toId = st.toUserId.toString();
    if (toId === meId && fromId !== meId) {
      const other = ensureOther(fromId, st.fromUserName);
      other.theyPaidMePaise += st.amountPaise;
    } else if (fromId === meId && toId !== meId) {
      const other = ensureOther(toId, st.toUserName);
      other.iPaidThemPaise += st.amountPaise;
    }
  }

  const owedToMe = [];
  const iNeedToPay = [];
  const settledMembers = [];

  let totalOwedToMePaise = 0;
  let totalINeedToPayPaise = 0;

  for (const other of pairwise.values()) {
    other.netPaise =
      other.theyOweMePaise -
      other.theyPaidMePaise -
      (other.iOweThemPaise - other.iPaidThemPaise);

    if (other.netPaise > 0) {
      totalOwedToMePaise += other.netPaise;
      owedToMe.push({ ...other, amountPaise: other.netPaise });
    } else if (other.netPaise < 0) {
      const amt = -other.netPaise;
      totalINeedToPayPaise += amt;
      iNeedToPay.push({ ...other, amountPaise: amt });
    } else {
      settledMembers.push(other);
    }
  }

  owedToMe.sort((a, b) => b.amountPaise - a.amountPaise || a.name.localeCompare(b.name));
  iNeedToPay.sort((a, b) => b.amountPaise - a.amountPaise || a.name.localeCompare(b.name));
  settledMembers.sort((a, b) => a.name.localeCompare(b.name));

  // Build personal WhatsApp summary text
  const meMember = (room.members || []).find((m) => m.userId.toString() === meId);
  const lines = [`Splitwisely — ${room.name} (${meMember?.name || 'My'} Balances)`, ''];

  if (owedToMe.length > 0) {
    lines.push('Owed to Me:');
    for (const p of owedToMe) {
      lines.push(`• ${p.name} owes me ${formatINR(p.amountPaise)}`);
    }
    lines.push('');
  }
  if (iNeedToPay.length > 0) {
    lines.push('I Need to Pay:');
    for (const p of iNeedToPay) {
      lines.push(`• Pay ${p.name}: ${formatINR(p.amountPaise)}`);
    }
    lines.push('');
  }
  if (owedToMe.length === 0 && iNeedToPay.length === 0) {
    lines.push('All settled up!');
  }

  return {
    totals: {
      totalOwedToMePaise,
      totalINeedToPayPaise,
      netBalancePaise: totalOwedToMePaise - totalINeedToPayPaise,
    },
    owedToMe,
    iNeedToPay,
    settledMembers,
    mySettlements: settlements,
    shareSummaryText: lines.join('\n').trim(),
  };
}
