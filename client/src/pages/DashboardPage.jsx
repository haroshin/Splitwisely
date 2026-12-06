import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Split,
  TrendingUp,
  HandCoins,
  ShoppingBasket,
  ArrowUpRight,
  Calendar,
  Pencil,
  Trash2,
  ExternalLink,
} from 'lucide-react';
import { analyticsApi, expensesApi, getErrorMessage } from '../api/client';
import {
  CATEGORY_COLORS,
  formatDateShort,
  formatMoney,
  paiseToRupees,
  shiftDateByPeriod,
  toInputDate,
} from '../utils/currency';
import ExpenseFormModal from '../components/expenses/ExpenseFormModal';
import CreateBillModal from '../components/bills/CreateBillModal';

const PERIODS = [
  { id: 'daily', label: 'Daily' },
  { id: 'weekly', label: 'Weekly' },
  { id: 'monthly', label: 'Monthly' },
  { id: 'yearly', label: 'Yearly' },
];

export default function DashboardPage() {
  const navigate = useNavigate();
  const [period, setPeriod] = useState('monthly');
  const [refDate, setRefDate] = useState(toInputDate());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState(null);
  const [billModalOpen, setBillModalOpen] = useState(false);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    try {
      const res = await analyticsApi.summary(period, refDate);
      setData(res);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [period, refDate]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const kpis = data?.kpis || {
    myExpensesPaise: 0,
    personalExpensesPaise: 0,
    splitShareExpensesPaise: 0,
    previousPeriodExpensesPaise: 0,
    owedToMePaise: 0,
    activeBillsBalancePaise: 0,
    activeBillsCount: 0,
    expenseCount: 0,
  };

  const chartData = (data?.timeSeries || []).map((b) => ({
    label: b.label,
    Personal: paiseToRupees(b.personalPaise),
    'My Split Share': paiseToRupees(b.splitSharePaise),
  }));

  const categories = data?.categoryBreakdown || [];
  const totalCatPaise = categories.reduce((s, c) => s + c.amountPaise, 0) || 1;

  return (
    <div className="space-y-6">
      {/* Header + Quick Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3.5">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
            Dashboard
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Track daily, weekly, monthly & yearly expenses and active splits.
          </p>
        </div>
        <div className="grid grid-cols-2 sm:flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setEditingExpense(null);
              setExpenseModalOpen(true);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 active:bg-slate-100 border border-slate-200 text-slate-800 text-xs sm:text-sm font-semibold shadow-xs transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="truncate">Personal</span>
          </button>
          <button
            type="button"
            onClick={() => setBillModalOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white text-xs sm:text-sm font-semibold shadow-sm shadow-emerald-600/20 transition-all cursor-pointer"
          >
            <Split className="w-4 h-4 shrink-0" />
            <span className="truncate">New Split Bill</span>
          </button>
        </div>
      </div>

      {/* Period Switcher + Date Range Navigator */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="grid grid-cols-4 sm:inline-flex rounded-xl bg-slate-100 p-1 w-full sm:w-auto">
          {PERIODS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPeriod(p.id)}
              className={`px-2 sm:px-4 py-2 sm:py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                period === p.id
                  ? 'bg-white text-emerald-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => setRefDate((d) => shiftDateByPeriod(d, period, -1))}
            className="p-2.5 sm:p-2 rounded-xl border border-slate-200 hover:bg-slate-50 active:bg-slate-100 text-slate-600 cursor-pointer shrink-0"
            aria-label="Previous period"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="flex-1 sm:flex-initial flex items-center gap-1.5 px-2.5 sm:px-3 py-2 sm:py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800 sm:min-w-36 justify-center truncate">
            <Calendar className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span className="truncate">{data?.label || '...'}</span>
          </div>
          <button
            type="button"
            onClick={() => setRefDate((d) => shiftDateByPeriod(d, period, 1))}
            className="p-2.5 sm:p-2 rounded-xl border border-slate-200 hover:bg-slate-50 active:bg-slate-100 text-slate-600 cursor-pointer shrink-0"
            aria-label="Next period"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setRefDate(toInputDate())}
            className="px-2.5 sm:px-3 py-2 sm:py-1.5 rounded-xl text-xs font-semibold text-emerald-700 hover:bg-emerald-50 cursor-pointer shrink-0"
          >
            Today
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              My Expenses ({period})
            </span>
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <TrendingUp className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
          </div>
          <p className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-2 sm:mt-3">
            {formatMoney(kpis.myExpensesPaise)}
          </p>
          <div className="mt-2.5 sm:mt-3 flex items-center gap-2.5 text-xs text-slate-500 flex-wrap">
            <span>
              Personal:{' '}
              <strong className="text-slate-700">{formatMoney(kpis.personalExpensesPaise)}</strong>
            </span>
            <span className="text-slate-300">•</span>
            <span>
              My splits:{' '}
              <strong className="text-emerald-700">
                {formatMoney(kpis.splitShareExpensesPaise)}
              </strong>
            </span>
          </div>
        </div>

        <Link
          to="/people"
          className="group bg-white rounded-2xl border border-slate-200 hover:border-sky-300 active:bg-slate-50 p-4 sm:p-5 shadow-xs transition-all"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Owed to Me
            </span>
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
              <HandCoins className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
          </div>
          <p className="text-2xl sm:text-3xl font-extrabold text-sky-700 mt-2 sm:mt-3">
            {formatMoney(kpis.owedToMePaise)}
          </p>
          <div className="mt-2.5 sm:mt-3 flex items-center justify-between text-xs text-slate-500">
            <span>Pending across all roommates/friends</span>
            <ArrowUpRight className="w-4 h-4 text-sky-600 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform shrink-0" />
          </div>
        </Link>

        <Link
          to="/bills"
          className="group bg-white rounded-2xl border border-slate-200 hover:border-amber-300 active:bg-slate-50 p-4 sm:p-5 shadow-xs transition-all"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Active Bills Remaining
            </span>
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <ShoppingBasket className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
          </div>
          <p className="text-2xl sm:text-3xl font-extrabold text-amber-700 mt-2 sm:mt-3">
            {formatMoney(kpis.activeBillsBalancePaise)}
          </p>
          <div className="mt-2.5 sm:mt-3 flex items-center justify-between text-xs text-slate-500">
            <span>
              {kpis.activeBillsCount} active {kpis.activeBillsCount === 1 ? 'bill' : 'bills'} waiting
              to finish
            </span>
            <ArrowUpRight className="w-4 h-4 text-amber-600 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform shrink-0" />
          </div>
        </Link>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Spending Trend</h2>
              <p className="text-xs text-slate-500">Personal expenses vs. your share of splits</p>
            </div>
            <div className="flex items-center gap-3 text-xs font-semibold">
              <span className="flex items-center gap-1.5 text-slate-600">
                <span className="w-2.5 h-2.5 rounded-xs bg-slate-700" /> Personal
              </span>
              <span className="flex items-center gap-1.5 text-slate-600">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" /> My Split Share
              </span>
            </div>
          </div>

          <div className="h-52 sm:h-64 w-full">
            {loading ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-400">
                Loading chart...
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 5, right: 4, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    minTickGap={16}
                    tick={{ fontSize: 10, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `₹${v}`}
                  />
                  <Tooltip
                    formatter={(val) => [`₹${Number(val).toFixed(2)}`, undefined]}
                    contentStyle={{
                      borderRadius: '12px',
                      border: '1px solid #e2e8f0',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="Personal" stackId="a" fill="#334155" radius={[0, 0, 4, 4]} />
                  <Bar dataKey="My Split Share" stackId="a" fill="#10b981" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Category Breakdown */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <h2 className="text-base font-bold text-slate-900 mb-1">By Category</h2>
          <p className="text-xs text-slate-500 mb-4">{data?.label || ''}</p>

          {categories.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">
              No expenses recorded in this period yet.
            </div>
          ) : (
            <div className="space-y-3">
              {categories.map((cat) => {
                const pct = Math.round((cat.amountPaise / totalCatPaise) * 100);
                const color = CATEGORY_COLORS[cat.category] || '#059669';
                return (
                  <div key={cat.category}>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-semibold text-slate-700 truncate pr-2">
                        {cat.category}
                      </span>
                      <span className="font-bold text-slate-900 shrink-0">
                        {formatMoney(cat.amountPaise)}{' '}
                        <span className="text-slate-400 font-normal">({pct}%)</span>
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${pct}%`, backgroundColor: color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Recent Expenses in Period */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-slate-900">Recent Entries ({data?.label})</h2>
          <Link
            to="/expenses"
            className="text-xs font-bold text-emerald-600 hover:text-emerald-700"
          >
            View all →
          </Link>
        </div>

        {(data?.recentExpenses || []).length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-400">
            No expenses yet in this timeframe. Add a personal expense or split an active bill!
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {data.recentExpenses.map((exp) => (
              <div key={exp._id} className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-slate-900 truncate">
                      {exp.title}
                    </span>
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
                          ? 'Split Share'
                          : 'Personal'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {exp.category} • {formatDateShort(exp.expenseDate)}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-sm font-extrabold text-slate-900">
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
                      title="Edit split on bill"
                      className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </Link>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingExpense(exp);
                          setExpenseModalOpen(true);
                        }}
                        title="Edit expense"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!window.confirm(`Delete "${exp.title}"?`)) return;
                          try {
                            await expensesApi.remove(exp._id);
                            loadSummary();
                          } catch (err) {
                            alert(getErrorMessage(err, 'Could not delete expense'));
                          }
                        }}
                        title="Delete expense"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <ExpenseFormModal
        open={expenseModalOpen}
        onClose={() => {
          setExpenseModalOpen(false);
          setEditingExpense(null);
        }}
        initialExpense={editingExpense}
        onSaved={loadSummary}
      />
      <CreateBillModal
        open={billModalOpen}
        onClose={() => setBillModalOpen(false)}
        onCreated={(bill) => {
          loadSummary();
          if (bill?._id) navigate(`/bills/${bill._id}`);
        }}
      />
    </div>
  );
}

