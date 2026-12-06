import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Settings,
  LogOut,
  Copy,
  Check,
  HandCoins,
  Pencil,
  Trash2,
  Users,
  UserMinus,
  ChevronDown,
  ChevronUp,
  Split,
  ArrowDownLeft,
  ArrowUpRight,
  Link2,
} from 'lucide-react';
import { roomsApi, peopleApi, getErrorMessage } from '../api/client';
import { formatDateShort, formatMoney, getInitials } from '../utils/currency';
import { useAuth } from '../context/AuthContext';
import RoomSettingsModal from '../components/rooms/RoomSettingsModal';
import RoomSettleModal from '../components/rooms/RoomSettleModal';

export default function RoomDetailPage() {
  const { roomId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [data, setData] = useState(null);
  const [myContacts, setMyContacts] = useState([]);
  const [linkingMemberId, setLinkingMemberId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('BALANCES'); // BALANCES | MEMBERS
  const [expandedUserId, setExpandedUserId] = useState(null);

  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settleOpen, setSettleOpen] = useState(false);
  const [settlePreset, setSettlePreset] = useState(null);
  const [editingSettlement, setEditingSettlement] = useState(null);

  const loadRoom = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [res, peopleRes] = await Promise.all([
        roomsApi.detail(roomId),
        peopleApi.list().catch(() => ({ people: [] })),
      ]);
      setData(res);
      setMyContacts(peopleRes.people || []);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load room'));
    } finally {
      setLoading(false);
    }
  }, [roomId]);

  const handleLinkMemberToContact = async (memberUserId, personId) => {
    if (!personId) return;
    setLinkingMemberId(memberUserId);
    try {
      await peopleApi.update(personId, {
        linkedRoomId: roomId,
        linkedUserId: memberUserId,
      });
      await loadRoom();
    } catch (err) {
      alert(getErrorMessage(err, 'Could not link contact'));
    } finally {
      setLinkingMemberId(null);
    }
  };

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
    totals,
    owedToMe,
    iNeedToPay,
    settledMembers,
    mySettlements,
    shareSummaryText,
  } = data;

  const toggleExpand = (uid) => {
    setExpandedUserId((prev) => (prev === uid ? null : uid));
  };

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
              {copiedCode ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {room.inviteCode}
            </button>
          </div>
          {room.description && <p className="text-xs text-slate-500 mt-1">{room.description}</p>}
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setEditingSettlement(null);
              setSettlePreset(null);
              setSettleOpen(true);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm cursor-pointer"
          >
            <HandCoins className="w-4 h-4" /> Record Received
          </button>
          {myRole === 'ADMIN' ? (
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              <Settings className="w-4 h-4" /> Settings
            </button>
          ) : (
            <button
              type="button"
              onClick={handleLeave}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 hover:text-rose-600 text-slate-600 text-xs font-semibold cursor-pointer"
            >
              <LogOut className="w-4 h-4" /> Leave
            </button>
          )}
        </div>
      </div>

      {/* Personal KPI Strip */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-3 sm:p-4">
          <span className="text-[11px] sm:text-xs font-semibold text-slate-400">Owed to You</span>
          <p className="text-base sm:text-2xl font-extrabold text-emerald-700 mt-1 truncate">
            {formatMoney(totals.totalOwedToMePaise)}
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-3 sm:p-4">
          <span className="text-[11px] sm:text-xs font-semibold text-slate-400">Need to Pay</span>
          <p className="text-base sm:text-2xl font-extrabold text-rose-600 mt-1 truncate">
            {formatMoney(totals.totalINeedToPayPaise)}
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-3 sm:p-4">
          <span className="text-[11px] sm:text-xs font-semibold text-slate-400">Net Balance</span>
          <p
            className={`text-base sm:text-2xl font-extrabold mt-1 truncate ${
              totals.netBalancePaise > 0
                ? 'text-emerald-700'
                : totals.netBalancePaise < 0
                  ? 'text-rose-600'
                  : 'text-slate-700'
            }`}
          >
            {totals.netBalancePaise > 0
              ? `+${formatMoney(totals.netBalancePaise)}`
              : totals.netBalancePaise < 0
                ? `-${formatMoney(-totals.netBalancePaise)}`
                : 'Settled'}
          </p>
        </div>
      </div>

      {/* Simple 2-Tab Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-1.5 grid grid-cols-2 gap-1">
        <button
          type="button"
          onClick={() => setTab('BALANCES')}
          className={`py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            tab === 'BALANCES'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          My Balances ({owedToMe.length + iNeedToPay.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('MEMBERS')}
          className={`py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            tab === 'MEMBERS'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          Members &amp; Invite ({room.members.length})
        </button>
      </div>

      {tab === 'BALANCES' && (
        <div className="space-y-5">
          {/* Quick Tip linking back to Bills & Splitter */}
          <div className="rounded-2xl bg-indigo-50/70 border border-indigo-100 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <p className="text-xs text-indigo-900">
              Split your bills as usual in <strong>Bills &amp; Splitter</strong> and tap your{' '}
              <strong>{room.name}</strong> roommates — balances update here automatically!
            </p>
            <Link
              to="/bills"
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shrink-0"
            >
              <Split className="w-3.5 h-3.5" /> Go to Bills &amp; Splitter
            </Link>
          </div>

          {/* SECTION 1: PEOPLE WHO OWE YOU */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="px-4 sm:px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <ArrowDownLeft className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    People Who Owe You ({owedToMe.length})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Tap &ldquo;Mark Received&rdquo; once they pay you back
                  </p>
                </div>
              </div>
              <span className="text-sm font-extrabold text-emerald-700">
                {formatMoney(totals.totalOwedToMePaise)}
              </span>
            </div>

            {owedToMe.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Nobody owes you money in this room right now.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {owedToMe.map((person) => {
                  const isOpen = expandedUserId === person.userId;
                  return (
                    <div key={person.userId} className="px-4 sm:px-5 py-3.5">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => toggleExpand(person.userId)}
                          className="flex items-center gap-3 text-left min-w-0 cursor-pointer"
                        >
                          <div className="w-10 h-10 rounded-full bg-emerald-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                            {getInitials(person.name)}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-sm font-extrabold text-slate-900 truncate">
                                {person.name}
                                {person.nickname && person.nickname !== person.name && (
                                  <span className="text-xs font-semibold text-indigo-600 ml-1">
                                    ({person.nickname})
                                  </span>
                                )}
                              </span>
                              {isOpen ? (
                                <ChevronUp className="w-4 h-4 text-slate-400" />
                              ) : (
                                <ChevronDown className="w-4 h-4 text-slate-400" />
                              )}
                            </div>
                            <p className="text-xs text-emerald-700 font-semibold">
                              Owes you {formatMoney(person.amountPaise)}
                            </p>
                          </div>
                        </button>

                        <div className="flex items-center justify-between sm:justify-end gap-3">
                          <span className="text-lg font-extrabold text-emerald-700">
                            {formatMoney(person.amountPaise)}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingSettlement(null);
                              setSettlePreset({
                                fromUserId: person.userId,
                                toUserId: user.id,
                                amountPaise: person.amountPaise,
                              });
                              setSettleOpen(true);
                            }}
                            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer"
                          >
                            Mark Received
                          </button>
                        </div>
                      </div>

                      {isOpen && person.entries.length > 0 && (
                        <div className="mt-3 pl-0 sm:pl-13 space-y-1.5">
                          {person.entries.map((e, i) => (
                            <div
                              key={i}
                              className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="font-semibold text-slate-800 truncate">
                                  {e.billTitle}
                                  {e.label ? ` — ${e.label}` : ''}
                                </p>
                                <p className="text-[11px] text-slate-500 truncate">
                                  {formatDateShort(e.date)} • {e.itemsSummary}
                                </p>
                              </div>
                              <span
                                className={`font-extrabold shrink-0 ${
                                  e.type === 'THEY_OWE_ME' ? 'text-emerald-700' : 'text-rose-600'
                                }`}
                              >
                                {e.type === 'THEY_OWE_ME' ? '+' : '-'}
                                {formatMoney(e.amountPaise)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* SECTION 2: PEOPLE YOU NEED TO PAY */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="px-4 sm:px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
                  <ArrowUpRight className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    People You Need to Pay ({iNeedToPay.length})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Once you pay them, they mark it received from their account
                  </p>
                </div>
              </div>
              <span className="text-sm font-extrabold text-rose-600">
                {formatMoney(totals.totalINeedToPayPaise)}
              </span>
            </div>

            {iNeedToPay.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                You don&apos;t owe anyone in this room right now!
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {iNeedToPay.map((person) => {
                  const isOpen = expandedUserId === person.userId;
                  return (
                    <div key={person.userId} className="px-4 sm:px-5 py-3.5">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => toggleExpand(person.userId)}
                          className="flex items-center gap-3 text-left min-w-0 cursor-pointer"
                        >
                          <div className="w-10 h-10 rounded-full bg-rose-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                            {getInitials(person.name)}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-sm font-extrabold text-slate-900 truncate">
                                {person.name}
                                {person.nickname && person.nickname !== person.name && (
                                  <span className="text-xs font-semibold text-indigo-600 ml-1">
                                    ({person.nickname})
                                  </span>
                                )}
                              </span>
                              {isOpen ? (
                                <ChevronUp className="w-4 h-4 text-slate-400" />
                              ) : (
                                <ChevronDown className="w-4 h-4 text-slate-400" />
                              )}
                            </div>
                            <p className="text-xs text-rose-600 font-semibold">
                              You need to pay {formatMoney(person.amountPaise)}
                            </p>
                          </div>
                        </button>

                        <div className="flex items-center justify-between sm:justify-end gap-3">
                          <span className="text-lg font-extrabold text-rose-600">
                            {formatMoney(person.amountPaise)}
                          </span>
                          <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-500 text-[11px] font-semibold">
                            Only {person.name} can confirm
                          </span>
                        </div>
                      </div>

                      {isOpen && person.entries.length > 0 && (
                        <div className="mt-3 pl-0 sm:pl-13 space-y-1.5">
                          {person.entries.map((e, i) => (
                            <div
                              key={i}
                              className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="font-semibold text-slate-800 truncate">
                                  {e.billTitle}
                                  {e.label ? ` — ${e.label}` : ''}
                                </p>
                                <p className="text-[11px] text-slate-500 truncate">
                                  {formatDateShort(e.date)} • {e.itemsSummary}
                                </p>
                              </div>
                              <span
                                className={`font-extrabold shrink-0 ${
                                  e.type === 'THEY_OWE_ME' ? 'text-emerald-700' : 'text-rose-600'
                                }`}
                              >
                                {e.type === 'THEY_OWE_ME' ? '+' : '-'}
                                {formatMoney(e.amountPaise)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Settled Roommates */}
          {settledMembers.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 px-4 sm:px-5 py-3.5 flex items-center justify-between flex-wrap gap-2">
              <span className="text-xs font-bold text-slate-500">All Settled Up With:</span>
              <div className="flex flex-wrap gap-1.5">
                {settledMembers.map((m) => (
                  <span
                    key={m.userId}
                    className="text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-slate-600"
                  >
                    {m.name} (₹0)
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* My Payment History */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="px-4 sm:px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">
                My Payment History ({mySettlements.length})
              </h2>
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
                    <Copy className="w-3.5 h-3.5" /> Copy Summary
                  </>
                )}
              </button>
            </div>
            {mySettlements.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                No confirmed payments yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {mySettlements.map((st) => {
                  const iReceived = String(st.toUserId) === String(user?.id);
                  return (
                    <div
                      key={st._id}
                      className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900">
                          {iReceived ? `${st.fromUserName} paid you` : `You paid ${st.toUserName}`}{' '}
                          <span className="text-emerald-700">{formatMoney(st.amountPaise)}</span>
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {st.paymentMethod} • {formatDateShort(st.settledAt)}
                          {st.notes ? ` • ${st.notes}` : ''}
                        </p>
                      </div>
                      {iReceived ? (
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
                  );
                })}
              </div>
            )}
          </div>

          {shareSummaryText && (
            <div className="bg-slate-900 text-slate-100 rounded-2xl p-4 sm:p-5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                  My Shareable Room Summary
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
          )}
        </div>
      )}

      {tab === 'MEMBERS' && (
        <div className="space-y-4">
          <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold text-indigo-950">Invite Roommates</h3>
              <p className="text-xs text-indigo-700 mt-0.5">
                Share Room Code <strong className="font-mono">{room.inviteCode}</strong> + your room
                passcode so others can join from <strong>Rooms → Join Room</strong>.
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
              {room.members.map((m) => {
                const isMe = String(m.userId) === String(user?.id);
                const linkedContact = myContacts.find(
                  (c) =>
                    String(c.linkedRoomId) === String(room._id) &&
                    String(c.linkedUserId) === String(m.userId)
                );
                const availableContacts = myContacts.filter(
                  (c) => !c.linkedUserId || String(c.linkedUserId) === String(m.userId)
                );

                return (
                  <div
                    key={m.userId}
                    className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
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
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold text-slate-900 truncate">{m.name}</span>
                          {m.role === 'ADMIN' && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                              Admin
                            </span>
                          )}
                          {linkedContact && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                              <Link2 className="w-3 h-3" /> Linked as &ldquo;{linkedContact.name}&rdquo;
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 truncate">{m.email}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-center">
                      {!isMe && !linkedContact && availableContacts.length > 0 && (
                        <select
                          disabled={linkingMemberId === m.userId}
                          defaultValue=""
                          onChange={(e) => handleLinkMemberToContact(m.userId, e.target.value)}
                          className="px-2.5 py-1.5 rounded-xl border border-indigo-200 bg-indigo-50/70 text-indigo-800 text-xs font-semibold cursor-pointer"
                        >
                          <option value="" disabled>
                            Link to my contact...
                          </option>
                          {availableContacts.map((c) => (
                            <option key={c._id} value={c._id}>
                              Link to &ldquo;{c.name}&rdquo;
                            </option>
                          ))}
                        </select>
                      )}
                      {myRole === 'ADMIN' && !isMe && (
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
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <RoomSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        room={room}
        onSaved={loadRoom}
        onDeleted={() => navigate('/rooms')}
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
