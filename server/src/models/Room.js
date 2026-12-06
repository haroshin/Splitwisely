import mongoose from 'mongoose';

const roomMemberSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    avatarUrl: {
      type: String,
      default: '',
    },
    role: {
      type: String,
      enum: ['ADMIN', 'MEMBER'],
      default: 'MEMBER',
    },
    joinedAt: {
      type: Date,
      default: () => new Date(),
    },
  },
  { _id: false }
);

const roomSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    roomType: {
      type: String,
      enum: ['HOSTEL', 'FLAT', 'VILLA', 'TRIP', 'OTHER'],
      default: 'FLAT',
    },
    description: {
      type: String,
      trim: true,
      maxlength: 200,
      default: '',
    },
    inviteCode: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    passcodeHash: {
      type: String,
      required: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    members: {
      type: [roomMemberSchema],
      default: [],
    },
  },
  { timestamps: true }
);

roomSchema.index({ 'members.userId': 1 });

roomSchema.methods.toSafeJSON = function toSafeJSON() {
  return {
    _id: this._id,
    name: this.name,
    roomType: this.roomType,
    description: this.description,
    inviteCode: this.inviteCode,
    createdBy: this.createdBy,
    members: this.members,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

export default mongoose.model('Room', roomSchema);

