import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Plus,
  Split,
  Settings,
  LogOut,
  Copy,
  Check,
  HandCoins,
  Pencil,
  Trash2,
  Undo2,
  Users,
  Clock,
  CheckCircle2,
  UserMinus,
} from 'lucide-react';
import { roomsApi, getErrorMessage } from '../api/client';
import { formatDateShort, formatMoney, getInitials } from '../utils/currency';
import { useAuth } from '../context/AuthContext';
import RoomSettingsModal from '../components/rooms/RoomSettingsModal';
import RoomBillModal from '../components/rooms/RoomBillModal';
import RoomSplitModal from '../components/rooms/RoomSplitModal';
import RoomSettleModal from '../components/rooms/RoomSettleModal';

export default function RoomDetailPage() {
  const { roomId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('BALANCES'); // BALANCES | BILLS | ACTIVITY | MEMBERS
  const [billFilter, setBillFilter] = useState('OPEN'); // OPEN | COMPLETED

  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [billModalOpen, setBillModalOpen] = useState(false);
  const [editingBill, setEditingBill] = useState(null);
  const [splitTargetBill, setSplitTargetBill] = useState(null);
  const [editingSession, setEditingSession] = useState(null);
  const [settleOpen, setSettleOpen] = useState(false);
  const [settlePreset, setSettlePreset] = useState(null);
  const [editingSettlement, setEditingSettlement] = useState(null);

  const loadRoom = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await roomsApi.detail(roomId);
      setData(res);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load room'));
    } finally {
      setLoading(false);
    }
  }, [roomId]);

  useEffect(() => {
    loadRoom();
  }, [loadRoom]);

  const handleCopyCode = async () => {
    if (!data?.room) return;
    const text = `Join "${data.room.name}" on Splitwisely!\nApp: ${window.location.origin}/rooms\nRoom Code: ${data.room.inviteCode}\n(Ask ${data.room.members.find((m) => m.role === 'ADMIN')?.name || 'admin'} for the Passcode)`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {}
  };

  const handleCopySummary = async () => {
    if (!data?.shareSummaryText) return;
    try {
      await navigator.clipboard.writeText(data.shareSummaryText);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2200);
    } catch {}
  };

  const handleLeave = async () => {
    if (!window.confirm(`Leave "${data?.room?.name}"?`)) return;
    try {
      await roomsApi.leave(roomId);
      navigate('/rooms');
    } catch (err) {
      alert(getErrorMessage(err, 'Could not leave room'));
    }
  };

  const handleRemoveMember = async (member) => {
    if (!window.confirm(`Remove ${member.name} from this room?`)) return;
    try {
      await roomsApi.removeMember(roomId, member.userId);
      loadRoom();
    } catch (err) {
      alert(getErrorMessage(err, 'Could not remove member'));
    }
  };

  const handleDeleteBill = async (bill) => {
    if (
      !window.confirm(
        `Delete room bill "${bill.title}" and all its splits? Room balances and synced member expenses will recalculate.`
      )
    ) {
      return;
    }
    try {
      await roomsApi.deleteBill(roomId, bill._id);
      loadRoom();
    } catch (err) {
      alert(getErrorMessage(err, 'Could not delete bill'));
    }
  };

  const handleUndoSession = async (s) => {
    if (!window.confirm(`Undo this split (${formatMoney(s.totalAmountPaise)})?`)) return;
    try {
      await roomsApi.undoSplit(roomId, s.billId, s._id);
      loadRoom();
    } catch (err) {
      alert(getErrorMessage(err, 'Could not undo split'));
    }
  };

  const handleDeleteSettlement = async (st) => {
    if (!window.confirm(`Delete settlement of ${formatMoney(st.amountPaise)}?`)) return;
    try {
      await roomsApi.deleteSettlement(roomId, st._id);
      loadRoom();
    } catch (err) {
      alert(getErrorMessage(err, 'Could not delete settlement'));
    }
  };

  if (loading) {
    return <div className="py-16 text-center text-sm text-slate-400">Loading room...</div>;
  }

  if (error || !data) {
    return (
      <div className="bg-white rounded-2xl border border-rose-200 p-6 text-center">
        <p className="text-sm text-rose-700 font-semibold">{error || 'Room not found'}</p>
        <Link to="/rooms" className="inline-block mt-3 text-xs font-bold text-emerald-600">
          ← Back to Rooms
        </Link>
      </div>
    );
  }

  const {
    room,
    myRole,
    totalRoomSpendPaise,
    memberBalances,
    suggestedTransfers,
    bills,
    sessions,
    settlements,
    shareSummaryText,
  } = data;

  const openBills = bills.filter((b) => b.status === 'OPEN');
  const completedBills = bills.filter((b) => b.status !== 'OPEN');
  const shownBills = billFilter === 'OPEN' ? openBills : completedBills;

  const myBal = memberBalances.find((m) => m.userId === user?.id)?.netBalancePaise || 0;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <Link
            to="/rooms"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-900 mb-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Rooms
          </Link>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              {room.name}
            </h1>
            <button
              type="button"
              onClick={handleCopyCode}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 font-mono text-xs font-bold cursor-pointer"
              title="Copy Room Invite"
            >
              {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {room.inviteCode}
            </button>
          </div>
          {room.description && <p className="text-xs text-slate-500 mt-1">{room.description}</p>}
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setEditingBill(null);
              setBillModalOpen(true);
            }}
            className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" /> New Room Bill
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingSettlement(null);
              setSettlePreset(null);
              setSettleOpen(true);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
          >
            <HandCoins className="w-4 h-4 text-emerald-600" /> Record Received
          </button>
          {myRole === 'ADMIN' ? (
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs font-semibold cursor-pointer"
            >
              <Settings className="w-4 h-4" /> Settings
            </button>
          ) : (
            <button
              type="button"
              onClick={handleLeave}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-200 hover:bg-rose-50 hover:text-rose-600 text-slate-600 text-xs font-semibold cursor-pointer"
            >
              <LogOut className="w-4 h-4" /> Leave
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-3 sm:p-4">
          <span className="text-[11px] sm:text-xs font-semibold text-slate-400">Your Net</span>
          <p
            className={`text-base sm:text-2xl font-extrabold mt-1 truncate ${
              myBal > 0 ? 'text-emerald-700' : myBal < 0 ? 'text-rose-600' : 'text-slate-700'
            }`}
          >
            {myBal > 0 ? `+${formatMoney(myBal)}` : myBal < 0 ? `-${formatMoney(-myBal)}` : 'Settled'}
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-3 sm:p-4">
          <span className="text-[11px] sm:text-xs font-semibold text-slate-400">Room Spend</span>
          <p className="text-base sm:text-2xl font-extrabold text-slate-900 mt-1 truncate">
            {formatMoney(totalRoomSpendPaise)}
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-3 sm:p-4">
          <span className="text-[11px] sm:text-xs font-semibold text-slate-400">Active Bills</span>
          <p className="text-base sm:text-2xl font-extrabold text-amber-700 mt-1 truncate">
            {openBills.length}
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="bg-white rounded-2xl border border-slate-200 p-1.5 grid grid-cols-4 gap-1">
        {[
          { id: 'BALANCES', label: 'Balances' },
          { id: 'BILLS', label: `Bills (${openBills.length})` },
          { id: 'ACTIVITY', label: 'Splits' },
          { id: 'MEMBERS', label: `Members (${room.members.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`py-2 px-1 sm:px-3 rounded-xl text-[11px] sm:text-xs font-bold transition-all cursor-pointer truncate ${
              tab === t.id
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: BALANCES ("WHO PAYS WHOM") */}
      {tab === 'BALANCES' && (
        <div className="space-y-5">
          {/* Simplified Transfers */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="px-4 sm:px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900">Who Needs to Pay Whom</h2>
                <p className="text-xs text-slate-500">
                  Automatically simplified to the fewest payments across all roommates
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopySummary}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
              >
                {copiedSummary ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" /> Copied!
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" /> Copy WhatsApp Summary
                  </>
                )}
              </button>
            </div>

            {suggestedTransfers.length === 0 ? (
              <div className="py-10 text-center text-sm text-emerald-700 font-semibold">
                All settled up! Nobody owes anything right now.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {suggestedTransfers.map((tr, idx) => (
                  <div
                    key={idx}
                    className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 flex-wrap text-sm">
                      <span className="font-extrabold text-rose-700">{tr.fromUserName}</span>
                      <span className="text-xs text-slate-400 font-semibold">pays</span>
                      <span className="font-extrabold text-emerald-700">{tr.toUserName}</span>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-3">
                      <span className="text-base font-extrabold text-slate-900">
                        {formatMoney(tr.amountPaise)}
                      </span>
                      {String(tr.toUserId) === String(user?.id) ? (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSettlement(null);
                            setSettlePreset(tr);
                            setSettleOpen(true);
                          }}
                          className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                        >
                          Mark Received
                        </button>
                      ) : (
                        <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-500 text-[11px] font-semibold">
                          Only {tr.toUserName} can confirm
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Member Standings */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="px-4 sm:px-5 py-4 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900">Member Standings</h2>
            </div>
            <div className="divide-y divide-slate-100">
              {memberBalances.map((m) => (
                <div
                  key={m.userId}
                  className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-indigo-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                      {getInitials(m.name)}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">
                        {m.name} {m.userId === user?.id && <span className="text-emerald-600">(You)</span>}
                      </p>
                      <p className="text-xs text-slate-500">
                        Paid: {formatMoney(m.totalPaidPaise)} • Share: {formatMoney(m.totalConsumedPaise)}
                      </p>
                    </div>
                  </div>

                  <span
                    className={`text-sm font-extrabold self-end sm:self-center ${
                      m.netBalancePaise > 0
                        ? 'text-emerald-700'
                        : m.netBalancePaise < 0
                          ? 'text-rose-600'
                          : 'text-slate-400'
                    }`}
                  >
                    {m.netBalancePaise > 0
                      ? `Gets back ${formatMoney(m.netBalancePaise)}`
                      : m.netBalancePaise < 0
                        ? `Owes ${formatMoney(-m.netBalancePaise)}`
                        : 'Settled'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Settlements History */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="px-4 sm:px-5 py-4 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900">
                Recorded Room Payments ({settlements.length})
              </h2>
            </div>
            {settlements.length === 0 ? (
              <div className="py-8 text-center text-sm text-slate-400">
                No settlements recorded in this room yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {settlements.map((st) => (
                  <div
                    key={st._id}
                    className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900">
                        {st.fromUserName} → {st.toUserName}{' '}
                        <span className="text-emerald-700">{formatMoney(st.amountPaise)}</span>
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {st.paymentMethod} • {formatDateShort(st.settledAt)}
                        {st.notes ? ` • ${st.notes}` : ''}
                      </p>
                    </div>
                    {String(st.toUserId) === String(user?.id) ? (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSettlement(st);
                            setSettlePreset(null);
                            setSettleOpen(true);
                          }}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                          title="Edit payment"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSettlement(st)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                          title="Delete payment"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <span className="text-[11px] font-semibold text-slate-400 shrink-0">
                        Confirmed by {st.toUserName}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Shareable Text Preview */}
          <div className="bg-slate-900 text-slate-100 rounded-2xl p-4 sm:p-5">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                WhatsApp Group Summary
              </span>
              <button
                type="button"
                onClick={handleCopySummary}
                className="text-xs font-bold text-emerald-300 hover:text-emerald-200 cursor-pointer"
              >
                {copiedSummary ? 'Copied!' : 'Copy text'}
              </button>
            </div>
            <pre className="text-xs font-mono whitespace-pre-wrap break-words text-slate-300 leading-relaxed">
              {shareSummaryText}
            </pre>
          </div>
        </div>
      )}

      {/* TAB 2: BILLS & SPLITTER */}
      {tab === 'BILLS' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:inline-flex rounded-xl bg-white border border-slate-200 p-1">
            <button
              type="button"
              onClick={() => setBillFilter('OPEN')}
              className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold cursor-pointer ${
                billFilter === 'OPEN' ? 'bg-emerald-50 text-emerald-700' : 'text-slate-600'
              }`}
            >
              <Clock className="w-3.5 h-3.5" /> Active ({openBills.length})
            </button>
            <button
              type="button"
              onClick={() => setBillFilter('COMPLETED')}
              className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold cursor-pointer ${
                billFilter === 'COMPLETED' ? 'bg-emerald-50 text-emerald-700' : 'text-slate-600'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" /> Completed ({completedBills.length})
            </button>
          </div>

          {shownBills.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-slate-300 py-12 text-center text-sm text-slate-400">
              {billFilter === 'OPEN'
                ? 'No active room bills yet. Click "+ New Room Bill" to add shared groceries or supplies.'
                : 'No completed room bills yet.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {shownBills.map((bill) => {
                const pct = bill.totalAmountPaise
                  ? Math.round((bill.usedAmountPaise / bill.totalAmountPaise) * 100)
                  : 0;
                const remItems = (bill.items || []).filter((i) => i.remainingAmountPaise > 0);
                return (
                  <div
                    key={bill._id}
                    className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <Link
                            to={`/rooms/${room._id}/bills/${bill._id}`}
                            className="text-base font-extrabold text-slate-900 hover:text-emerald-700 block truncate"
                          >
                            {bill.title}
                          </Link>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Paid by <strong className="text-slate-700">{bill.paidByName}</strong> •{' '}
                            {formatDateShort(bill.purchaseDate)}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-base font-extrabold text-slate-900 block">
                            {formatMoney(bill.totalAmountPaise)}
                          </span>
                          <span
                            className={`text-[11px] font-bold ${
                              bill.status === 'OPEN' ? 'text-amber-700' : 'text-emerald-700'
                            }`}
                          >
                            {bill.status === 'OPEN'
                              ? `${formatMoney(bill.remainingAmountPaise)} left`
                              : 'Completed'}
                          </span>
                        </div>
                      </div>

                      <div className="mt-3">
                        <div className="flex justify-between text-[11px] font-semibold text-slate-500 mb-1">
                          <span>Used: {formatMoney(bill.usedAmountPaise)}</span>
                          <span>{pct}%</span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-emerald-500"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {(bill.status === 'OPEN' ? remItems : bill.items)
                          .slice(0, 6)
                          .map((item) => (
                            <span
                              key={item._id}
                              className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                                item.remainingAmountPaise > 0
                                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                                  : 'bg-slate-50 text-slate-500 border-slate-200'
                              }`}
                            >
                              {item.name}:{' '}
                              {item.remainingAmountPaise > 0
                                ? `${formatMoney(item.remainingAmountPaise)} left`
                                : formatMoney(item.totalAmountPaise)}
                            </span>
                          ))}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                      <Link
                        to={`/rooms/${room._id}/bills/${bill._id}`}
                        className="inline-flex items-center gap-1 text-xs font-bold text-slate-600 hover:text-slate-900"
                      >
                        Details <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingBill(bill);
                            setBillModalOpen(true);
                          }}
                          className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                          title="Edit bill"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteBill(bill)}
                          className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                          title="Delete bill"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                        {bill.status === 'OPEN' && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingSession(null);
                              setSplitTargetBill(bill);
                            }}
                            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                          >
                            <Split className="w-3.5 h-3.5" /> Split
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: SPLIT ACTIVITY */}
      {tab === 'ACTIVITY' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
          <div className="px-4 sm:px-5 py-4 border-b border-slate-100">
            <h2 className="text-base font-bold text-slate-900">
              Room Split History ({sessions.length})
            </h2>
          </div>
          {sessions.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-400">
              No splits recorded in this room yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {sessions.map((s) => {
                const parentBill = bills.find((b) => String(b._id) === String(s.billId));
                return (
                  <div key={s._id} className="p-4 sm:p-5 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Link
                            to={`/rooms/${room._id}/bills/${s.billId}`}
                            className="text-sm font-bold text-slate-900 hover:text-emerald-700"
                          >
                            {s.billTitle}
                            {s.label ? ` — ${s.label}` : ''}
                          </Link>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                            Paid by {s.paidByName}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 mt-0.5">
                          {formatDateShort(s.sessionDate)} • {s.splitMode.replace('_', ' ')}
                        </p>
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

                      <div className="flex items-center gap-1 shrink-0">
                        <span className="text-base font-extrabold text-slate-900 mr-1">
                          {formatMoney(s.totalAmountPaise)}
                        </span>
                        {parentBill && (
                          <button
                            type="button"
                            onClick={() => {
                              setSplitTargetBill(parentBill);
                              setEditingSession(s);
                            }}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                            title="Edit split"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleUndoSession(s)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                          title="Undo split"
                        >
                          <Undo2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                      {s.allocations.map((a, idx) => (
                        <div
                          key={idx}
                          className="px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between text-xs"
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
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: MEMBERS & INVITE */}
      {tab === 'MEMBERS' && (
        <div className="space-y-4">
          <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold text-indigo-950">Invite Roommates</h3>
              <p className="text-xs text-indigo-700 mt-0.5">
                Share Room Code <strong className="font-mono">{room.inviteCode}</strong> + your room
                passcode so others can join from the <strong>Rooms → Join Room</strong> screen.
              </p>
            </div>
            <button
              type="button"
              onClick={handleCopyCode}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shrink-0 cursor-pointer"
            >
              {copiedCode ? 'Copied Invite!' : 'Copy Invite Info'}
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="px-4 sm:px-5 py-4 border-b border-slate-100 flex items-center gap-2">
              <Users className="w-4 h-4 text-emerald-600" />
              <h2 className="text-base font-bold text-slate-900">
                Room Members ({room.members.length})
              </h2>
            </div>
            <div className="divide-y divide-slate-100">
              {room.members.map((m) => (
                <div
                  key={m.userId}
                  className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {m.avatarUrl ? (
                      <img
                        src={m.avatarUrl}
                        alt={m.name}
                        className="w-9 h-9 rounded-full object-cover border border-slate-200"
                      />
                    ) : (
                      <div className="w-9 h-9 rounded-full bg-emerald-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                        {getInitials(m.name)}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-slate-900 truncate">{m.name}</span>
                        {m.role === 'ADMIN' && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                            Admin
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 truncate">{m.email}</p>
                    </div>
                  </div>

                  {myRole === 'ADMIN' && m.userId !== user?.id && (
                    <button
                      type="button"
                      onClick={() => handleRemoveMember(m)}
                      className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                      title="Remove member"
                    >
                      <UserMinus className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      <RoomSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        room={room}
        onSaved={loadRoom}
        onDeleted={() => navigate('/rooms')}
      />

      <RoomBillModal
        open={billModalOpen}
        onClose={() => {
          setBillModalOpen(false);
          setEditingBill(null);
        }}
        room={room}
        initialBill={editingBill}
        onSaved={loadRoom}
      />

      <RoomSplitModal
        open={Boolean(splitTargetBill)}
        onClose={() => {
          setSplitTargetBill(null);
          setEditingSession(null);
        }}
        room={room}
        bill={splitTargetBill}
        initialSession={editingSession}
        onSplitSaved={loadRoom}
      />

      <RoomSettleModal
        open={settleOpen}
        onClose={() => {
          setSettleOpen(false);
          setSettlePreset(null);
          setEditingSettlement(null);
        }}
        room={room}
        preset={settlePreset}
        initialSettlement={editingSettlement}
        onSettled={loadRoom}
      />
    </div>
  );
}

