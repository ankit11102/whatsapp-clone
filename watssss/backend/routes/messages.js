const express = require('express');
const router = express.Router();
const Message = require('../models/Message');

// GET all conversations grouped by wa_id
router.get('/conversations', async (req, res) => {
  try {
    const conv = await Message.aggregate([
      { $sort: { timestamp: -1 } },
      {
        $group: {
          _id: "$wa_id",
          lastMessage: { $first: "$$ROOT" },
          count: { $sum: 1 }
        }
      },
      { $sort: { "lastMessage.timestamp": -1 } }
    ]);
    res.json(conv);
  } catch (err) { res.status(500).json({ error: err.message }) }
});

// GET messages for a conversation (wa_id)
router.get('/:wa_id', async (req, res) => {
  try {
    const wa_id = req.params.wa_id;
    const messages = await Message.find({ wa_id }).sort({ timestamp: 1 });
    res.json(messages);
  } catch (err) { res.status(500).json({ error: err.message }) }
});

// POST send demo message (save to DB)
router.post('/:wa_id/send', async (req, res) => {
  try {
    const wa_id = req.params.wa_id;
    const { text, name, number } = req.body;
    const message_id = 'local-' + Date.now() + '-' + Math.random().toString(36).slice(2,8);
    const msg = new Message({
      wa_id,
      name: name || '',
      number: number || '',
      message_id,
      meta_msg_id: message_id,
      direction: 'outbound',
      text,
      status: 'sent',
      timestamp: new Date()
    });
    await msg.save();

    // emit via socket if available
    if (req.app.get('io')) {
      req.app.get('io').to(wa_id).emit('new_message', msg);
      req.app.get('io').emit('update_conversation', { wa_id, lastMessage: msg });
    }

    res.json({ ok:true, message: msg });
  } catch (err) { res.status(500).json({ error: err.message }) }
});

module.exports = router;
