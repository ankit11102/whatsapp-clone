import React, { useEffect, useState, useRef } from 'react';
import { fetchMessages, sendMessage } from '../api';
import io from 'socket.io-client';

export default function ChatWindow({ wa_id, socket }) {
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const roomRef = useRef(null);

  useEffect(() => {
    if (!wa_id) return;
    load();
    // join room
    socket.emit('join', wa_id);
    socket.on('new_message', (msg) => {
      if (msg.wa_id === wa_id) setMessages(prev => [...prev, msg]);
    });
    return () => {
      socket.off('new_message');
    }
  }, [wa_id]);

  async function load() {
    const msgs = await fetchMessages(wa_id);
    setMessages(msgs);
  }

  async function handleSend(e) {
    e.preventDefault();
    if (!text.trim()) return;
    await sendMessage(wa_id, text);
    setText('');
  }

  return (
    <div className="chat">
      {!wa_id ? <div style={{padding:20}}>Select a conversation</div> : (
        <>
          <div style={{padding:12,borderBottom:'1px solid #eee'}}><strong>{wa_id}</strong></div>
          <div className="messages">
            {messages.map(m => (
              <div key={m._id || m.message_id} className={m.direction==='outbound' ? 'message-out' : 'message-in'}>
                <div>{m.text}</div>
                <div style={{fontSize:11,color:'#666'}}>{new Date(m.timestamp).toLocaleString()}</div>
              </div>
            ))}
          </div>
          <form className="footer" onSubmit={handleSend}>
            <input className="input" value={text} onChange={e=>setText(e.target.value)} placeholder="Type a message" />
            <button className="send-btn">Send</button>
          </form>
        </>
      )}
    </div>
  );
}
