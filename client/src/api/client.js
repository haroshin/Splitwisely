import axios from 'axios';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

export function getErrorMessage(err, fallback = 'Something went wrong') {
  return err?.response?.data?.message || err?.message || fallback;
}

// Auth
export const authApi = {
  me: () => api.get('/auth/me').then((r) => r.data),
  register: (payload) => api.post('/auth/register', payload).then((r) => r.data),
  login: (payload) => api.post('/auth/login', payload).then((r) => r.data),
  google: (credential) => api.post('/auth/google', { credential }).then((r) => r.data),
  logout: () => api.post('/auth/logout').then((r) => r.data),
  updateProfile: (payload) => api.patch('/auth/me', payload).then((r) => r.data),
};

// Analytics
export const analyticsApi = {
  summary: (period, date) =>
    api.get('/analytics/summary', { params: { period, date } }).then((r) => r.data),
};

// Expenses
export const expensesApi = {
  list: (params) => api.get('/expenses', { params }).then((r) => r.data),
  create: (payload) => api.post('/expenses', payload).then((r) => r.data),
  update: (id, payload) => api.patch(`/expenses/${id}`, payload).then((r) => r.data),
  remove: (id) => api.delete(`/expenses/${id}`).then((r) => r.data),
};

// Bills & Splits
export const billsApi = {
  scanReceipt: (payload) => api.post('/bills/scan', payload).then((r) => r.data),
  list: (params) => api.get('/bills', { params }).then((r) => r.data),
  create: (payload) => api.post('/bills', payload).then((r) => r.data),
  detail: (id) => api.get(`/bills/${id}`).then((r) => r.data),
  update: (id, payload) => api.patch(`/bills/${id}`, payload).then((r) => r.data),
  updateItem: (billId, itemId, payload) =>
    api.patch(`/bills/${billId}/items/${itemId}`, payload).then((r) => r.data),
  deleteItem: (billId, itemId) =>
    api.delete(`/bills/${billId}/items/${itemId}`).then((r) => r.data),
  close: (id, payload) => api.post(`/bills/${id}/close`, payload).then((r) => r.data),
  remove: (id) => api.delete(`/bills/${id}`).then((r) => r.data),
  createSplit: (billId, payload) =>
    api.post(`/bills/${billId}/splits`, payload).then((r) => r.data),
  updateSplit: (billId, sessionId, payload) =>
    api.patch(`/bills/${billId}/splits/${sessionId}`, payload).then((r) => r.data),
  undoSplit: (billId, sessionId) =>
    api.delete(`/bills/${billId}/splits/${sessionId}`).then((r) => r.data),
};

// People & Settlements
export const peopleApi = {
  list: (params) => api.get('/people', { params }).then((r) => r.data),
  create: (payload) => api.post('/people', payload).then((r) => r.data),
  update: (id, payload) => api.patch(`/people/${id}`, payload).then((r) => r.data),
  remove: (id) => api.delete(`/people/${id}`).then((r) => r.data),
  ledger: (id) => api.get(`/people/${id}/ledger`).then((r) => r.data),
  settle: (personId, payload) =>
    api.post(`/people/${personId}/settlements`, payload).then((r) => r.data),
  updateSettlement: (settlementId, payload) =>
    api.patch(`/settlements/${settlementId}`, payload).then((r) => r.data),
  deleteSettlement: (settlementId) =>
    api.delete(`/settlements/${settlementId}`).then((r) => r.data),
};

// Shared Rooms (Hostel / Flat / Villa)
export const roomsApi = {
  list: () => api.get('/rooms').then((r) => r.data),
  create: (payload) => api.post('/rooms', payload).then((r) => r.data),
  join: (payload) => api.post('/rooms/join', payload).then((r) => r.data),
  detail: (roomId) => api.get(`/rooms/${roomId}`).then((r) => r.data),
  update: (roomId, payload) => api.patch(`/rooms/${roomId}`, payload).then((r) => r.data),
  remove: (roomId) => api.delete(`/rooms/${roomId}`).then((r) => r.data),
  leave: (roomId) => api.post(`/rooms/${roomId}/leave`).then((r) => r.data),
  removeMember: (roomId, memberId) =>
    api.delete(`/rooms/${roomId}/members/${memberId}`).then((r) => r.data),

  createBill: (roomId, payload) =>
    api.post(`/rooms/${roomId}/bills`, payload).then((r) => r.data),
  billDetail: (roomId, billId) =>
    api.get(`/rooms/${roomId}/bills/${billId}`).then((r) => r.data),
  updateBill: (roomId, billId, payload) =>
    api.patch(`/rooms/${roomId}/bills/${billId}`, payload).then((r) => r.data),
  updateBillItem: (roomId, billId, itemId, payload) =>
    api.patch(`/rooms/${roomId}/bills/${billId}/items/${itemId}`, payload).then((r) => r.data),
  deleteBillItem: (roomId, billId, itemId) =>
    api.delete(`/rooms/${roomId}/bills/${billId}/items/${itemId}`).then((r) => r.data),
  closeBill: (roomId, billId, payload) =>
    api.post(`/rooms/${roomId}/bills/${billId}/close`, payload).then((r) => r.data),
  deleteBill: (roomId, billId) =>
    api.delete(`/rooms/${roomId}/bills/${billId}`).then((r) => r.data),

  createSplit: (roomId, billId, payload) =>
    api.post(`/rooms/${roomId}/bills/${billId}/splits`, payload).then((r) => r.data),
  updateSplit: (roomId, billId, sessionId, payload) =>
    api.patch(`/rooms/${roomId}/bills/${billId}/splits/${sessionId}`, payload).then((r) => r.data),
  undoSplit: (roomId, billId, sessionId) =>
    api.delete(`/rooms/${roomId}/bills/${billId}/splits/${sessionId}`).then((r) => r.data),

  createSettlement: (roomId, payload) =>
    api.post(`/rooms/${roomId}/settlements`, payload).then((r) => r.data),
  updateSettlement: (roomId, settlementId, payload) =>
    api.patch(`/rooms/${roomId}/settlements/${settlementId}`, payload).then((r) => r.data),
  deleteSettlement: (roomId, settlementId) =>
    api.delete(`/rooms/${roomId}/settlements/${settlementId}`).then((r) => r.data),
};

