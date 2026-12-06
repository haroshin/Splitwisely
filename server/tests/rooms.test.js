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

describe('Shared Rooms (Hostel / Flat / Villa) Multi-User Integration', () => {
  let arjun;
  let priya;
  let kiran;
  let roomId;
  let inviteCode;
  let groceryBillId;
  let groceryItems;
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

  it('creates a room with invite code + passcode and enforces join credentials', async () => {
    const createRes = await apiFetch('/rooms', {
      method: 'POST',
      token: arjun.token,
      body: { name: 'Villa 4B', roomType: 'VILLA', passcode: '4455', description: 'Shared flat' },
    });
    assert.equal(createRes.status, 201);
    roomId = createRes.data.room._id;
    inviteCode = createRes.data.room.inviteCode;
    assert.ok(inviteCode.startsWith('VILA-'));

    // Non-member cannot view room
    const blocked = await apiFetch(`/rooms/${roomId}`, { token: priya.token });
    assert.equal(blocked.status, 403);

    // Wrong passcode rejected
    const badPass = await apiFetch('/rooms/join', {
      method: 'POST',
      token: priya.token,
      body: { inviteCode, passcode: '9999' },
    });
    assert.equal(badPass.status, 401);

    // Priya & Kiran join with valid credentials
    const joinP = await apiFetch('/rooms/join', {
      method: 'POST',
      token: priya.token,
      body: { inviteCode: inviteCode.toLowerCase(), passcode: '4455' },
    });
    assert.equal(joinP.status, 200);
    assert.equal(joinP.data.room.members.length, 2);

    const joinK = await apiFetch('/rooms/join', {
      method: 'POST',
      token: kiran.token,
      body: { inviteCode, passcode: '4455' },
    });
    assert.equal(joinK.status, 200);
    assert.equal(joinK.data.room.members.length, 3);
  });

  it('allows collaborative partial splitting and syncs each member share into their personal Expenses', async () => {
    const billRes = await apiFetch(`/rooms/${roomId}/bills`, {
      method: 'POST',
      token: arjun.token,
      body: {
        title: 'Groceries',
        category: 'Vegetables & Meat',
        paidByUserId: arjun.id,
        items: [
          { name: 'Mango', totalAmountPaise: 10000 },
          { name: 'Chicken', totalAmountPaise: 20000 },
          { name: 'Tomato', totalAmountPaise: 3000 },
        ],
      },
    });
    assert.equal(billRes.status, 201);
    groceryBillId = billRes.data.bill._id;
    groceryItems = billRes.data.bill.items;

    // Priya (collaborative member) records partial split of ₹150 equally among all 3 (₹50 each)
    const splitRes = await apiFetch(`/rooms/${roomId}/bills/${groceryBillId}/splits`, {
      method: 'POST',
      token: priya.token,
      body: {
        label: 'Day 1 Lunch',
        sessionDate: '2026-12-06T12:00:00',
        splitMode: 'EQUAL',
        participantKeys: [arjun.id, priya.id, kiran.id],
        itemUsages: [
          { billItemId: groceryItems[0]._id, amountPaise: 3000 },
          { billItemId: groceryItems[1]._id, amountPaise: 10000 },
          { billItemId: groceryItems[2]._id, amountPaise: 2000 },
        ],
      },
    });
    assert.equal(splitRes.status, 201);
    split1Id = splitRes.data.session._id;
    assert.equal(splitRes.data.bill.status, 'OPEN');
    assert.equal(splitRes.data.bill.remainingAmountPaise, 18000);

    // Every member's personal Analytics dashboard should now reflect their ₹50 share!
    for (const member of [arjun, priya, kiran]) {
      const dash = await apiFetch('/analytics/summary?period=daily&date=2026-12-06', {
        token: member.token,
      });
      assert.equal(dash.status, 200);
      assert.equal(dash.data.kpis.myExpensesPaise, 5000);
      assert.equal(dash.data.kpis.splitShareExpensesPaise, 5000);
    }
  });

  it('computes simplified "Who Pays Whom" transfers across multiple payers and updates on settlement', async () => {
    // Kiran pays ₹90 for Dinner, split equally (₹30 each)
    const dinnerBill = await apiFetch(`/rooms/${roomId}/bills`, {
      method: 'POST',
      token: kiran.token,
      body: {
        title: 'Dinner',
        category: 'Food & Dining',
        paidByUserId: kiran.id,
        items: [{ name: 'Biryani', totalAmountPaise: 9000 }],
      },
    });
    const dinnerItemId = dinnerBill.data.bill.items[0]._id;

    await apiFetch(`/rooms/${roomId}/bills/${dinnerBill.data.bill._id}/splits`, {
      method: 'POST',
      token: kiran.token,
      body: {
        label: 'Night Dinner',
        sessionDate: '2026-12-06T20:00:00',
        splitMode: 'EQUAL',
        participantKeys: [arjun.id, priya.id, kiran.id],
        itemUsages: [{ billItemId: dinnerItemId, amountPaise: 9000 }],
      },
    });

    // Net balances:
    // Arjun: paid 150, consumed 50+30=80 -> +70 (+7000)
    // Priya: paid 0, consumed 50+30=80 -> -80 (-8000)
    // Kiran: paid 90, consumed 50+30=80 -> +10 (+1000)
    // Simplified transfers: Priya -> Arjun ₹70, Priya -> Kiran ₹10
    const detail = await apiFetch(`/rooms/${roomId}`, { token: priya.token });
    assert.equal(detail.status, 200);
    assert.equal(detail.data.suggestedTransfers.length, 2);

    const toArjun = detail.data.suggestedTransfers.find((t) => t.toUserId === arjun.id);
    const toKiran = detail.data.suggestedTransfers.find((t) => t.toUserId === kiran.id);
    assert.equal(toArjun.fromUserId, priya.id);
    assert.equal(toArjun.amountPaise, 7000);
    assert.equal(toKiran.fromUserId, priya.id);
    assert.equal(toKiran.amountPaise, 1000);
    assert.ok(detail.data.shareSummaryText.includes('Priya pays Arjun: ₹70.00'));

    // Debtor (Priya) must NOT be allowed to mark her own debt to Arjun as paid
    const blockedSettle = await apiFetch(`/rooms/${roomId}/settlements`, {
      method: 'POST',
      token: priya.token,
      body: {
        fromUserId: priya.id,
        toUserId: arjun.id,
        amountPaise: 7000,
        paymentMethod: 'UPI',
      },
    });
    assert.equal(blockedSettle.status, 403);

    // Receiver (Arjun, who paid the original bill and receives ₹70) confirms receipt
    const stRes = await apiFetch(`/rooms/${roomId}/settlements`, {
      method: 'POST',
      token: arjun.token,
      body: {
        fromUserId: priya.id,
        toUserId: arjun.id,
        amountPaise: 7000,
        paymentMethod: 'UPI',
      },
    });
    assert.equal(stRes.status, 201);

    // Non-receiver (Priya) cannot delete Arjun's confirmed settlement
    const blockedDelSt = await apiFetch(
      `/rooms/${roomId}/settlements/${stRes.data.settlement._id}`,
      { method: 'DELETE', token: priya.token }
    );
    assert.equal(blockedDelSt.status, 403);

    const afterSettle = await apiFetch(`/rooms/${roomId}`, { token: arjun.token });
    assert.equal(afterSettle.data.suggestedTransfers.length, 1);
    assert.equal(afterSettle.data.suggestedTransfers[0].toUserId, kiran.id);
    assert.equal(afterSettle.data.suggestedTransfers[0].amountPaise, 1000);
  });

  it('enforces admin-only room deletion and cleanly undoes a room split', async () => {
    // Non-admin Priya cannot delete the room
    const forbiddenDel = await apiFetch(`/rooms/${roomId}`, {
      method: 'DELETE',
      token: priya.token,
    });
    assert.equal(forbiddenDel.status, 403);

    // Undo split 1 -> removes synced ₹50 expenses for all 3 members & restores bill
    const undo = await apiFetch(`/rooms/${roomId}/bills/${groceryBillId}/splits/${split1Id}`, {
      method: 'DELETE',
      token: arjun.token,
    });
    assert.equal(undo.status, 200);
    assert.equal(undo.data.bill.remainingAmountPaise, 33000);

    // Arjun's daily expense on Dec 6 should drop from ₹80 (50+30) to ₹30 (3000 paise)
    const arjunDash = await apiFetch('/analytics/summary?period=daily&date=2026-12-06', {
      token: arjun.token,
    });
    assert.equal(arjunDash.data.kpis.myExpensesPaise, 3000);
  });
});

