/**
 * Usage:
 * Put webhook sample JSONs inside backend/payloads/
 * then run: npm run process:payloads
 */

const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const Message = require('../models/Message');
const connectDB = require('../db');

const PAYLOAD_DIR = path.join(__dirname, '..', 'payloads');

function parsePayload(payload) {
  const results = [];

  if (payload.messages && Array.isArray(payload.messages)) {
    payload.messages.forEach(m => {
      results.push({
        type: 'message',
        message_id: m.id || m.message_id || m.msgid || m._id,
        meta_msg_id: m.meta_msg_id || m.quoted_message_id || null,
        wa_id: m.from || m.wa_id || (m.contact && m.contact.wa_id) || 'unknown',
        name: m.contact?.name || payload.contact?.name || '',
        number: m.contact?.number || '',
        direction: m.direction || (m.from ? 'inbound' : 'outbound'),
        text: m.text?.body || m.body || m.caption || m.message || '',
        timestamp: m.timestamp ? new Date(m.timestamp*1000) : (m.timestamp_ms ? new Date(m.timestamp_ms) : new Date()),
        status: 'sent'
      });
    });
  }

  if (payload.status && payload.id) {
    results.push({
      type: 'status',
      message_id: payload.id,
      status: payload.status
    });
  }

  if (payload.events && Array.isArray(payload.events)) {
    payload.events.forEach(ev => {
      if (ev.type === 'message') {
        results.push({
          type: 'message',
          message_id: ev.id,
          wa_id: ev.from,
          text: ev.text || ev.body || '',
          timestamp: ev.timestamp ? new Date(ev.timestamp*1000) : new Date()
        });
      }
      if (ev.type === 'status') {
        results.push({
          type: 'status',
          message_id: ev.message_id,
          status: ev.status
        });
      }
    });
  }

  return results;
}

async function processFile(filePath) {
  const content = fs.readFileSync(filePath, 'utf8');
  let payload;
  try {
    payload = JSON.parse(content);
  } catch (err) {
    console.warn('Invalid JSON:', filePath);
    return;
  }
  const items = parsePayload(payload);
  for (const it of items) {
    if (it.type === 'message') {
      await Message.findOneAndUpdate(
        { message_id: it.message_id },
        {
          wa_id: it.wa_id,
          name: it.name || '',
          number: it.number || '',
          message_id: it.message_id,
          meta_msg_id: it.meta_msg_id || null,
          direction: it.direction || 'inbound',
          text: it.text || '',
          status: it.status || 'sent',
          timestamp: it.timestamp || new Date()
        },
        { upsert: true, new: true }
      );
    } else if (it.type === 'status') {
      await Message.findOneAndUpdate({ message_id: it.message_id }, { status: it.status });
    }
  }
}

async function main() {
  await connectDB(process.env.MONGODB_URI || 'mongodb://localhost:27017/whatsapp');
  const files = fs.readdirSync(PAYLOAD_DIR).filter(f => f.endsWith('.json'));
  for (const f of files) {
    console.log('Processing', f);
    await processFile(path.join(PAYLOAD_DIR, f));
  }
  console.log('Done');
  process.exit(0);
}

main().catch(err => { console.error(err); process.exit(1); });
