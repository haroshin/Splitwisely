import { AppError } from '../middleware/errorHandler.js';

/**
 * Splits an integer amount in paise equally across N keys,
 * distributing any remainder paise (1 each) from index 0 so the sum is exact.
 */
export function dividePaiseEqually(totalPaise, keys) {
  if (!Array.isArray(keys) || keys.length === 0) {
    throw new AppError('At least one participant is required to split', 400);
  }
  const uniqueKeys = [...new Set(keys)];
  const count = uniqueKeys.length;
  const base = Math.floor(totalPaise / count);
  const remainder = totalPaise - base * count;

  const shares = new Map();
  uniqueKeys.forEach((key, idx) => {
    shares.set(key, base + (idx < remainder ? 1 : 0));
  });
  return shares;
}

/**
 * Computes exact paise allocations for EQUAL, PER_ITEM, or CUSTOM split modes.
 *
 * @param {object} params
 * @param {'EQUAL'|'PER_ITEM'|'CUSTOM'} params.splitMode
 * @param {Array<{billItemId: string, itemName: string, amountPaise: number, participantKeys?: string[]}>} params.itemUsages
 * @param {string[]} params.participantKeys - Keys ('SELF' or personId strings)
 * @param {Array<{participantKey: string, shareAmountPaise: number}>} [params.customAllocations]
 * @param {Map<string, {isSelf: boolean, personId: any, personName: string}>} params.participantMap
 */
export function computeSplitAllocations({
  splitMode = 'EQUAL',
  itemUsages,
  participantKeys = [],
  customAllocations = [],
  participantMap,
}) {
  if (!Array.isArray(itemUsages) || itemUsages.length === 0) {
    throw new AppError('Select at least one item with a positive amount to split', 400);
  }

  const totalAmountPaise = itemUsages.reduce((sum, u) => sum + u.amountPaise, 0);
  if (totalAmountPaise <= 0) {
    throw new AppError('Total split amount must be greater than zero', 400);
  }

  const assertKnownKey = (key) => {
    if (!participantMap.has(key)) {
      throw new AppError(`Unknown participant "${key}"`, 400);
    }
  };

  const totalsByKey = new Map();
  const normalizedUsages = [];

  if (splitMode === 'EQUAL') {
    const keys = [...new Set(participantKeys)];
    if (keys.length === 0) {
      throw new AppError('Select at least one participant for the split', 400);
    }
    keys.forEach(assertKnownKey);

    const equalShares = dividePaiseEqually(totalAmountPaise, keys);
    for (const [k, v] of equalShares.entries()) {
      totalsByKey.set(k, v);
    }
    for (const usage of itemUsages) {
      normalizedUsages.push({
        ...usage,
        participantKeys: keys,
      });
    }
  } else if (splitMode === 'PER_ITEM') {
    const fallbackKeys = [...new Set(participantKeys)];
    for (const usage of itemUsages) {
      const itemKeys =
        Array.isArray(usage.participantKeys) && usage.participantKeys.length > 0
          ? [...new Set(usage.participantKeys)]
          : fallbackKeys;

      if (itemKeys.length === 0) {
        throw new AppError(`Select at least one participant for "${usage.itemName}"`, 400);
      }
      itemKeys.forEach(assertKnownKey);

      const itemShares = dividePaiseEqually(usage.amountPaise, itemKeys);
      for (const [k, v] of itemShares.entries()) {
        totalsByKey.set(k, (totalsByKey.get(k) || 0) + v);
      }

      normalizedUsages.push({
        ...usage,
        participantKeys: itemKeys,
      });
    }
  } else if (splitMode === 'CUSTOM') {
    if (!Array.isArray(customAllocations) || customAllocations.length === 0) {
      throw new AppError('Provide custom amounts for participants', 400);
    }

    let customSum = 0;
    const keysUsed = [];
    for (const entry of customAllocations) {
      assertKnownKey(entry.participantKey);
      const amount = Math.round(Number(entry.shareAmountPaise));
      if (!Number.isFinite(amount) || amount < 0) {
        throw new AppError('Custom share amounts must be non-negative integers (paise)', 400);
      }
      if (amount > 0) {
        totalsByKey.set(entry.participantKey, (totalsByKey.get(entry.participantKey) || 0) + amount);
        keysUsed.push(entry.participantKey);
        customSum += amount;
      }
    }

    if (customSum !== totalAmountPaise) {
      throw new AppError(
        `Custom shares total (${(customSum / 100).toFixed(2)}) must equal the used items total (${(totalAmountPaise / 100).toFixed(2)})`,
        400
      );
    }

    const uniqueUsedKeys = [...new Set(keysUsed)];
    for (const usage of itemUsages) {
      normalizedUsages.push({
        ...usage,
        participantKeys: uniqueUsedKeys,
      });
    }
  } else {
    throw new AppError(`Unsupported splitMode "${splitMode}"`, 400);
  }

  const allocations = [];
  for (const [key, shareAmountPaise] of totalsByKey.entries()) {
    if (shareAmountPaise <= 0) continue;
    const meta = participantMap.get(key);
    allocations.push({
      isSelf: Boolean(meta.isSelf),
      personId: meta.personId || null,
      ...(meta.memberUserId ? { memberUserId: meta.memberUserId } : {}),
      ...(meta.roomId ? { roomId: meta.roomId } : {}),
      personName: meta.personName,
      shareAmountPaise,
    });
  }

  // Put SELF first for consistent display ordering
  allocations.sort((a, b) => (a.isSelf === b.isSelf ? a.personName.localeCompare(b.personName) : a.isSelf ? -1 : 1));

  return {
    totalAmountPaise,
    normalizedUsages,
    allocations,
  };
}

