import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Copy,
  Check,
  HandCoins,
  Trash2,
  Pencil,
  ExternalLink,
} from 'lucide-react';
import { peopleApi, getErrorMessage } from '../api/client';
import { formatDateShort, formatMoney, getInitials } from '../utils/currency';
import SettleUpModal from '../components/people/SettleUpModal';
import PersonFormModal from '../components/people/PersonFormModal';

export default function PersonLedgerPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const [settleOpen, setSettleOpen] = useState(false);
  const [editingSettlement, setEditingSettlement] = useState(null);
  const [editOpen, setEditOpen] = useState(false);

  const loadLedger = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await peopleApi.ledger(id);
      setData(res);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load ledger'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadLedger();
  }, [loadLedger]);

  const handleCopySummary = async () => {
    if (!data?.shareSummaryText) return;
    try {
      await navigator.clipboard.writeText(data.shareSummaryText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      alert('Could not copy automatically — please copy from the preview box.');
    }
  };

  const handleDeleteSettlement = async (st) => {
    if (!window.confirm(`Delete settlement of ${formatMoney(st.amountPaise)}?`)) return;
    try {
      await peopleApi.deleteSettlement(st._id);
      loadLedger();
    } catch (err) {
      alert(getErrorMessage(err, 'Failed to delete settlement'));
    }
  };

  const handleDeletePerson = async () => {
    if (
      !window.confirm(
        `Delete "${data?.person?.name}"? Past bill splits will keep their name for reference, and their payment history will be removed.`
      )
    ) {
      return;
    }
    try {
      await peopleApi.remove(id);
      navigate('/people');
    } catch (err) {
      alert(getErrorMessage(err, 'Failed to delete person'));
    }
  };

  if (loading) {
    return <div className="py-16 text-center text-sm text-slate-400">Loading ledger...</div>;
  }

  if (error || !data) {
    return (
      <div className="bg-white rounded-2xl border border-rose-200 p-6 text-center">
        <p className="text-sm text-rose-700 font-semibold">{error || 'Person not found'}</p>
        <Link to="/people" className="inline-block mt-3 text-xs font-bold text-emerald-600">
          ← Back to People
        </Link>
      </div>
    );
  }

  const { person, summary, splitEntries, settlements, shareSummaryText } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <Link
            to="/people"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-900 mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to People
          </Link>
          <div className="flex items-center gap-3">
            <div
              className="w-12 h-12 rounded-full text-white font-bold flex items-center justify-center text-base"
              style={{ backgroundColor: person.color || '#0f766e' }}
            >
              {getInitials(person.name)}
            </div>
            <div>
              <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
                {person.name}
              </h1>
              <p className="text-xs text-slate-500">
                {person.phone || person.notes || 'Personal split ledger'}
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full md:w-auto">
          <button
            type="button"
            onClick={handleCopySummary}
            className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-emerald-600" /> Copied Summary!
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 text-slate-500" /> Copy WhatsApp Summary
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => setEditOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs font-semibold cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5" /> Edit
          </button>
          <button
            type="button"
            onClick={handleDeletePerson}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-200 hover:border-rose-200 hover:bg-rose-50 text-slate-500 hover:text-rose-600 text-xs font-semibold cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" /> Delete
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingSettlement(null);
              setSettleOpen(true);
            }}
            className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm cursor-pointer"
          >
            <HandCoins className="w-4 h-4" /> Record Payment
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-3 sm:p-4">
          <span className="text-[11px] sm:text-xs font-semibold text-slate-400">Total Split</span>
          <p className="text-base sm:text-2xl font-extrabold text-slate-900 mt-1 truncate">
            {formatMoney(summary.totalOwedPaise)}
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-3 sm:p-4">
          <span className="text-[11px] sm:text-xs font-semibold text-slate-400">Paid Back</span>
          <p className="text-base sm:text-2xl font-extrabold text-emerald-700 mt-1 truncate">
            {formatMoney(summary.totalSettledPaise)}
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-3 sm:p-4">
          <span className="text-[11px] sm:text-xs font-semibold text-slate-400">Pending</span>
          <p
            className={`text-base sm:text-2xl font-extrabold mt-1 truncate ${
              summary.netPendingPaise > 0 ? 'text-sky-700' : 'text-emerald-600'
            }`}
          >
            {formatMoney(summary.netPendingPaise)}
          </p>
        </div>
      </div>

      {/* Split Entries */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="px-5 py-4 border-b border-slate-100">
          <h2 className="text-base font-bold text-slate-900">
            Split History ({splitEntries.length})
          </h2>
        </div>
        {splitEntries.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-400">
            No bills split with {person.name} yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {splitEntries.map((entry) => (
              <div
                key={entry.sessionId}
                className="px-5 py-3.5 flex items-start justify-between gap-4"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-bold text-slate-900">
                      {entry.billTitle}
                      {entry.label ? ` — ${entry.label}` : ''}
                    </span>
                    <Link
                      to={`/bills/${entry.billId}`}
                      className="text-emerald-600 hover:text-emerald-700"
                      title="Open bill"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {formatDateShort(entry.sessionDate)} • Session total:{' '}
                    {formatMoney(entry.sessionTotalPaise)}
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {entry.itemUsages.map((u, i) => (
                      <span
                        key={i}
                        className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-slate-100 text-slate-600"
                      >
                        {u.itemName} ({formatMoney(u.amountPaise)})
                      </span>
                    ))}
                  </div>
                </div>
                <span className="text-base font-extrabold text-sky-700 shrink-0">
                  {formatMoney(entry.shareAmountPaise)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Settlements */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="px-5 py-4 border-b border-slate-100">
          <h2 className="text-base font-bold text-slate-900">
            Payments Received ({settlements.length})
          </h2>
        </div>
        {settlements.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-400">No payments recorded yet.</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {settlements.map((st) => (
              <div
                key={st._id}
                className="px-5 py-3 flex items-center justify-between gap-3"
              >
                <div>
                  <span className="text-sm font-bold text-emerald-700">
                    +{formatMoney(st.amountPaise)}
                  </span>
                  <span className="ml-2 text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">
                    {st.paymentMethod}
                  </span>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {formatDateShort(st.settledAt)}
                    {st.notes ? ` • ${st.notes}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingSettlement(st);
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
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Shareable Summary Preview */}
      <div className="bg-slate-900 text-slate-100 rounded-2xl p-5">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">
            Shareable Summary Text
          </span>
          <button
            type="button"
            onClick={handleCopySummary}
            className="text-xs font-bold text-emerald-300 hover:text-emerald-200 cursor-pointer"
          >
            {copied ? 'Copied!' : 'Copy text'}
          </button>
        </div>
        <pre className="text-xs font-mono whitespace-pre-wrap break-words text-slate-300 leading-relaxed">
          {shareSummaryText}
        </pre>
      </div>

      <SettleUpModal
        open={settleOpen}
        onClose={() => {
          setSettleOpen(false);
          setEditingSettlement(null);
        }}
        person={person}
        pendingPaise={summary.netPendingPaise}
        initialSettlement={editingSettlement}
        onSettled={loadLedger}
      />

      <PersonFormModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        initialPerson={person}
        onSaved={loadLedger}
      />
    </div>
  );
}

