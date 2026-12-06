import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Plus,
  Split,
  CheckCircle2,
  Clock,
  ArrowRight,
  Search,
  ShoppingBasket,
  Pencil,
  Trash2,
} from 'lucide-react';
import { billsApi, getErrorMessage } from '../api/client';
import { formatDateShort, formatMoney } from '../utils/currency';
import CreateBillModal from '../components/bills/CreateBillModal';
import EditBillModal from '../components/bills/EditBillModal';
import SplitSessionModal from '../components/bills/SplitSessionModal';

export default function BillsPage() {
  const [tab, setTab] = useState('OPEN'); // OPEN | COMPLETED
  const [q, setQ] = useState('');
  const [bills, setBills] = useState([]);
  const [stats, setStats] = useState({ openCount: 0, completedCount: 0, totalRemainingPaise: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [editTargetBill, setEditTargetBill] = useState(null);
  const [splitTargetBill, setSplitTargetBill] = useState(null);

  const loadBills = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await billsApi.list({ status: tab, ...(q.trim() ? { q: q.trim() } : {}) });
      setBills(data.bills || []);
      setStats(data.stats || { openCount: 0, completedCount: 0, totalRemainingPaise: 0 });
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load bills'));
    } finally {
      setLoading(false);
    }
  }, [tab, q]);

  useEffect(() => {
    const timer = setTimeout(loadBills, 150);
    return () => clearTimeout(timer);
  }, [loadBills]);

  const handleDeleteBill = async (bill) => {
    if (
      !window.confirm(
        `Delete "${bill.title}" and all its split sessions? Person balances will update automatically.`
      )
    ) {
      return;
    }
    try {
      await billsApi.remove(bill._id);
      loadBills();
    } catch (err) {
      alert(getErrorMessage(err, 'Failed to delete bill'));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
            Bills & Incremental Splitter
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Partially used bills stay in Active Bills until every item reaches ₹0 remaining.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white text-sm font-semibold shadow-sm cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          New Itemized Bill
        </button>
      </div>

      {/* Tabs + Search */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="grid grid-cols-2 sm:inline-flex rounded-xl bg-slate-100 p-1 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setTab('OPEN')}
            className={`inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              tab === 'OPEN'
                ? 'bg-white text-emerald-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            Active Bills
            <span className="px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px]">
              {stats.openCount}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setTab('COMPLETED')}
            className={`inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              tab === 'COMPLETED'
                ? 'bg-white text-emerald-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Completed
            <span className="px-1.5 py-0.5 rounded-full bg-slate-200 text-slate-700 text-[10px]">
              {stats.completedCount}
            </span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 w-full sm:w-auto">
          {tab === 'OPEN' && stats.totalRemainingPaise > 0 && (
            <span className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-xs font-bold text-amber-800">
              Unallocated stock: {formatMoney(stats.totalRemainingPaise)}
            </span>
          )}
          <div className="relative w-full sm:w-56">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search bills or items..."
              className="w-full pl-9 pr-3 py-2 sm:py-1.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
          {error}
        </div>
      )}

      {/* Bill Cards */}
      {loading ? (
        <div className="py-14 text-center text-sm text-slate-400">Loading bills...</div>
      ) : bills.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 py-14 px-6 text-center">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-3">
            <ShoppingBasket className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-slate-900">
            {tab === 'OPEN' ? 'No active bills right now' : 'No completed bills yet'}
          </h3>
          <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
            {tab === 'OPEN'
              ? 'Add a vegetable, meat, or grocery bill with individual items and split only the portion used each day.'
              : 'Once all items on an active bill are split (₹0 remaining), it automatically moves here.'}
          </p>
          {tab === 'OPEN' && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Create Your First Bill
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {bills.map((bill) => {
            const pctUsed = bill.totalAmountPaise
              ? Math.round((bill.usedAmountPaise / bill.totalAmountPaise) * 100)
              : 0;
            const remainingItems = (bill.items || []).filter((i) => i.remainingAmountPaise > 0);

            return (
              <div
                key={bill._id}
                className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs hover:shadow-md hover:border-slate-300 transition-all flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        to={`/bills/${bill._id}`}
                        className="text-base font-extrabold text-slate-900 hover:text-emerald-700 transition-colors block truncate"
                      >
                        {bill.title}
                      </Link>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {bill.category} • {formatDateShort(bill.purchaseDate)} •{' '}
                        {bill.splitSessionCount || 0}{' '}
                        {bill.splitSessionCount === 1 ? 'split' : 'splits'}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-base font-extrabold text-slate-900 block">
                        {formatMoney(bill.totalAmountPaise)}
                      </span>
                      {bill.status === 'OPEN' ? (
                        <span className="text-[11px] font-bold text-amber-700">
                          {formatMoney(bill.remainingAmountPaise)} left
                        </span>
                      ) : (
                        <span className="text-[11px] font-bold text-emerald-700">
                          {bill.status === 'ARCHIVED' ? 'Closed' : '100% Split'}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Progress bar */}
                  <div className="mt-3.5">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 mb-1">
                      <span>Used: {formatMoney(bill.usedAmountPaise)}</span>
                      <span>{pctUsed}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          bill.status === 'OPEN' ? 'bg-emerald-500' : 'bg-emerald-600'
                        }`}
                        style={{ width: `${pctUsed}%` }}
                      />
                    </div>
                  </div>

                  {/* Remaining item chips */}
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {(bill.status === 'OPEN' ? remainingItems : bill.items).slice(0, 6).map((item) => (
                      <span
                        key={item._id}
                        className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                          item.remainingAmountPaise > 0
                            ? 'bg-amber-50/80 text-amber-800 border-amber-200'
                            : 'bg-slate-50 text-slate-500 border-slate-200'
                        }`}
                      >
                        {item.name}:{' '}
                        {item.remainingAmountPaise > 0
                          ? `${formatMoney(item.remainingAmountPaise)} left`
                          : `${formatMoney(item.totalAmountPaise)}`}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Card Actions */}
                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <Link
                    to={`/bills/${bill._id}`}
                    className="inline-flex items-center gap-1 py-1.5 text-xs font-bold text-slate-600 hover:text-slate-900"
                  >
                    Details & history <ArrowRight className="w-3.5 h-3.5" />
                  </Link>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditTargetBill(bill)}
                      title="Edit bill"
                      className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteBill(bill)}
                      title="Delete bill"
                      className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    {bill.status === 'OPEN' && (
                      <button
                        type="button"
                        onClick={() => setSplitTargetBill(bill)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white text-xs font-bold shadow-xs cursor-pointer"
                      >
                        <Split className="w-3.5 h-3.5" />
                        Split Items
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <CreateBillModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={loadBills}
      />

      <EditBillModal
        open={Boolean(editTargetBill)}
        onClose={() => setEditTargetBill(null)}
        bill={editTargetBill}
        onSaved={loadBills}
      />

      <SplitSessionModal
        open={Boolean(splitTargetBill)}
        onClose={() => setSplitTargetBill(null)}
        bill={splitTargetBill}
        onSplitCreated={loadBills}
      />
    </div>
  );
}

