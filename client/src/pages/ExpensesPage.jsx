import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, Pencil, Trash2, ExternalLink } from 'lucide-react';
import { expensesApi, getErrorMessage } from '../api/client';
import {
  EXPENSE_CATEGORIES,
  formatDateShort,
  formatMoney,
  toInputDate,
} from '../utils/currency';
import ExpenseFormModal from '../components/expenses/ExpenseFormModal';

const PERIOD_FILTERS = [
  { id: 'all', label: 'All Time' },
  { id: 'daily', label: 'Today' },
  { id: 'weekly', label: 'This Week' },
  { id: 'monthly', label: 'This Month' },
  { id: 'yearly', label: 'This Year' },
];

export default function ExpensesPage() {
  const [period, setPeriod] = useState('monthly');
  const [category, setCategory] = useState('ALL');
  const [sourceType, setSourceType] = useState('ALL');
  const [q, setQ] = useState('');

  const [expenses, setExpenses] = useState([]);
  const [totalPaise, setTotalPaise] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState(null);

  const loadExpenses = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {};
      if (period !== 'all') {
        params.period = period;
        params.date = toInputDate();
      }
      if (category !== 'ALL') params.category = category;
      if (sourceType !== 'ALL') params.sourceType = sourceType;
      if (q.trim()) params.q = q.trim();

      const data = await expensesApi.list(params);
      setExpenses(data.expenses || []);
      setTotalPaise(data.totalPaise || 0);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load expenses'));
    } finally {
      setLoading(false);
    }
  }, [period, category, sourceType, q]);

  useEffect(() => {
    const timer = setTimeout(loadExpenses, 150);
    return () => clearTimeout(timer);
  }, [loadExpenses]);

  const handleDelete = async (exp) => {
    if (!window.confirm(`Delete "${exp.title}"?`)) return;
    try {
      await expensesApi.remove(exp._id);
      loadExpenses();
    } catch (err) {
      alert(getErrorMessage(err, 'Could not delete expense'));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
            Expenses
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Personal spending plus your own consumed shares from split bills.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingExpense(null);
            setModalOpen(true);
          }}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white text-sm font-semibold shadow-sm cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Add Personal Expense
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center overflow-x-auto no-scrollbar rounded-xl bg-slate-100 p-1 w-full sm:w-auto">
            {PERIOD_FILTERS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all cursor-pointer flex-1 sm:flex-initial ${
                  period === p.id
                    ? 'bg-white text-emerald-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="px-3.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-100 text-xs font-bold text-emerald-800 text-center sm:text-left">
            Total: {formatMoney(totalPaise)} ({expenses.length})
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search expenses..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
          </div>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
          >
            <option value="ALL">All Categories</option>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={sourceType}
            onChange={(e) => setSourceType(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
          >
            <option value="ALL">All Sources</option>
            <option value="PERSONAL">Personal Only</option>
            <option value="SPLIT_SHARE">Personal Bill Splits</option>
            <option value="ROOM_SPLIT_SHARE">Shared Room Splits</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
          {error}
        </div>
      )}

      {/* List */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {loading ? (
          <div className="py-12 text-center text-sm text-slate-400">Loading expenses...</div>
        ) : expenses.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-400">
            No matching expenses found.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {expenses.map((exp) => (
              <div
                key={exp._id}
                className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-bold text-slate-900 truncate">{exp.title}</span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        exp.sourceType === 'ROOM_SPLIT_SHARE'
                          ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                          : exp.sourceType === 'SPLIT_SHARE'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {exp.sourceType === 'ROOM_SPLIT_SHARE'
                        ? `Room: ${exp.roomName || 'Shared'}`
                        : exp.sourceType === 'SPLIT_SHARE'
                          ? 'From Bill Split'
                          : 'Personal'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {exp.category} • {formatDateShort(exp.expenseDate)}
                    {exp.notes ? ` • ${exp.notes}` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-base font-extrabold text-slate-900">
                    {formatMoney(exp.amountPaise)}
                  </span>

                  {exp.sourceType === 'ROOM_SPLIT_SHARE' && exp.roomId ? (
                    <Link
                      to={
                        exp.billId
                          ? `/rooms/${exp.roomId}/bills/${exp.billId}`
                          : `/rooms/${exp.roomId}`
                      }
                      title="Open in Room"
                      className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </Link>
                  ) : exp.sourceType === 'SPLIT_SHARE' && exp.billId ? (
                    <Link
                      to={`/bills/${exp.billId}`}
                      title="View parent bill"
                      className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </Link>
                  ) : (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingExpense(exp);
                          setModalOpen(true);
                        }}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                        title="Edit"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(exp)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        title="Delete"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <ExpenseFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        initialExpense={editingExpense}
        onSaved={loadExpenses}
      />
    </div>
  );
}

