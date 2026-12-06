import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import {
  register,
  login,
  googleLogin,
  logout,
  getMe,
  updateProfile,
  registerSchema,
  loginSchema,
  googleAuthSchema,
  updateProfileSchema,
} from '../controllers/authController.js';
import { getSummary } from '../controllers/analyticsController.js';
import {
  listExpenses,
  createExpense,
  updateExpense,
  deleteExpense,
  createExpenseSchema,
  updateExpenseSchema,
} from '../controllers/expenseController.js';
import {
  listBills,
  createBill,
  getBillDetail,
  updateBill,
  updateBillItem,
  deleteBillItem,
  closeBill,
  deleteBill,
  createBillSchema,
  updateBillSchema,
  updateBillItemSchema,
  closeBillSchema,
} from '../controllers/billController.js';
import {
  createSplitSession,
  updateSplitSession,
  deleteSplitSession,
  createSplitSessionSchema,
} from '../controllers/splitController.js';
import { scanReceipt, scanReceiptSchema } from '../controllers/receiptController.js';
import {
  listPeople,
  createPerson,
  updatePerson,
  deletePerson,
  getPersonLedger,
  createPersonSchema,
  updatePersonSchema,
} from '../controllers/personController.js';
import {
  createSettlement,
  updateSettlement,
  deleteSettlement,
  createSettlementSchema,
  updateSettlementSchema,
} from '../controllers/settlementController.js';
import {
  listRooms,
  createRoom,
  joinRoom,
  getRoomDetail,
  updateRoom,
  deleteRoom,
  leaveRoom,
  removeRoomMember,
  createRoomBill,
  getRoomBillDetail,
  updateRoomBill,
  updateRoomBillItem,
  deleteRoomBillItem,
  closeRoomBill,
  deleteRoomBill,
  createRoomSplit,
  updateRoomSplit,
  deleteRoomSplit,
  createRoomSettlement,
  updateRoomSettlement,
  deleteRoomSettlement,
  createRoomSchema,
  joinRoomSchema,
  updateRoomSchema,
  createRoomBillSchema,
  updateRoomBillSchema,
  updateRoomBillItemSchema,
  closeRoomBillSchema,
  roomSplitSchema,
  createRoomSettlementSchema,
  updateRoomSettlementSchema,
} from '../controllers/roomController.js';

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many authentication attempts, please try again shortly.' },
});

router.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'splitwisely-api' });
});

// Auth
router.post('/auth/register', authLimiter, validateBody(registerSchema), register);
router.post('/auth/login', authLimiter, validateBody(loginSchema), login);
router.post('/auth/google', authLimiter, validateBody(googleAuthSchema), googleLogin);
router.post('/auth/logout', logout);
router.get('/auth/me', requireAuth, getMe);
router.patch('/auth/me', requireAuth, validateBody(updateProfileSchema), updateProfile);

// Protected routes below
router.use(requireAuth);

// Analytics
router.get('/analytics/summary', getSummary);

// Expenses
router.get('/expenses', listExpenses);
router.post('/expenses', validateBody(createExpenseSchema), createExpense);
router.patch('/expenses/:id', validateBody(updateExpenseSchema), updateExpense);
router.delete('/expenses/:id', deleteExpense);

// Bills & Incremental Splits
router.post('/bills/scan', validateBody(scanReceiptSchema), scanReceipt);
router.get('/bills', listBills);
router.post('/bills', validateBody(createBillSchema), createBill);
router.get('/bills/:id', getBillDetail);
router.patch('/bills/:id', validateBody(updateBillSchema), updateBill);
router.patch('/bills/:id/items/:itemId', validateBody(updateBillItemSchema), updateBillItem);
router.delete('/bills/:id/items/:itemId', deleteBillItem);
router.post('/bills/:id/close', validateBody(closeBillSchema), closeBill);
router.delete('/bills/:id', deleteBill);

router.post('/bills/:id/splits', validateBody(createSplitSessionSchema), createSplitSession);
router.patch('/bills/:id/splits/:sessionId', validateBody(createSplitSessionSchema), updateSplitSession);
router.delete('/bills/:id/splits/:sessionId', deleteSplitSession);

// People & Settlements
router.get('/people', listPeople);
router.post('/people', validateBody(createPersonSchema), createPerson);
router.patch('/people/:id', validateBody(updatePersonSchema), updatePerson);
router.delete('/people/:id', deletePerson);
router.get('/people/:id/ledger', getPersonLedger);
router.post('/people/:id/settlements', validateBody(createSettlementSchema), createSettlement);
router.patch('/settlements/:id', validateBody(updateSettlementSchema), updateSettlement);
router.delete('/settlements/:id', deleteSettlement);

// Shared Rooms (Hostel / Flat / Villa)
router.get('/rooms', listRooms);
router.post('/rooms', validateBody(createRoomSchema), createRoom);
router.post('/rooms/join', validateBody(joinRoomSchema), joinRoom);
router.get('/rooms/:roomId', getRoomDetail);
router.patch('/rooms/:roomId', validateBody(updateRoomSchema), updateRoom);
router.delete('/rooms/:roomId', deleteRoom);
router.post('/rooms/:roomId/leave', leaveRoom);
router.delete('/rooms/:roomId/members/:memberId', removeRoomMember);

router.post('/rooms/:roomId/bills', validateBody(createRoomBillSchema), createRoomBill);
router.get('/rooms/:roomId/bills/:billId', getRoomBillDetail);
router.patch('/rooms/:roomId/bills/:billId', validateBody(updateRoomBillSchema), updateRoomBill);
router.patch('/rooms/:roomId/bills/:billId/items/:itemId', validateBody(updateRoomBillItemSchema), updateRoomBillItem);
router.delete('/rooms/:roomId/bills/:billId/items/:itemId', deleteRoomBillItem);
router.post('/rooms/:roomId/bills/:billId/close', validateBody(closeRoomBillSchema), closeRoomBill);
router.delete('/rooms/:roomId/bills/:billId', deleteRoomBill);

router.post('/rooms/:roomId/bills/:billId/splits', validateBody(roomSplitSchema), createRoomSplit);
router.patch('/rooms/:roomId/bills/:billId/splits/:sessionId', validateBody(roomSplitSchema), updateRoomSplit);
router.delete('/rooms/:roomId/bills/:billId/splits/:sessionId', deleteRoomSplit);

router.post('/rooms/:roomId/settlements', validateBody(createRoomSettlementSchema), createRoomSettlement);
router.patch('/rooms/:roomId/settlements/:settlementId', validateBody(updateRoomSettlementSchema), updateRoomSettlement);
router.delete('/rooms/:roomId/settlements/:settlementId', deleteRoomSettlement);

export default router;

