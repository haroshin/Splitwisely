import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { connectDB } from '../src/config/db.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/splitwisely_test_suite';

let server;
let baseUrl;

async function apiFetch(path, { method = 'GET', token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

describe('Splitwisely End-to-End API Integration', () => {
  let tokenA;
  let tokenB;
  let raviId;
  let samId;
  let billId;
  let mangoItemId;
  let chickenItemId;
  let tomatoItemId;
  let session2Id;

  before(async () => {
    await connectDB(TEST_DB_URI);
    await mongoose.connection.dropDatabase();

    const app = createApp();
    await new Promise((resolve) => {
      server = app.listen(0, () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}/api`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  it('registers users and isolates accounts properly', async () => {
    const regA = await apiFetch('/auth/register', {
      method: 'POST',
      body: { name: 'Arjun', email: 'arjun@example.com', password: 'password123' },
    });
    assert.equal(regA.status, 201);
    assert.equal(regA.data.user.email, 'arjun@example.com');
    tokenA = regA.data.token;

    const regB = await apiFetch('/auth/register', {
      method: 'POST',
      body: { name: 'Priya', email: 'priya@example.com', password: 'password123' },
    });
    assert.equal(regB.status, 201);
    tokenB = regB.data.token;

    const me = await apiFetch('/auth/me', { token: tokenA });
    assert.equal(me.status, 200);
    assert.equal(me.data.user.name, 'Arjun');
  });

  it('adds people and creates the Mango ₹100 + Chicken ₹200 + Tomato ₹30 bill', async () => {
    const p1 = await apiFetch('/people', {
      method: 'POST',
      token: tokenA,
      body: { name: 'Ravi' },
    });
    assert.equal(p1.status, 201);
    raviId = p1.data.person._id;

    const p2 = await apiFetch('/people', {
      method: 'POST',
      token: tokenA,
      body: { name: 'Sam', notes: 'Vegetarian' },
    });
    assert.equal(p2.status, 201);
    samId = p2.data.person._id;

    const billRes = await apiFetch('/bills', {
      method: 'POST',
      token: tokenA,
      body: {
        title: 'Vegetables & Meat',
        category: 'Vegetables & Meat',
        purchaseDate: '2026-12-05T10:00:00',
        items: [
          { name: 'Mango', totalAmountPaise: 10000 },
          { name: 'Chicken', totalAmountPaise: 20000 },
          { name: 'Tomato', totalAmountPaise: 3000 },
        ],
      },
    });
    assert.equal(billRes.status, 201);
    const bill = billRes.data.bill;
    billId = bill._id;
    assert.equal(bill.totalAmountPaise, 33000);
    assert.equal(bill.remainingAmountPaise, 33000);
    assert.equal(bill.status, 'OPEN');

    mangoItemId = bill.items.find((i) => i.name === 'Mango')._id;
    chickenItemId = bill.items.find((i) => i.name === 'Chicken')._id;
    tomatoItemId = bill.items.find((i) => i.name === 'Tomato')._id;

    // Tenant isolation check: User B must get 404 on User A's bill
    const forbidden = await apiFetch(`/bills/${billId}`, { token: tokenB });
    assert.equal(forbidden.status, 404);
  });

  it('splits partial portion (Mango ₹30 + Chicken ₹100 + Tomato ₹20 = ₹150) equally & keeps bill OPEN', async () => {
    const split1 = await apiFetch(`/bills/${billId}/splits`, {
      method: 'POST',
      token: tokenA,
      body: {
        label: 'Day 1 Lunch',
        sessionDate: '2026-12-05T13:00:00',
        splitMode: 'EQUAL',
        participantKeys: ['SELF', raviId, samId],
        itemUsages: [
          { billItemId: mangoItemId, amountPaise: 3000 },
          { billItemId: chickenItemId, amountPaise: 10000 },
          { billItemId: tomatoItemId, amountPaise: 2000 },
        ],
      },
    });
    assert.equal(split1.status, 201);
    assert.equal(split1.data.session.totalAmountPaise, 15000);
    assert.equal(split1.data.bill.status, 'OPEN');
    assert.equal(split1.data.bill.usedAmountPaise, 15000);
    assert.equal(split1.data.bill.remainingAmountPaise, 18000);

    // Check allocations: ₹50 (5000 paise) each
    const allocs = split1.data.session.allocations;
    assert.equal(allocs.length, 3);
    for (const a of allocs) {
      assert.equal(a.shareAmountPaise, 5000);
    }

    // Check synced self-share expense
    assert.equal(split1.data.syncedExpense.amountPaise, 5000);
    assert.equal(split1.data.syncedExpense.sourceType, 'SPLIT_SHARE');

    // Guard check: attempting to use ₹80 of Mango (only ₹70 left) must fail with 400
    const overUse = await apiFetch(`/bills/${billId}/splits`, {
      method: 'POST',
      token: tokenA,
      body: {
        splitMode: 'EQUAL',
        participantKeys: ['SELF'],
        itemUsages: [{ billItemId: mangoItemId, amountPaise: 8000 }],
      },
    });
    assert.equal(overUse.status, 400);
  });

  it('handles PER_ITEM split for remaining ₹180 (Sam skips Chicken) & auto-completes bill', async () => {
    const split2 = await apiFetch(`/bills/${billId}/splits`, {
      method: 'POST',
      token: tokenA,
      body: {
        label: 'Day 2 Dinner',
        sessionDate: '2026-12-06T20:00:00',
        splitMode: 'PER_ITEM',
        participantKeys: ['SELF', raviId, samId],
        itemUsages: [
          { billItemId: mangoItemId, amountPaise: 7000, participantKeys: ['SELF', raviId, samId] },
          { billItemId: chickenItemId, amountPaise: 10000, participantKeys: ['SELF', raviId] },
          { billItemId: tomatoItemId, amountPaise: 1000, participantKeys: ['SELF', raviId, samId] },
        ],
      },
    });
    assert.equal(split2.status, 201);
    session2Id = split2.data.session._id;
    assert.equal(split2.data.bill.remainingAmountPaise, 0);
    assert.equal(split2.data.bill.status, 'COMPLETED');

    // Verify exact sum of allocations equals 18000 paise (zero rounding drift!)
    const totalAllocated = split2.data.session.allocations.reduce(
      (s, a) => s + a.shareAmountPaise,
      0
    );
    assert.equal(totalAllocated, 18000);

    // Sam should NOT pay for Chicken (10000), only 1/3 of Mango (7000) + 1/3 of Tomato (1000)
    const samAlloc = split2.data.session.allocations.find(
      (a) => a.personId && a.personId.toString() === samId
    );
    assert.ok(samAlloc.shareAmountPaise >= 2666 && samAlloc.shareAmountPaise <= 2668);
  });

  it('tracks Daily / Weekly / Monthly / Yearly analytics & settlements accurately', async () => {
    // Add a ₹80 personal expense on Dec 5
    const exp = await apiFetch('/expenses', {
      method: 'POST',
      token: tokenA,
      body: {
        title: 'Auto Fare',
        category: 'Transport',
        amountPaise: 8000,
        expenseDate: '2026-12-05T09:00:00',
      },
    });
    assert.equal(exp.status, 201);

    // Daily summary for Dec 5: ₹80 personal + ₹50 Day 1 split share = ₹130 (13000 paise)
    const daily = await apiFetch('/analytics/summary?period=daily&date=2026-12-05', {
      token: tokenA,
    });
    assert.equal(daily.status, 200);
    assert.equal(daily.data.kpis.personalExpensesPaise, 8000);
    assert.equal(daily.data.kpis.splitShareExpensesPaise, 5000);
    assert.equal(daily.data.kpis.myExpensesPaise, 13000);

    // Monthly & Yearly should both include Dec 5 + Dec 6
    const monthly = await apiFetch('/analytics/summary?period=monthly&date=2026-12-05', {
      token: tokenA,
    });
    assert.equal(monthly.status, 200);
    assert.ok(monthly.data.kpis.myExpensesPaise > 13000);

    const yearly = await apiFetch('/analytics/summary?period=yearly&date=2026-12-05', {
      token: tokenA,
    });
    assert.equal(yearly.status, 200);
    assert.equal(yearly.data.kpis.myExpensesPaise, monthly.data.kpis.myExpensesPaise);

    // Record ₹50 settlement from Ravi
    const settle = await apiFetch(`/people/${raviId}/settlements`, {
      method: 'POST',
      token: tokenA,
      body: { amountPaise: 5000, paymentMethod: 'UPI', notes: 'GPay' },
    });
    assert.equal(settle.status, 201);

    const ledger = await apiFetch(`/people/${raviId}/ledger`, { token: tokenA });
    assert.equal(ledger.status, 200);
    assert.equal(ledger.data.summary.totalSettledPaise, 5000);
    assert.equal(
      ledger.data.summary.netPendingPaise,
      ledger.data.summary.totalOwedPaise - 5000
    );
    assert.ok(ledger.data.shareSummaryText.includes('Splitwisely Summary for Ravi'));
  });

  it('undoes a split session, restores remaining item amounts, and reopens the bill', async () => {
    const undo = await apiFetch(`/bills/${billId}/splits/${session2Id}`, {
      method: 'DELETE',
      token: tokenA,
    });
    assert.equal(undo.status, 200);
    assert.equal(undo.data.bill.status, 'OPEN');
    assert.equal(undo.data.bill.remainingAmountPaise, 18000);
    assert.equal(undo.data.bill.usedAmountPaise, 15000);
  });

  it('supports editing bill items, deleting unused items, editing split sessions, editing settlements, and deleting people', async () => {
    // 1. Edit Mango from ₹100 to ₹120 (used is ₹30 -> remaining becomes ₹90)
    const editMango = await apiFetch(`/bills/${billId}/items/${mangoItemId}`, {
      method: 'PATCH',
      token: tokenA,
      body: { name: 'Alphonso Mango', totalAmountPaise: 12000 },
    });
    assert.equal(editMango.status, 200);
    const updatedMango = editMango.data.bill.items.find((i) => i._id === mangoItemId);
    assert.equal(updatedMango.name, 'Alphonso Mango');
    assert.equal(updatedMango.remainingAmountPaise, 9000);

    // 2. Reject reducing Mango below already-split ₹30
    const badReduce = await apiFetch(`/bills/${billId}/items/${mangoItemId}`, {
      method: 'PATCH',
      token: tokenA,
      body: { totalAmountPaise: 2000 },
    });
    assert.equal(badReduce.status, 400);

    // 3. Add an unused item and delete it
    const addRes = await apiFetch(`/bills/${billId}`, {
      method: 'PATCH',
      token: tokenA,
      body: { addItems: [{ name: 'Coriander', totalAmountPaise: 1000 }] },
    });
    assert.equal(addRes.status, 200);
    const corianderId = addRes.data.bill.items.find((i) => i.name === 'Coriander')._id;

    const delItem = await apiFetch(`/bills/${billId}/items/${corianderId}`, {
      method: 'DELETE',
      token: tokenA,
    });
    assert.equal(delItem.status, 200);
    assert.equal(delItem.data.bill.items.some((i) => i._id === corianderId), false);

    // 4. Edit Split Session #1 (change Mango used from ₹30 -> ₹60)
    const detail = await apiFetch(`/bills/${billId}`, { token: tokenA });
    const session1 = detail.data.sessions[0];
    const editSplit = await apiFetch(`/bills/${billId}/splits/${session1._id}`, {
      method: 'PATCH',
      token: tokenA,
      body: {
        label: 'Day 1 Lunch (Updated)',
        splitMode: 'EQUAL',
        participantKeys: ['SELF', raviId, samId],
        itemUsages: [
          { billItemId: mangoItemId, amountPaise: 6000 },
          { billItemId: chickenItemId, amountPaise: 10000 },
          { billItemId: tomatoItemId, amountPaise: 2000 },
        ],
      },
    });
    assert.equal(editSplit.status, 200);
    assert.equal(editSplit.data.session.totalAmountPaise, 18000);
    assert.equal(editSplit.data.bill.usedAmountPaise, 18000);

    // 5. Edit settlement & delete person cleanly
    const ledgerBefore = await apiFetch(`/people/${raviId}/ledger`, { token: tokenA });
    const settlementId = ledgerBefore.data.settlements[0]._id;
    const editSt = await apiFetch(`/settlements/${settlementId}`, {
      method: 'PATCH',
      token: tokenA,
      body: { amountPaise: 6000, paymentMethod: 'CASH' },
    });
    assert.equal(editSt.status, 200);
    assert.equal(editSt.data.settlement.amountPaise, 6000);

    const delPerson = await apiFetch(`/people/${samId}`, {
      method: 'DELETE',
      token: tokenA,
    });
    assert.equal(delPerson.status, 200);
  });
});

