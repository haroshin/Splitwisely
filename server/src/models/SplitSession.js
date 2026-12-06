import mongoose from 'mongoose';

const itemUsageSchema = new mongoose.Schema(
  {
    billItemId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    itemName: {
      type: String,
      required: true,
      trim: true,
    },
    amountPaise: {
      type: Number,
      required: true,
      min: 1,
    },
    participantKeys: {
      type: [String],
      default: [],
    },
  },
  { _id: false }
);

const allocationSchema = new mongoose.Schema(
  {
    isSelf: {
      type: Boolean,
      required: true,
      default: false,
    },
    personId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Person',
      default: null,
    },
    memberUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    roomId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Room',
      default: null,
    },
    personName: {
      type: String,
      required: true,
      trim: true,
    },
    shareAmountPaise: {
      type: Number,
      required: true,
      min: 0,
    },
  },
  { _id: false }
);

const splitSessionSchema = new mongoose.Schema(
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
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    billId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Bill',
      required: true,
      index: true,
    },
    sessionDate: {
      type: Date,
      required: true,
      default: () => new Date(),
    },
    label: {
      type: String,
      trim: true,
      maxlength: 100,
      default: '',
    },
    splitMode: {
      type: String,
      enum: ['EQUAL', 'PER_ITEM', 'CUSTOM'],
      default: 'EQUAL',
    },
    itemUsages: {
      type: [itemUsageSchema],
      required: true,
    },
    totalAmountPaise: {
      type: Number,
      required: true,
      min: 1,
    },
    allocations: {
      type: [allocationSchema],
      required: true,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 300,
      default: '',
    },
  },
  { timestamps: true }
);

splitSessionSchema.index({ userId: 1, billId: 1, sessionDate: -1 });
splitSessionSchema.index({ userId: 1, 'allocations.personId': 1 });
splitSessionSchema.index({ roomId: 1, sessionDate: -1 });

export default mongoose.model('SplitSession', splitSessionSchema);

