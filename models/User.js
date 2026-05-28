const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, trim: true, lowercase: true },
  password: { type: String, required: true },
  role: { type: String, enum: ['admin', 'followup_member'], default: 'followup_member' },
  key: { type: String },
  assignedSuperLeads: [{ type: mongoose.Schema.Types.ObjectId, ref: 'SuperLead' }],
  isActive: { type: Boolean, default: true }
}, { timestamps: true });

module.exports = mongoose.model('User', userSchema);
