import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { UserPlus, HandCoins, ArrowRight, Users, Pencil, Trash2 } from 'lucide-react';
import { peopleApi, getErrorMessage } from '../api/client';
import { formatMoney, getInitials } from '../utils/currency';
import PersonFormModal from '../components/people/PersonFormModal';
import SettleUpModal from '../components/people/SettleUpModal';

export default function PeoplePage() {
  const [people, setPeople] = useState([]);
  const [totalPendingPaise, setTotalPendingPaise] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [personModalOpen, setPersonModalOpen] = useState(false);
  const [editingPerson, setEditingPerson] = useState(null);
  const [settleTarget, setSettleTarget] = useState(null);

  const loadPeople = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await peopleApi.list();
      setPeople(data.people || []);
      setTotalPendingPaise(data.totalPendingPaise || 0);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load people'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPeople();
  }, [loadPeople]);

  const handleDeletePerson = async (person) => {
    if (
      !window.confirm(
        `Delete "${person.name}" from your people list? Past bill split records will still show their name, and their settlements will be removed.`
      )
    ) {
      return;
    }
    try {
      await peopleApi.remove(person._id);
      loadPeople();
    } catch (err) {
      alert(getErrorMessage(err, 'Failed to delete person'));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
            People & Settlements
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Track how much each roommate or friend owes you and record repayments.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingPerson(null);
            setPersonModalOpen(true);
          }}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white text-sm font-semibold shadow-sm cursor-pointer"
        >
          <UserPlus className="w-4 h-4" />
          Add Person
        </button>
      </div>

      {/* Total Banner */}
      <div className="bg-gradient-to-r from-emerald-600 to-teal-600 rounded-2xl p-5 text-white shadow-md shadow-emerald-600/15 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-100">
            Total Pending Receivables
          </span>
          <p className="text-3xl font-extrabold mt-1">{formatMoney(totalPendingPaise)}</p>
        </div>
        <p className="text-xs text-emerald-100 max-w-xs">
          Click any person to inspect their itemized split history and copy a WhatsApp-ready summary.
        </p>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-12 text-center text-sm text-slate-400">Loading people...</div>
      ) : people.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 py-14 px-6 text-center">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-3">
            <Users className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-slate-900">No people added yet</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
            Add your roommates or friends here (or directly while splitting a bill) to start tracking balances.
          </p>
          <button
            type="button"
            onClick={() => setPersonModalOpen(true)}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
          >
            <UserPlus className="w-4 h-4" /> Add Your First Person
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {people.map((person) => {
            const owesYou = person.netPendingPaise > 0;
            return (
              <div
                key={person._id}
                className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs hover:shadow-md transition-all flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-11 h-11 rounded-full text-white font-bold text-sm flex items-center justify-center shrink-0"
                      style={{ backgroundColor: person.color || '#0f766e' }}
                    >
                      {getInitials(person.name)}
                    </div>
                    <div className="min-w-0">
                      <Link
                        to={`/people/${person._id}`}
                        className="font-extrabold text-slate-900 hover:text-emerald-700 block truncate"
                      >
                        {person.name}
                      </Link>
                      <p className="text-xs text-slate-500 truncate">
                        {person.phone || person.notes || 'No notes'}
                      </p>
                      {person.linkedMemberName && (
                        <span className="inline-block mt-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                          Room: {person.linkedMemberName} ({person.linkedRoomName})
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPerson(person);
                        setPersonModalOpen(true);
                      }}
                      title="Edit person"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeletePerson(person)}
                      title="Delete person"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 rounded-xl p-2.5 border border-slate-100">
                  <div>
                    <span className="text-[10px] font-semibold text-slate-400 block">Splits</span>
                    <span className="text-xs font-bold text-slate-700">
                      {formatMoney(person.totalOwedPaise)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] font-semibold text-slate-400 block">Paid</span>
                    <span className="text-xs font-bold text-emerald-700">
                      {formatMoney(person.totalSettledPaise)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] font-semibold text-slate-400 block">Pending</span>
                    <span
                      className={`text-xs font-extrabold ${
                        owesYou ? 'text-sky-700' : 'text-emerald-600'
                      }`}
                    >
                      {formatMoney(person.netPendingPaise)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <Link
                    to={`/people/${person._id}`}
                    className="inline-flex items-center gap-1 text-xs font-bold text-slate-600 hover:text-slate-900"
                  >
                    Ledger & Share <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => setSettleTarget(person)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold cursor-pointer"
                  >
                    <HandCoins className="w-3.5 h-3.5" /> Settle Up
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <PersonFormModal
        open={personModalOpen}
        onClose={() => {
          setPersonModalOpen(false);
          setEditingPerson(null);
        }}
        initialPerson={editingPerson}
        onSaved={loadPeople}
      />

      <SettleUpModal
        open={Boolean(settleTarget)}
        onClose={() => setSettleTarget(null)}
        person={settleTarget}
        pendingPaise={settleTarget?.netPendingPaise || 0}
        onSettled={loadPeople}
      />
    </div>
  );
}

