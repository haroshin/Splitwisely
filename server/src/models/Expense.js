import mongoose from 'mongoose';

const expenseSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
    },
    category: {
      type: String,
      trim: true,
      default: 'Other',
      maxlength: 50,
    },
    amountPaise: {
      type: Number,
      required: true,
      min: 1,
    },
    expenseDate: {
      type: Date,
      required: true,
      default: () => new Date(),
    },
    sourceType: {
      type: String,
      enum: ['PERSONAL', 'SPLIT_SHARE', 'ROOM_SPLIT_SHARE'],
      default: 'PERSONAL',
    },
    roomId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Room',
      default: null,
    },
    roomName: {
      type: String,
      trim: true,
      default: '',
    },
    billId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Bill',
      default: null,
    },
    splitSessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SplitSession',
      default: null,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 400,
      default: '',
    },
  },
  { timestamps: true }
);

expenseSchema.index({ userId: 1, expenseDate: -1 });
expenseSchema.index({ userId: 1, splitSessionId: 1 });

export default mongoose.model('Expense', expenseSchema);

