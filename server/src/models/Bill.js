import mongoose from 'mongoose';

const billItemSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    totalAmountPaise: {
      type: Number,
      required: true,
      min: 1,
    },
    usedAmountPaise: {
      type: Number,
      default: 0,
      min: 0,
    },
    remainingAmountPaise: {
      type: Number,
      required: true,
      min: 0,
    },
  },
  { _id: true }
);

const billSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    roomId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Room',
      default: null,
      index: true,
    },
    paidByUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    paidByName: {
      type: String,
      trim: true,
      default: '',
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    category: {
      type: String,
      trim: true,
      default: 'Groceries',
      maxlength: 50,
    },
    purchaseDate: {
      type: Date,
      required: true,
      default: () => new Date(),
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 400,
      default: '',
    },
    items: {
      type: [billItemSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'A bill must have at least one item',
      },
    },
    totalAmountPaise: {
      type: Number,
      required: true,
      min: 1,
    },
    usedAmountPaise: {
      type: Number,
      default: 0,
      min: 0,
    },
    remainingAmountPaise: {
      type: Number,
      required: true,
      min: 0,
    },
    status: {
      type: String,
      enum: ['OPEN', 'COMPLETED', 'ARCHIVED'],
      default: 'OPEN',
    },
    completedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

billSchema.index({ userId: 1, status: 1, purchaseDate: -1 });
billSchema.index({ roomId: 1, status: 1, purchaseDate: -1 });

billSchema.methods.recalculateTotals = function recalculateTotals() {
  let total = 0;
  let used = 0;
  let remaining = 0;

  for (const item of this.items) {
    item.usedAmountPaise = Math.max(0, Math.min(item.totalAmountPaise, Math.round(item.usedAmountPaise)));
    item.remainingAmountPaise = item.totalAmountPaise - item.usedAmountPaise;
    total += item.totalAmountPaise;
    used += item.usedAmountPaise;
    remaining += item.remainingAmountPaise;
  }

  this.totalAmountPaise = total;
  this.usedAmountPaise = used;
  this.remainingAmountPaise = remaining;

  if (this.status !== 'ARCHIVED') {
    if (remaining === 0) {
      this.status = 'COMPLETED';
      if (!this.completedAt) this.completedAt = new Date();
    } else {
      this.status = 'OPEN';
      this.completedAt = null;
    }
  }
};

export default mongoose.model('Bill', billSchema);

