import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { connectDB } from '../src/config/db.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/splitwisely_rooms_test';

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

describe('Shared Rooms — Personal Pairwise Balances (Owed to Me / I Need to Pay)', () => {
  let arjun;
  let priya;
  let kiran;
  let roomId;
  let inviteCode;
  let arjunBillId;
  let arjunItems;
  let split1Id;

  before(async () => {
    await connectDB(TEST_DB_URI);
    await mongoose.connection.dropDatabase();

    const app = createApp();
    await new Promise((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}/api`;
        resolve();
      });
    });

    const r1 = await apiFetch('/auth/register', {
      method: 'POST',
      body: { name: 'Arjun', email: 'arjun.room@example.com', password: 'password123' },
    });
    arjun = { token: r1.data.token, id: r1.data.user.id };

    const r2 = await apiFetch('/auth/register', {
      method: 'POST',
      body: { name: 'Priya', email: 'priya.room@example.com', password: 'password123' },
    });
    priya = { token: r2.data.token, id: r2.data.user.id };

    const r3 = await apiFetch('/auth/register', {
      method: 'POST',
      body: { name: 'Kiran', email: 'kiran.room@example.com', password: 'password123' },
    });
    kiran = { token: r3.data.token, id: r3.data.user.id };
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  it('creates a room with invite code + passcode and lets roommates join', async () => {
    const createRes = await apiFetch('/rooms', {
      method: 'POST',
      token: arjun.token,
      body: { name: 'Villa 4B', roomType: 'VILLA', passcode: '4455', description: 'Shared flat' },
    });
    assert.equal(createRes.status, 201);
    roomId = createRes.data.room._id;
    inviteCode = createRes.data.room.inviteCode;

    // Non-member blocked
    const blocked = await apiFetch(`/rooms/${roomId}`, { token: priya.token });
    assert.equal(blocked.status, 403);

    // Wrong passcode rejected
    const badPass = await apiFetch('/rooms/join', {
      method: 'POST',
      token: priya.token,
      body: { inviteCode, passcode: '9999' },
    });
    assert.equal(badPass.status, 401);

    // Priya & Kiran join
    assert.equal(
      (
        await apiFetch('/rooms/join', {
          method: 'POST',
          token: priya.token,
          body: { inviteCode: inviteCode.toLowerCase(), passcode: '4455' },
        })
      ).status,
      200
    );
    assert.equal(
      (
        await apiFetch('/rooms/join', {
          method: 'POST',
          token: kiran.token,
          body: { inviteCode, passcode: '4455' },
        })
      ).status,
      200
    );
  });

  it('links roommates inside normal Bills & Splitter and shows ONLY personal pairwise balances in the Room', async () => {
    // Arjun creates a normal personal grocery bill
    const billRes = await apiFetch('/bills', {
      method: 'POST',
      token: arjun.token,
      body: {
        title: 'Groceries',
        category: 'Vegetables & Meat',
        items: [
          { name: 'Mango', totalAmountPaise: 10000 },
          { name: 'Chicken', totalAmountPaise: 20000 },
          { name: 'Tomato', totalAmountPaise: 3000 },
        ],
      },
    });
    assert.equal(billRes.status, 201);
    arjunBillId = billRes.data.bill._id;
    arjunItems = billRes.data.bill.items;

    // Arjun splits ₹150 equally among SELF + Priya (Villa 4B) + Kiran (Villa 4B) -> ₹50 each
    const splitRes = await apiFetch(`/bills/${arjunBillId}/splits`, {
      method: 'POST',
      token: arjun.token,
      body: {
        label: 'Day 1 Lunch',
        sessionDate: '2026-12-06T12:00:00',
        splitMode: 'EQUAL',
        participantKeys: ['SELF', `ROOM:${roomId}:${priya.id}`, `ROOM:${roomId}:${kiran.id}`],
        itemUsages: [
          { billItemId: arjunItems[0]._id, amountPaise: 3000 },
          { billItemId: arjunItems[1]._id, amountPaise: 10000 },
          { billItemId: arjunItems[2]._id, amountPaise: 2000 },
        ],
      },
    });
    assert.equal(splitRes.status, 201);
    split1Id = splitRes.data.session._id;

    // Every member's personal Analytics dashboard reflects their ₹50 share!
    for (const member of [arjun, priya, kiran]) {
      const dash = await apiFetch('/analytics/summary?period=daily&date=2026-12-06', {
        token: member.token,
      });
      assert.equal(dash.status, 200);
      assert.equal(dash.data.kpis.myExpensesPaise, 5000);
    }

    // Arjun's Room view: Priya owes ₹50 & Kiran owes ₹50, Arjun owes ₹0
    const arjunRoom = await apiFetch(`/rooms/${roomId}`, { token: arjun.token });
    assert.equal(arjunRoom.status, 200);
    assert.equal(arjunRoom.data.totals.totalOwedToMePaise, 10000);
    assert.equal(arjunRoom.data.totals.totalINeedToPayPaise, 0);
    assert.equal(arjunRoom.data.owedToMe.length, 2);
    assert.equal(arjunRoom.data.iNeedToPay.length, 0);

    // Priya's Room view: ONLY sees that Priya needs to pay Arjun ₹50 (does NOT see Kiran's debt to Arjun!)
    const priyaRoom = await apiFetch(`/rooms/${roomId}`, { token: priya.token });
    assert.equal(priyaRoom.status, 200);
    assert.equal(priyaRoom.data.totals.totalOwedToMePaise, 0);
    assert.equal(priyaRoom.data.totals.totalINeedToPayPaise, 5000);
    assert.equal(priyaRoom.data.iNeedToPay.length, 1);
    assert.equal(priyaRoom.data.iNeedToPay[0].userId, arjun.id);
    assert.equal(priyaRoom.data.iNeedToPay[0].amountPaise, 5000);
  });

  it('nets out pairwise debts automatically and restricts Mark Received to the receiver only', async () => {
    // Priya creates a ₹60 snacks bill and splits equally with Arjun (₹30 each)
    const snacksBill = await apiFetch('/bills', {
      method: 'POST',
      token: priya.token,
      body: {
        title: 'Snacks',
        category: 'Food & Dining',
        items: [{ name: 'Tea & Samosa', totalAmountPaise: 6000 }],
      },
    });
    const snacksItemId = snacksBill.data.bill.items[0]._id;

    await apiFetch(`/bills/${snacksBill.data.bill._id}/splits`, {
      method: 'POST',
      token: priya.token,
      body: {
        label: 'Evening Tea',
        sessionDate: '2026-12-06T17:00:00',
        splitMode: 'EQUAL',
        participantKeys: ['SELF', `ROOM:${roomId}:${arjun.id}`],
        itemUsages: [{ billItemId: snacksItemId, amountPaise: 6000 }],
      },
    });

    // Pairwise net between Arjun & Priya: Priya owed ₹50 - Arjun owed ₹30 = Priya now owes Arjun ₹20!
    const priyaRoom = await apiFetch(`/rooms/${roomId}`, { token: priya.token });
    assert.equal(priyaRoom.data.iNeedToPay.length, 1);
    assert.equal(priyaRoom.data.iNeedToPay[0].amountPaise, 2000);

    // Debtor (Priya) CANNOT mark her own ₹20 debt to Arjun as received -> 403
    const blocked = await apiFetch(`/rooms/${roomId}/settlements`, {
      method: 'POST',
      token: priya.token,
      body: { fromUserId: priya.id, toUserId: arjun.id, amountPaise: 2000, paymentMethod: 'UPI' },
    });
    assert.equal(blocked.status, 403);

    // Receiver (Arjun) marks ₹20 received from Priya -> 201
    const ok = await apiFetch(`/rooms/${roomId}/settlements`, {
      method: 'POST',
      token: arjun.token,
      body: { fromUserId: priya.id, toUserId: arjun.id, amountPaise: 2000, paymentMethod: 'UPI' },
    });
    assert.equal(ok.status, 201);

    // Priya now owes ₹0! Arjun still sees Kiran owes ₹50
    const priyaAfter = await apiFetch(`/rooms/${roomId}`, { token: priya.token });
    assert.equal(priyaAfter.data.iNeedToPay.length, 0);
    assert.equal(priyaAfter.data.totals.netBalancePaise, 0);

    const arjunAfter = await apiFetch(`/rooms/${roomId}`, { token: arjun.token });
    assert.equal(arjunAfter.data.owedToMe.length, 1);
    assert.equal(arjunAfter.data.owedToMe[0].userId, kiran.id);
    assert.equal(arjunAfter.data.owedToMe[0].amountPaise, 5000);
  });

  it('undoes the linked personal bill split and cleanly removes synced room balances & member expenses', async () => {
    const undo = await apiFetch(`/bills/${arjunBillId}/splits/${split1Id}`, {
      method: 'DELETE',
      token: arjun.token,
    });
    assert.equal(undo.status, 200);

    // Kiran's daily expense on Dec 6 should now be ₹0
    const kiranDash = await apiFetch('/analytics/summary?period=daily&date=2026-12-06', {
      token: kiran.token,
    });
    assert.equal(kiranDash.data.kpis.myExpensesPaise, 0);
  });

  it('links a personal contact nickname ("Suru") to a roommate account ("Sooraj") and syncs past + future splits & settlements', async () => {
    // 1. Arjun creates personal contact "Suru" & splits a ₹100 bill BEFORE linking
    const suruRes = await apiFetch('/people', {
      method: 'POST',
      token: arjun.token,
      body: { name: 'Suru' },
    });
    assert.equal(suruRes.status, 201);
    const suruId = suruRes.data.person._id;

    const bill1 = await apiFetch('/bills', {
      method: 'POST',
      token: arjun.token,
      body: {
        title: 'Fruits',
        category: 'Groceries',
        items: [{ name: 'Apples', totalAmountPaise: 10000 }],
      },
    });
    await apiFetch(`/bills/${bill1.data.bill._id}/splits`, {
      method: 'POST',
      token: arjun.token,
      body: {
        label: 'Before link',
        sessionDate: '2026-12-06T11:00:00',
        splitMode: 'EQUAL',
        participantKeys: ['SELF', suruId],
        itemUsages: [{ billItemId: bill1.data.bill.items[0]._id, amountPaise: 10000 }],
      },
    });

    // 2. Sooraj signs up with his real name "Sooraj" and joins Villa 4B
    const regSooraj = await apiFetch('/auth/register', {
      method: 'POST',
      body: { name: 'Sooraj', email: 'sooraj.room@example.com', password: 'password123' },
    });
    const sooraj = { token: regSooraj.data.token, id: regSooraj.data.user.id };

    await apiFetch('/rooms/join', {
      method: 'POST',
      token: sooraj.token,
      body: { inviteCode, passcode: '4455' },
    });

    // 3. Arjun links "Suru" -> "Sooraj" in Villa 4B
    const linkRes = await apiFetch(`/people/${suruId}`, {
      method: 'PATCH',
      token: arjun.token,
      body: { linkedRoomId: roomId, linkedUserId: sooraj.id },
    });
    assert.equal(linkRes.status, 200);
    assert.equal(linkRes.data.person.linkedMemberName, 'Sooraj');

    // 4. Retroactive sync check: Sooraj immediately sees "Pay Arjun ₹50" + ₹50 in his Expenses!
    const soorajRoom1 = await apiFetch(`/rooms/${roomId}`, { token: sooraj.token });
    assert.equal(soorajRoom1.data.iNeedToPay.length, 1);
    assert.equal(soorajRoom1.data.iNeedToPay[0].userId, arjun.id);
    assert.equal(soorajRoom1.data.iNeedToPay[0].amountPaise, 5000);

    const arjunRoom1 = await apiFetch(`/rooms/${roomId}`, { token: arjun.token });
    const soorajEntry = arjunRoom1.data.owedToMe.find((p) => p.userId === sooraj.id);
    assert.equal(soorajEntry.name, 'Sooraj');
    assert.equal(soorajEntry.nickname, 'Suru');
    assert.equal(soorajEntry.amountPaise, 5000);

    // 5. Future split using "Suru" (₹60 -> ₹30 each) auto-updates Sooraj to ₹80!
    const bill2 = await apiFetch('/bills', {
      method: 'POST',
      token: arjun.token,
      body: {
        title: 'Milk',
        category: 'Groceries',
        items: [{ name: 'Milk Pack', totalAmountPaise: 6000 }],
      },
    });
    await apiFetch(`/bills/${bill2.data.bill._id}/splits`, {
      method: 'POST',
      token: arjun.token,
      body: {
        label: 'After link',
        sessionDate: '2026-12-06T14:00:00',
        splitMode: 'EQUAL',
        participantKeys: ['SELF', suruId],
        itemUsages: [{ billItemId: bill2.data.bill.items[0]._id, amountPaise: 6000 }],
      },
    });

    const soorajRoom2 = await apiFetch(`/rooms/${roomId}`, { token: sooraj.token });
    assert.equal(soorajRoom2.data.iNeedToPay[0].amountPaise, 8000);

    // 6. Arjun marks ₹80 received in Room -> BOTH Room and Suru's personal People ledger settle to ₹0!
    const settleRoom = await apiFetch(`/rooms/${roomId}/settlements`, {
      method: 'POST',
      token: arjun.token,
      body: { fromUserId: sooraj.id, toUserId: arjun.id, amountPaise: 8000, paymentMethod: 'UPI' },
    });
    assert.equal(settleRoom.status, 201);

    const suruLedger = await apiFetch(`/people/${suruId}/ledger`, { token: arjun.token });
    assert.equal(suruLedger.data.summary.netPendingPaise, 0);
  });
});
