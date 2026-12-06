import { useEffect, useMemo, useState } from 'react';
import { Check, Users, SlidersHorizontal, Sparkles } from 'lucide-react';
import Modal from '../common/Modal';
import { roomsApi, getErrorMessage } from '../../api/client';
import { formatMoney, paiseToRupees, rupeesToPaise, toInputDate } from '../../utils/currency';
import { useAuth } from '../../context/AuthContext';

function dividePaisePreview(totalPaise, keys) {
  if (!keys.length || totalPaise <= 0) return {};
  const base = Math.floor(totalPaise / keys.length);
  const rem = totalPaise - base * keys.length;
  const map = {};
  keys.forEach((k, idx) => {
    map[k] = base + (idx < rem ? 1 : 0);
  });
  return map;
}

export default function RoomSplitModal({
  open,
  onClose,
  room,
  bill,
  initialSession = null,
  onSplitSaved,
}) {
  const { user } = useAuth();
  const isEditing = Boolean(initialSession);
  const members = room?.members || [];

  const [label, setLabel] = useState('');
  const [sessionDate, setSessionDate] = useState(toInputDate());
  const [splitMode, setSplitMode] = useState('EQUAL');
  const [usedInputs, setUsedInputs] = useState({});
  const [selectedKeys, setSelectedKeys] = useState([]);
  const [itemParticipants, setItemParticipants] = useState({});
  const [customInputs, setCustomInputs] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const availableItems = useMemo(() => {
    const oldUsageMap = new Map(
      (initialSession?.itemUsages || []).map((u) => [String(u.billItemId), u.amountPaise])
    );
    return (bill?.items || [])
      .map((item) => {
        const oldUsed = oldUsageMap.get(String(item._id)) || 0;
        return {
          ...item,
          effectiveRemainingPaise: item.remainingAmountPaise + oldUsed,
        };
      })
      .filter((item) => item.effectiveRemainingPaise > 0);
  }, [bill, initialSession]);

  useEffect(() => {
    if (!open || !room || !bill) return;
    setError('');
    const allMemberIds = members.map((m) => String(m.userId));

    if (initialSession) {
      setLabel(initialSession.label || '');
      setSessionDate(toInputDate(initialSession.sessionDate));
      setSplitMode(initialSession.splitMode || 'EQUAL');

      const keysFromAlloc = (initialSession.allocations || [])
        .map((a) => (a.memberUserId ? String(a.memberUserId) : null))
        .filter(Boolean);
      const uniqueKeys = keysFromAlloc.length > 0 ? [...new Set(keysFromAlloc)] : allMemberIds;
      setSelectedKeys(uniqueKeys);

      const initUsed = {};
      const initItemParts = {};
      const oldUsageMap = new Map(
        (initialSession.itemUsages || []).map((u) => [String(u.billItemId), u])
      );
      for (const item of bill.items || []) {
        const oldU = oldUsageMap.get(String(item._id));
        if (oldU) {
          initUsed[item._id] = String(paiseToRupees(oldU.amountPaise));
          initItemParts[item._id] =
            oldU.participantKeys?.length > 0 ? oldU.participantKeys : uniqueKeys;
        } else if (item.remainingAmountPaise > 0) {
          initUsed[item._id] = '';
          initItemParts[item._id] = uniqueKeys;
        }
      }
      setUsedInputs(initUsed);
      setItemParticipants(initItemParts);

      const initCustom = {};
      for (const a of initialSession.allocations || []) {
        if (a.memberUserId) {
          initCustom[String(a.memberUserId)] = String(paiseToRupees(a.shareAmountPaise));
        }
      }
      setCustomInputs(initCustom);
    } else {
      setLabel('');
      setSessionDate(toInputDate());
      setSplitMode('EQUAL');
      setSelectedKeys(allMemberIds);
      setCustomInputs({});

      const initUsed = {};
      const initItemParts = {};
      for (const item of bill.items || []) {
        if (item.remainingAmountPaise > 0) {
          initUsed[item._id] = '';
          initItemParts[item._id] = allMemberIds;
        }
      }
      setUsedInputs(initUsed);
      setItemParticipants(initItemParts);
    }
  }, [open, room, bill, initialSession]);

  const toggleMember = (uid) => {
    setSelectedKeys((prev) => {
      const next = prev.includes(uid) ? prev.filter((k) => k !== uid) : [...prev, uid];
      setItemParticipants((prevMap) => {
        const updated = { ...prevMap };
        for (const item of availableItems) {
          const curr = updated[item._id] || [];
          if (next.includes(uid) && !curr.includes(uid)) {
            updated[item._id] = [...curr, uid];
          } else if (!next.includes(uid)) {
            updated[item._id] = curr.filter((k) => k !== uid);
          }
        }
        return updated;
      });
      return next;
    });
  };

  const toggleItemMember = (itemId, uid) => {
    setItemParticipants((prev) => {
      const curr = prev[itemId] || [];
      const next = curr.includes(uid) ? curr.filter((k) => k !== uid) : [...curr, uid];
      return { ...prev, [itemId]: next };
    });
  };

  const setItemFraction = (item, fraction) => {
    const maxPaise = item.effectiveRemainingPaise;
    const targetPaise =
      fraction === 1 ? maxPaise : Math.max(1, Math.round(maxPaise * fraction));
    setUsedInputs((prev) => ({
      ...prev,
      [item._id]: String(paiseToRupees(targetPaise)),
    }));
  };

  const useAllRemaining = () => {
    const next = {};
    for (const item of availableItems) {
      next[item._id] = String(paiseToRupees(item.effectiveRemainingPaise));
    }
    setUsedInputs(next);
  };

  const activeUsages = useMemo(() => {
    return availableItems
      .map((item) => ({
        billItemId: item._id,
        itemName: item.name,
        amountPaise: rupeesToPaise(usedInputs[item._id]),
        effectiveRemainingPaise: item.effectiveRemainingPaise,
        participantKeys: itemParticipants[item._id] || selectedKeys,
      }))
      .filter((u) => u.amountPaise > 0);
  }, [availableItems, usedInputs, itemParticipants, selectedKeys]);

  const sessionTotalPaise = activeUsages.reduce((s, u) => s + u.amountPaise, 0);

  const nameForMember = (uid) => {
    const m = members.find((x) => String(x.userId) === uid);
    if (!m) return 'Member';
    return String(m.userId) === user?.id ? `${m.name} (You)` : m.name;
  };

  const previewShares = useMemo(() => {
    const totals = {};
    if (sessionTotalPaise <= 0) return totals;

    if (splitMode === 'EQUAL') {
      return dividePaisePreview(sessionTotalPaise, selectedKeys);
    }
    if (splitMode === 'PER_ITEM') {
      for (const u of activeUsages) {
        const keys = u.participantKeys.length ? u.participantKeys : selectedKeys;
        const part = dividePaisePreview(u.amountPaise, keys);
        for (const [k, v] of Object.entries(part)) {
          totals[k] = (totals[k] || 0) + v;
        }
      }
      return totals;
    }
    for (const k of selectedKeys) {
      totals[k] = rupeesToPaise(customInputs[k]);
    }
    return totals;
  }, [splitMode, sessionTotalPaise, selectedKeys, activeUsages, customInputs]);

  const customTotalPaise =
    splitMode === 'CUSTOM'
      ? selectedKeys.reduce((sum, k) => sum + rupeesToPaise(customInputs[k]), 0)
      : sessionTotalPaise;
  const customDiffPaise = sessionTotalPaise - customTotalPaise;

  const autoFillCustomEqually = () => {
    const equal = dividePaisePreview(sessionTotalPaise, selectedKeys);
    const next = {};
    for (const k of selectedKeys) {
      next[k] = equal[k] ? String(paiseToRupees(equal[k])) : '';
    }
    setCustomInputs(next);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (activeUsages.length === 0) {
      setError('Enter a used amount for at least one item');
      return;
    }
    for (const u of activeUsages) {
      if (u.amountPaise > u.effectiveRemainingPaise) {
        setError(
          `${u.itemName} exceeds available balance (${formatMoney(u.effectiveRemainingPaise)})`
        );
        return;
      }
    }
    if (selectedKeys.length === 0) {
      setError('Select at least one room member to split with');
      return;
    }
    if (splitMode === 'CUSTOM' && customDiffPaise !== 0) {
      setError(
        `Custom shares must total ${formatMoney(sessionTotalPaise)} (difference: ${formatMoney(customDiffPaise)})`
      );
      return;
    }

    setSaving(true);
    try {
      const payload = {
        label: label.trim(),
        sessionDate: `${sessionDate}T12:00:00`,
        splitMode,
        participantKeys: selectedKeys,
        itemUsages: activeUsages.map((u) => ({
          billItemId: u.billItemId,
          amountPaise: u.amountPaise,
          ...(splitMode === 'PER_ITEM' ? { participantKeys: u.participantKeys } : {}),
        })),
        ...(splitMode === 'CUSTOM'
          ? {
              customAllocations: selectedKeys.map((k) => ({
                participantKey: k,
                shareAmountPaise: rupeesToPaise(customInputs[k]),
              })),
            }
          : {}),
      };

      const data = isEditing
        ? await roomsApi.updateSplit(room._id, bill._id, initialSession._id, payload)
        : await roomsApi.createSplit(room._id, bill._id, payload);
      onSplitSaved?.(data);
      onClose?.();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to save room split'));
    } finally {
      setSaving(false);
    }
  };

  if (!room || !bill) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEditing ? `Edit Room Split — ${bill.title}` : `Split Room Bill — ${bill.title}`}
      subtitle={`Paid by ${bill.paidByName} • Remaining: ${formatMoney(bill.remainingAmountPaise)} of ${formatMoney(bill.totalAmountPaise)}`}
      maxWidth="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Session Label <span className="text-slate-400 font-normal">(optional)</span>
            </label>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g., Day 1 Lunch, Dinner"
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Split Date</label>
            <input
              type="date"
              required
              value={sessionDate}
              onChange={(e) => setSessionDate(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">1. How much was used?</h3>
              <p className="text-xs text-slate-500">
                Unused items stay on the active room bill for later.
              </p>
            </div>
            <button
              type="button"
              onClick={useAllRemaining}
              className="px-2.5 py-1 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-800 text-xs font-semibold cursor-pointer"
            >
              Use all
            </button>
          </div>

          <div className="space-y-2.5">
            {availableItems.map((item) => {
              const enteredPaise = rupeesToPaise(usedInputs[item._id]);
              const overLimit = enteredPaise > item.effectiveRemainingPaise;
              return (
                <div
                  key={item._id}
                  className="bg-white rounded-xl border border-slate-200 p-3 flex flex-col sm:flex-row sm:items-center gap-2.5"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-slate-900 truncate">
                        {item.name}
                      </span>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                        {formatMoney(item.effectiveRemainingPaise)} avail
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between sm:justify-end gap-1.5 w-full sm:w-auto">
                    <div className="flex items-center gap-1.5">
                      {[
                        { lbl: '25%', f: 0.25 },
                        { lbl: '50%', f: 0.5 },
                        { lbl: 'All', f: 1 },
                      ].map((btn) => (
                        <button
                          key={btn.lbl}
                          type="button"
                          onClick={() => setItemFraction(item, btn.f)}
                          className="px-2.5 py-1.5 sm:px-2 sm:py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs sm:text-[11px] font-semibold cursor-pointer"
                        >
                          {btn.lbl}
                        </button>
                      ))}
                    </div>
                    <div className="relative w-28 shrink-0">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                        ₹
                      </span>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        min="0"
                        max={paiseToRupees(item.effectiveRemainingPaise)}
                        value={usedInputs[item._id] ?? ''}
                        onChange={(e) =>
                          setUsedInputs((prev) => ({ ...prev, [item._id]: e.target.value }))
                        }
                        placeholder="0"
                        className={`w-full pl-6 pr-2.5 py-2 sm:py-1.5 rounded-lg border text-sm font-semibold focus:outline-none focus:ring-2 ${
                          overLimit
                            ? 'border-rose-400 text-rose-700 focus:ring-rose-500/30'
                            : 'border-slate-200 focus:ring-emerald-500/30'
                        }`}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-3 pt-3 border-t border-slate-200 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">Total for this split</span>
            <span className="text-lg font-extrabold text-emerald-700">
              {formatMoney(sessionTotalPaise)}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Users className="w-4 h-4 text-emerald-600" />
              2. Roommates sharing this
            </h3>
            <span className="text-xs text-slate-500">{selectedKeys.length} selected</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {members.map((m) => {
              const uid = String(m.userId);
              const active = selectedKeys.includes(uid);
              return (
                <button
                  key={uid}
                  type="button"
                  onClick={() => toggleMember(uid)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-all cursor-pointer ${
                    active
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-300'
                  }`}
                >
                  {active && <Check className="w-3.5 h-3.5" />}
                  {nameForMember(uid)}
                </button>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 p-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <SlidersHorizontal className="w-4 h-4 text-emerald-600" />
              3. Split Method
            </h3>
            <div className="grid grid-cols-3 sm:inline-flex rounded-xl bg-slate-100 p-1 w-full sm:w-auto">
              {[
                { id: 'EQUAL', label: 'Equal' },
                { id: 'PER_ITEM', label: 'Per Item' },
                { id: 'CUSTOM', label: 'Custom ₹' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setSplitMode(m.id);
                    if (m.id === 'CUSTOM' && Object.keys(customInputs).length === 0) {
                      autoFillCustomEqually();
                    }
                  }}
                  className={`px-2.5 sm:px-3 py-2 sm:py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                    splitMode === m.id
                      ? 'bg-white text-emerald-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {splitMode === 'PER_ITEM' && (
            <div className="space-y-2.5 mb-4">
              {activeUsages.map((u) => (
                <div
                  key={u.billItemId}
                  className="p-2.5 rounded-xl bg-slate-50 border border-slate-200"
                >
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-800 mb-2">
                    <span>{u.itemName}</span>
                    <span className="text-emerald-700">{formatMoney(u.amountPaise)}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedKeys.map((k) => {
                      const included = (itemParticipants[u.billItemId] || selectedKeys).includes(k);
                      return (
                        <button
                          key={k}
                          type="button"
                          onClick={() => toggleItemMember(u.billItemId, k)}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer ${
                            included
                              ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                              : 'bg-white text-slate-400 border-slate-200 line-through'
                          }`}
                        >
                          {nameForMember(k)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {splitMode === 'CUSTOM' && (
            <div className="space-y-2 mb-4">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500">Exact share per roommate:</span>
                <button
                  type="button"
                  onClick={autoFillCustomEqually}
                  className="text-xs font-semibold text-emerald-600 cursor-pointer"
                >
                  Auto-fill equally
                </button>
              </div>
              {selectedKeys.map((k) => (
                <div key={k} className="flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-slate-700">{nameForMember(k)}</span>
                  <div className="relative w-32">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400 font-semibold">
                      ₹
                    </span>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min="0"
                      value={customInputs[k] ?? ''}
                      onChange={(e) =>
                        setCustomInputs((prev) => ({ ...prev, [k]: e.target.value }))
                      }
                      className="w-full pl-6 pr-2.5 py-1.5 rounded-lg border border-slate-200 text-sm font-semibold"
                    />
                  </div>
                </div>
              ))}
              <div
                className={`text-xs font-semibold px-3 py-1.5 rounded-lg ${
                  customDiffPaise === 0
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-amber-50 text-amber-800'
                }`}
              >
                {customDiffPaise === 0
                  ? `Exact match: ${formatMoney(sessionTotalPaise)}`
                  : `Remaining to allocate: ${formatMoney(customDiffPaise)}`}
              </div>
            </div>
          )}

          {sessionTotalPaise > 0 && selectedKeys.length > 0 && (
            <div className="rounded-xl bg-emerald-50/70 border border-emerald-100 p-3">
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900 mb-2">
                <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                Live Share Preview (auto-syncs to each roommate&apos;s Expenses)
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {selectedKeys.map((k) => (
                  <div
                    key={k}
                    className="bg-white rounded-lg px-2.5 py-2 border border-emerald-100 flex items-center justify-between"
                  >
                    <span className="text-xs font-medium text-slate-700 truncate pr-2">
                      {nameForMember(k)}
                    </span>
                    <span className="text-xs font-extrabold text-emerald-700 shrink-0">
                      {formatMoney(previewShares[k] || 0)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || sessionTotalPaise <= 0}
            className="w-full sm:w-auto px-5 py-2.5 sm:py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold shadow-sm cursor-pointer"
          >
            {saving
              ? 'Saving...'
              : isEditing
                ? `Save Split (${formatMoney(sessionTotalPaise)})`
                : `Record Room Split (${formatMoney(sessionTotalPaise)})`}
          </button>
        </div>
      </form>
    </Modal>
  );
}

