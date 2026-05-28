const mongoose = require('mongoose');

const STATUSES = [
  'shortlisted',
  '1st_followup_done',
  '2nd_followup_done',
  '3rd_followup_done',
  'missed_followup',
  'special_interested',
  'interested',
  'not_interested',
  'rejected',
  'hold',
  'asking_time',
  'new'
];

const leadSchema = new mongoose.Schema({
  superLead: { type: mongoose.Schema.Types.ObjectId, ref: 'SuperLead', required: true },
  enteredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  name: { type: String, required: true, trim: true },
  businessName: { type: String, trim: true },
  email: { type: String, trim: true, lowercase: true },
  phone: { type: String, trim: true },
  note: { type: String, trim: true },
  demoAsked: { type: Boolean, default: false },
  visitingCardUrl: { type: String },
  status: { type: String, enum: STATUSES, default: 'new' },
  scheduledDemo: {
    date: { type: Date },
    time: { type: String },
    note: { type: String }
  },
  statusHistory: [{
    status: String,
    note: String,
    changedAt: { type: Date, default: Date.now },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
  }],
  importedViaExcel: { type: Boolean, default: false },
  extractedFromCard: { type: Boolean, default: false }
}, { timestamps: true });

module.exports = mongoose.model('Lead', leadSchema);
module.exports.STATUSES = STATUSES;
