const mongoose = require('mongoose');

const MessageSchema = new mongoose.Schema({
  wa_id: { type: String, required: true },
  name: { type: String, default: '' },
  number: { type: String, default: '' },
  message_id: { type: String, required: true, index: true },
  meta_msg_id: { type: String, index: true },
  direction: { type: String, enum: ['inbound','outbound'], default: 'inbound' },
  text: { type: String, default: '' },
  media: { type: Object, default: null },
  status: { type: String, enum: ['sent','delivered','read','received','unknown'], default: 'received' },
  timestamp: { type: Date, default: Date.now }
}, { timestamps: true });

module.exports = mongoose.model('Message', MessageSchema);
