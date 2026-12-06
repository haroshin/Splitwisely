import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Split,
  Undo2,
  Trash2,
  CheckCircle2,
  Plus,
  Archive,
  UserCheck,
  Pencil,
  Check,
  X,
} from 'lucide-react';
import { roomsApi, getErrorMessage } from '../api/client';
import {
  formatDateShort,
  formatMoney,
  paiseToRupees,
  rupeesToPaise,
} from '../utils/currency';
import RoomSplitModal from '../components/rooms/RoomSplitModal';
import RoomBillModal from '../components/rooms/RoomBillModal';

export default function RoomBillDetailPage() {
  const { roomId, billId } = useParams();
  const navigate = useNavigate();

  const [room, setRoom] = useState(null);
  const [bill, setBill] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [splitOpen, setSplitOpen] = useState(false);
  const [editingSession, setEditingSession] = useState(null);
  const [editBillOpen, setEditBillOpen] = useState(false);

  const [addingItem, setAddingItem] = useState(false);
  const [extraName, setExtraName] = useState('');
  const [extraAmount, setExtraAmount] = useState('');

  const [editingItemId, setEditingItemId] = useState(null);
  const [editItemName, setEditItemName] = useState('');
  const [editItemAmount, setEditItemAmount] = useState('');

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await roomsApi.billDetail(roomId, billId);
      setRoom(data.room);
      setBill(data.bill);
      setSessions(data.sessions || []);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load room bill'));
    } finally {
      setLoading(false);
    }
  }, [roomId, billId]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const handleUndoSession = async (session) => {
    if (!window.confirm(`Undo this split (${formatMoney(session.totalAmountPaise)})?`)) return;
    try {
      await roomsApi.undoSplit(roomId, bill._id, session._id);
      loadDetail();
    } catch (err) {
      alert(getErrorMessage(err, 'Could not undo split session'));
    }
  };

  const handleCloseBill = async (mode) => {
    const msg =
      mode === 'ASSIGN_PAYER'
        ? `Assign all remaining ${formatMoney(bill.remainingAmountPaise)} to ${bill.paidByName} and complete this bill?`
        : `Close this bill with ${formatMoney(bill.remainingAmountPaise)} unused?`;
    if (!window.confirm(msg)) return;
    try {
      await roomsApi.closeBill(roomId, bill._id, { mode });
      loadDetail();
    } catch (err) {
      alert(getErrorMessage(err, 'Could not close bill'));
    }
  };

  const handleDeleteBill = async () => {
    if (!window.confirm('Delete this room bill and all its split sessions?')) return;
    try {
      await roomsApi.deleteBill(roomId, bill._id);
      navigate(`/rooms/${roomId}`);
    } catch (err) {
      alert(getErrorMessage(err, 'Could not delete bill'));
    }
  };

  const handleAddExtraItem = async (e) => {
    e.preventDefault();
    const paise = rupeesToPaise(extraAmount);
    if (!extraName.trim() || paise <= 0) return;
    try {
      await roomsApi.updateBill(roomId, bill._id, {
        addItems: [{ name: extraName.trim(), totalAmountPaise: paise }],
      });
      setExtraName('');
      setExtraAmount('');
      setAddingItem(false);
      loadDetail();
    } catch (err) {
      alert(getErrorMessage(err, 'Failed to add item'));
    }
  };

  const handleSaveItem = async (itemId) => {
    const paise = rupeesToPaise(editItemAmount);
    if (!editItemName.trim() || paise <= 0) return;
    try {
      await roomsApi.updateBillItem(roomId, bill._id, itemId, {
        name: editItemName.trim(),
        totalAmountPaise: paise,
      });
      setEditingItemId(null);
      loadDetail();
    } catch (err) {
      alert(getErrorMessage(err, 'Failed to update item'));
    }
  };

  const handleDeleteItem = async (item) => {
    if (!window.confirm(`Delete "${item.name}"?`)) return;
    try {
      await roomsApi.deleteBillItem(roomId, bill._id, item._id);
      loadDetail();
    } catch (err) {
      alert(getErrorMessage(err, 'Failed to delete item'));
    }
  };

  if (loading) {
    return <div className="py-16 text-center text-sm text-slate-400">Loading room bill...</div>;
  }

  if (error || !bill || !room) {
    return (
      <div className="bg-white rounded-2xl border border-rose-200 p-6 text-center">
        <p className="text-sm text-rose-700 font-semibold">{error || 'Bill not found'}</p>
        <Link to={`/rooms/${roomId}`} className="inline-block mt-3 text-xs font-bold text-emerald-600">
          ← Back to Room
        </Link>
      </div>
    );
  }

  const pctUsed = bill.totalAmountPaise
    ? Math.round((bill.usedAmountPaise / bill.totalAmountPaise) * 100)
    : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <Link
            to={`/rooms/${roomId}`}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-900 mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to {room.name}
          </Link>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              {bill.title}
            </h1>
            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
              Paid by {bill.paidByName}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {bill.category} • Purchased {formatDateShort(bill.purchaseDate)}
            {bill.notes ? ` • ${bill.notes}` : ''}
          </p>
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto flex-wrap">
          {bill.status === 'OPEN' && (
            <button
              type="button"
              onClick={() => {
                setEditingSession(null);
                setSplitOpen(true);
              }}
              className="flex-1 md:flex-initial inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow-sm cursor-pointer"
            >
              <Split className="w-4 h-4" /> Split / Use Items
            </button>
          )}
          <button
            type="button"
            onClick={() => setEditBillOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5" /> Edit
          </button>
          <button
            type="button"
            onClick={handleDeleteBill}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 hover:border-rose-200 hover:bg-rose-50 text-slate-500 hover:text-rose-600 text-xs font-semibold cursor-pointer"
          >
            <Trash2 className="w-4 h-4" /> Delete
          </button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-3 sm:p-4">
          <span className="text-[11px] sm:text-xs font-semibold text-slate-400">Total</span>
          <p className="text-base sm:text-2xl font-extrabold text-slate-900 mt-1 truncate">
            {formatMoney(bill.totalAmountPaise)}
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-3 sm:p-4">
          <span className="text-[11px] sm:text-xs font-semibold text-slate-400">
            Used ({pctUsed}%)
          </span>
          <p className="text-base sm:text-2xl font-extrabold text-emerald-700 mt-1 truncate">
            {formatMoney(bill.usedAmountPaise)}
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-3 sm:p-4">
          <span className="text-[11px] sm:text-xs font-semibold text-slate-400">Remaining</span>
          <p className="text-base sm:text-2xl font-extrabold text-amber-700 mt-1 truncate">
            {formatMoney(bill.remainingAmountPaise)}
          </p>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="px-4 sm:px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900">Item-by-Item Balance</h2>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setAddingItem((v) => !v)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Item
            </button>
            {bill.status === 'OPEN' && bill.remainingAmountPaise > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => handleCloseBill('ASSIGN_PAYER')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold cursor-pointer"
                >
                  <UserCheck className="w-3.5 h-3.5" /> Assign Left to {bill.paidByName}
                </button>
                <button
                  type="button"
                  onClick={() => handleCloseBill('ARCHIVE')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-semibold cursor-pointer"
                >
                  <Archive className="w-3.5 h-3.5" /> Close Unused
                </button>
              </>
            )}
          </div>
        </div>

        {addingItem && (
          <form
            onSubmit={handleAddExtraItem}
            className="px-4 sm:px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-2"
          >
            <input
              type="text"
              required
              value={extraName}
              onChange={(e) => setExtraName(e.target.value)}
              placeholder="New item name"
              className="flex-1 min-w-40 px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm"
            />
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              required
              value={extraAmount}
              onChange={(e) => setExtraAmount(e.target.value)}
              placeholder="Amount ₹"
              className="w-28 px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm font-semibold"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-bold cursor-pointer"
            >
              Add
            </button>
          </form>
        )}

        <div className="divide-y divide-slate-100">
          {bill.items.map((item) => {
            const pct = item.totalAmountPaise
              ? Math.round((item.usedAmountPaise / item.totalAmountPaise) * 100)
              : 0;
            const isEditingRow = editingItemId === item._id;
            return (
              <div
                key={item._id}
                className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center gap-3"
              >
                {isEditingRow ? (
                  <div className="flex-1 flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={editItemName}
                      onChange={(e) => setEditItemName(e.target.value)}
                      className="flex-1 min-w-36 px-3 py-1.5 rounded-lg border border-emerald-300 text-sm font-semibold"
                    />
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      value={editItemAmount}
                      onChange={(e) => setEditItemAmount(e.target.value)}
                      className="w-28 px-3 py-1.5 rounded-lg border border-emerald-300 text-sm font-semibold"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveItem(item._id)}
                      className="p-2 rounded-lg bg-emerald-600 text-white cursor-pointer"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingItemId(null)}
                      className="p-2 rounded-lg bg-slate-100 text-slate-600 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-slate-900">{item.name}</span>
                        {item.remainingAmountPaise === 0 && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        )}
                      </div>
                      <div className="mt-1.5 h-1.5 w-full max-w-xs rounded-full bg-slate-100 overflow-hidden">
                        <div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <div className="grid grid-cols-3 sm:flex items-center gap-3 sm:gap-5 text-xs flex-1 sm:flex-initial bg-slate-50 sm:bg-transparent rounded-xl p-2 sm:p-0">
                        <div>
                          <span className="text-slate-400 block text-[10px]">Total</span>
                          <span className="font-bold text-slate-800">
                            {formatMoney(item.totalAmountPaise)}
                          </span>
                        </div>
                        <div className="text-center sm:text-left">
                          <span className="text-slate-400 block text-[10px]">Used</span>
                          <span className="font-bold text-emerald-700">
                            {formatMoney(item.usedAmountPaise)}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="text-slate-400 block text-[10px]">Left</span>
                          <span
                            className={`font-extrabold ${
                              item.remainingAmountPaise > 0 ? 'text-amber-700' : 'text-slate-400'
                            }`}
                          >
                            {formatMoney(item.remainingAmountPaise)}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingItemId(item._id);
                            setEditItemName(item.name);
                            setEditItemAmount(String(paiseToRupees(item.totalAmountPaise)));
                          }}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteItem(item)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="px-4 sm:px-5 py-4 border-b border-slate-100">
          <h2 className="text-base font-bold text-slate-900">Split History ({sessions.length})</h2>
        </div>
        {sessions.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-400">No splits recorded yet.</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {sessions.map((s) => (
              <div key={s._id} className="p-4 sm:p-5 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-slate-900">
                        {s.label || 'Split Session'}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 uppercase">
                        {s.splitMode.replace('_', ' ')}
                      </span>
                      <span className="text-xs text-slate-400">
                        {formatDateShort(s.sessionDate)}
                      </span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {s.itemUsages.map((u, idx) => (
                        <span
                          key={idx}
                          className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-100"
                        >
                          {u.itemName}: {formatMoney(u.amountPaise)}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-base font-extrabold text-slate-900 mr-1">
                      {formatMoney(s.totalAmountPaise)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingSession(s);
                        setSplitOpen(true);
                      }}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUndoSession(s)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <Undo2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                  {s.allocations.map((a, idx) => (
                    <div
                      key={idx}
                      className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between text-xs"
                    >
                      <span className="font-semibold text-slate-700 truncate pr-2">
                        {a.personName}
                      </span>
                      <span className="font-extrabold text-slate-900 shrink-0">
                        {formatMoney(a.shareAmountPaise)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <RoomSplitModal
        open={splitOpen}
        onClose={() => {
          setSplitOpen(false);
          setEditingSession(null);
        }}
        room={room}
        bill={bill}
        initialSession={editingSession}
        onSplitSaved={loadDetail}
      />

      <RoomBillModal
        open={editBillOpen}
        onClose={() => setEditBillOpen(false)}
        room={room}
        initialBill={bill}
        onSaved={loadDetail}
      />
    </div>
  );
}

