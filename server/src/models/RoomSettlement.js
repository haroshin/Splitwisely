import mongoose from 'mongoose';

const roomSettlementSchema = new mongoose.Schema(
  {
    roomId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Room',
      required: true,
      index: true,
    },
    fromUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    fromUserName: {
      type: String,
      required: true,
      trim: true,
    },
    toUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    toUserName: {
      type: String,
      required: true,
      trim: true,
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
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: true }
);

roomSettlementSchema.index({ roomId: 1, settledAt: -1 });

export default mongoose.model('RoomSettlement', roomSettlementSchema);

