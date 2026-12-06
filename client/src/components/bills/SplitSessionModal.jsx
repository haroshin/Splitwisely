import { useEffect, useMemo, useState } from 'react';
import { Check, UserPlus, Users, SlidersHorizontal, Sparkles, Building2 } from 'lucide-react';
import Modal from '../common/Modal';
import { billsApi, peopleApi, roomsApi, getErrorMessage } from '../../api/client';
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

function allocToParticipantKey(a) {
  if (a.isSelf) return 'SELF';
  if (a.roomId && a.memberUserId) return `ROOM:${a.roomId}:${a.memberUserId}`;
  if (a.personId) return String(a.personId);
  return null;
}

export default function SplitSessionModal({
  open,
  onClose,
  bill,
  initialSession = null,
  onSplitCreated,
}) {
  const { user } = useAuth();
  const isEditing = Boolean(initialSession);

  const [people, setPeople] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [newPersonName, setNewPersonName] = useState('');
  const [addingPerson, setAddingPerson] = useState(false);

  const [label, setLabel] = useState('');
  const [sessionDate, setSessionDate] = useState(toInputDate());
  const [splitMode, setSplitMode] = useState('EQUAL');

  const [usedInputs, setUsedInputs] = useState({});
  const [selectedKeys, setSelectedKeys] = useState(['SELF']);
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

  // Track which roommate accounts are already linked to a personal contact (avoid duplicate buttons)
  const linkedRoomMemberKeys = useMemo(() => {
    const set = new Set();
    for (const p of people) {
      if (p.linkedRoomId && p.linkedUserId) {
        set.add(`ROOM:${p.linkedRoomId}:${p.linkedUserId}`);
      }
    }
    return set;
  }, [people]);

  // Flat list of unlinked roommates across user's joined rooms (excluding self & already-linked contacts)
  const roomGroups = useMemo(() => {
    return (rooms || [])
      .map((r) => ({
        roomId: r._id,
        roomName: r.name,
        members: (r.members || [])
          .filter((m) => String(m.userId) !== String(user?.id))
          .map((m) => ({
            key: `ROOM:${r._id}:${m.userId}`,
            name: m.name,
            roomName: r.name,
          }))
          .filter((m) => !linkedRoomMemberKeys.has(m.key)),
      }))
      .filter((g) => g.members.length > 0);
  }, [rooms, user, linkedRoomMemberKeys]);

  useEffect(() => {
    if (!open || !bill) return;
    setError('');

    if (initialSession) {
      setLabel(initialSession.label || '');
      setSessionDate(toInputDate(initialSession.sessionDate));
      setSplitMode(initialSession.splitMode || 'EQUAL');

      const keysFromAlloc = (initialSession.allocations || [])
        .map(allocToParticipantKey)
        .filter(Boolean);
      const uniqueKeys = keysFromAlloc.length > 0 ? [...new Set(keysFromAlloc)] : ['SELF'];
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
        const k = allocToParticipantKey(a);
        if (k) initCustom[k] = String(paiseToRupees(a.shareAmountPaise));
      }
      setCustomInputs(initCustom);
    } else {
      setLabel('');
      setSessionDate(toInputDate());
      setSplitMode('EQUAL');
      setSelectedKeys(['SELF']);
      setCustomInputs({});

      const initialUsed = {};
      const initialItemParts = {};
      for (const item of bill.items || []) {
        if (item.remainingAmountPaise > 0) {
          initialUsed[item._id] = '';
          initialItemParts[item._id] = ['SELF'];
        }
      }
      setUsedInputs(initialUsed);
      setItemParticipants(initialItemParts);
    }

    Promise.all([
      peopleApi.list().catch(() => ({ people: [] })),
      roomsApi.list().catch(() => ({ rooms: [] })),
    ]).then(([pData, rData]) => {
      setPeople(pData.people || []);
      setRooms(rData.rooms || []);
    });
  }, [open, bill, initialSession]);

  const toggleGlobalParticipant = (key) => {
    setSelectedKeys((prev) => {
      const next = prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key];
      setItemParticipants((prevMap) => {
        const updated = { ...prevMap };
        for (const item of availableItems) {
          const curr = updated[item._id] || [];
          if (next.includes(key) && !curr.includes(key)) {
            updated[item._id] = [...curr, key];
          } else if (!next.includes(key)) {
            updated[item._id] = curr.filter((k) => k !== key);
          }
        }
        return updated;
      });
      return next;
    });
  };

  const toggleItemParticipant = (itemId, key) => {
    setItemParticipants((prev) => {
      const curr = prev[itemId] || [];
      const next = curr.includes(key) ? curr.filter((k) => k !== key) : [...curr, key];
      return { ...prev, [itemId]: next };
    });
  };

  const handleQuickAddPerson = async () => {
    const trimmed = newPersonName.trim();
    if (!trimmed) return;
    setAddingPerson(true);
    try {
      const data = await peopleApi.create({ name: trimmed });
      const created = data.person;
      setPeople((prev) => [...prev, created]);
      setNewPersonName('');
      toggleGlobalParticipant(created._id);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not add person'));
    } finally {
      setAddingPerson(false);
    }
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
      .map((item) => {
        const amountPaise = rupeesToPaise(usedInputs[item._id]);
        return {
          billItemId: item._id,
          itemName: item.name,
          amountPaise,
          effectiveRemainingPaise: item.effectiveRemainingPaise,
          participantKeys: itemParticipants[item._id] || selectedKeys,
        };
      })
      .filter((u) => u.amountPaise > 0);
  }, [availableItems, usedInputs, itemParticipants, selectedKeys]);

  const sessionTotalPaise = activeUsages.reduce((s, u) => s + u.amountPaise, 0);

  const nameForKey = (key) => {
    if (key === 'SELF') return `${user?.name || 'Me'} (You)`;
    if (key.startsWith('ROOM:')) {
      for (const g of roomGroups) {
        const found = g.members.find((m) => m.key === key);
        if (found) return `${found.name} (${g.roomName})`;
      }
      const alloc = (initialSession?.allocations || []).find(
        (a) => allocToParticipantKey(a) === key
      );
      return alloc?.personName || 'Roommate';
    }
    return people.find((p) => p._id === key)?.name || 'Person';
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
          `${u.itemName} exceeds available balance (${formatMoney(u.effectiveRemainingPaise)} max)`
        );
        return;
      }
    }

    if (selectedKeys.length === 0) {
      setError('Choose at least one person (or yourself) to split with');
      return;
    }

    if (splitMode === 'CUSTOM' && customDiffPaise !== 0) {
      setError(
        `Custom shares must add up to ${formatMoney(sessionTotalPaise)} (difference: ${formatMoney(customDiffPaise)})`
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
        ? await billsApi.updateSplit(bill._id, initialSession._id, payload)
        : await billsApi.createSplit(bill._id, payload);
      onSplitCreated?.(data);
      onClose?.();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to save split session'));
    } finally {
      setSaving(false);
    }
  };

  if (!bill) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEditing ? `Edit Split — ${bill.title}` : `Split Items — ${bill.title}`}
      subtitle={`Remaining on bill: ${formatMoney(bill.remainingAmountPaise)} of ${formatMoney(bill.totalAmountPaise)}`}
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
              placeholder="e.g., Today's Lunch, Day 1 Cooking"
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Split Date</label>
            <input
              type="date"
              required
              value={sessionDate}
              onChange={(e) => setSessionDate(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
            />
          </div>
        </div>

        {/* Step 1: Pick used portion of each item */}
        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">1. How much was used?</h3>
              <p className="text-xs text-slate-500">
                Leave unused items blank — they stay in Active Bills for later.
              </p>
            </div>
            <button
              type="button"
              onClick={useAllRemaining}
              className="px-2.5 py-1 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-800 text-xs font-semibold transition-colors cursor-pointer"
            >
              Use all available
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
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Total bought: {formatMoney(item.totalAmountPaise)}
                    </p>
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
                          className="px-2.5 py-1.5 sm:px-2 sm:py-1 rounded-lg bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-700 text-xs sm:text-[11px] font-semibold cursor-pointer"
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
                            : 'border-slate-200 focus:ring-emerald-500/30 focus:border-emerald-500'
                        }`}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-3 pt-3 border-t border-slate-200 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">
              Total selected for this split
            </span>
            <span className="text-lg font-extrabold text-emerald-700">
              {formatMoney(sessionTotalPaise)}
            </span>
          </div>
        </div>

        {/* Step 2: Select people (Self + Roommates + Personal Contacts) */}
        <div className="rounded-2xl border border-slate-200 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Users className="w-4 h-4 text-emerald-600" />
              2. Split among whom?
            </h3>
            <span className="text-xs font-medium text-slate-500">
              {selectedKeys.length} selected
            </span>
          </div>

          {/* Roommates grouped by Room */}
          {roomGroups.length > 0 && (
            <div className="space-y-2 rounded-xl bg-indigo-50/70 border border-indigo-100 p-3">
              <p className="text-[11px] font-bold text-indigo-800 flex items-center gap-1">
                <Building2 className="w-3.5 h-3.5" />
                Roommates (auto-syncs to their Room balances & Expenses)
              </p>
              {roomGroups.map((group) => (
                <div key={group.roomId} className="space-y-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-500">
                    {group.roomName}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {group.members.map((m) => {
                      const active = selectedKeys.includes(m.key);
                      return (
                        <button
                          key={m.key}
                          type="button"
                          onClick={() => toggleGlobalParticipant(m.key)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-all cursor-pointer ${
                            active
                              ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                              : 'bg-white text-indigo-900 border-indigo-200 hover:border-indigo-400'
                          }`}
                        >
                          {active && <Check className="w-3.5 h-3.5" />}
                          {m.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Self + Personal contacts (linked contacts show their Room badge) */}
          <div className="flex flex-wrap gap-2">
            {[
              { key: 'SELF', name: `${user?.name || 'Me'} (You)`, linkedRoomName: '' },
              ...people.map((p) => ({
                key: p._id,
                name: p.name,
                linkedRoomName: p.linkedRoomId ? p.linkedRoomName : '',
              })),
            ].map((person) => {
              const active = selectedKeys.includes(person.key);
              return (
                <button
                  key={person.key}
                  type="button"
                  onClick={() => toggleGlobalParticipant(person.key)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-all cursor-pointer ${
                    active
                      ? person.linkedRoomName
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                        : 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-300'
                  }`}
                >
                  {active && <Check className="w-3.5 h-3.5" />}
                  {person.name}
                  {person.linkedRoomName && (
                    <span
                      className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                        active ? 'bg-indigo-500 text-indigo-50' : 'bg-indigo-50 text-indigo-700'
                      }`}
                    >
                      {person.linkedRoomName}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={newPersonName}
              onChange={(e) => setNewPersonName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleQuickAddPerson();
                }
              }}
              placeholder="Quick add a personal contact (e.g. Ravi, Sam)..."
              className="flex-1 px-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
            />
            <button
              type="button"
              onClick={handleQuickAddPerson}
              disabled={addingPerson || !newPersonName.trim()}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-semibold cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" /> Add
            </button>
          </div>
        </div>

        {/* Step 3: Split Mode */}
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
                  className={`px-2.5 sm:px-3 py-2 sm:py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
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
              {activeUsages.length === 0 ? (
                <p className="text-xs text-slate-400">
                  Enter item amounts in Step 1 to assign who shared each item.
                </p>
              ) : (
                activeUsages.map((u) => (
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
                        const included = (itemParticipants[u.billItemId] || selectedKeys).includes(
                          k
                        );
                        return (
                          <button
                            key={k}
                            type="button"
                            onClick={() => toggleItemParticipant(u.billItemId, k)}
                            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer ${
                              included
                                ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                : 'bg-white text-slate-400 border-slate-200 line-through'
                            }`}
                          >
                            {nameForKey(k)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {splitMode === 'CUSTOM' && (
            <div className="space-y-2 mb-4">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500">Enter exact share per person:</span>
                <button
                  type="button"
                  onClick={autoFillCustomEqually}
                  className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 cursor-pointer"
                >
                  Auto-fill equally
                </button>
              </div>
              {selectedKeys.map((k) => (
                <div key={k} className="flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-slate-700">{nameForKey(k)}</span>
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
                      className="w-full pl-6 pr-2.5 py-1.5 rounded-lg border border-slate-200 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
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
                Split Preview
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {selectedKeys.map((k) => (
                  <div
                    key={k}
                    className="bg-white rounded-lg px-2.5 py-2 border border-emerald-100 flex items-center justify-between"
                  >
                    <span className="text-xs font-medium text-slate-700 truncate pr-2">
                      {nameForKey(k)}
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
            className="w-full sm:w-auto px-5 py-2.5 sm:py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 disabled:opacity-50 text-white text-sm font-semibold shadow-sm cursor-pointer"
          >
            {saving
              ? 'Saving...'
              : isEditing
                ? `Save Split (${formatMoney(sessionTotalPaise)})`
                : `Record Split (${formatMoney(sessionTotalPaise)})`}
          </button>
        </div>
      </form>
    </Modal>
  );
}
