import mongoose from 'mongoose';

const settlementSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    personId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Person',
      required: true,
      index: true,
    },
    amountPaise: {
      type: Number,
      required: true,
      min: 1,
    },
    settledAt: {
      type: Date,
      required: true,
      default: () => new Date(),
    },
    paymentMethod: {
      type: String,
      enum: ['UPI', 'CASH', 'BANK', 'OTHER'],
      default: 'UPI',
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 250,
      default: '',
    },
    roomSettlementId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'RoomSettlement',
      default: null,
      index: true,
    },
  },
  { timestamps: true }
);

settlementSchema.index({ userId: 1, personId: 1, settledAt: -1 });

export default mongoose.model('Settlement', settlementSchema);

