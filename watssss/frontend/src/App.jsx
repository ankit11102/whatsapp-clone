import React, { useEffect, useState } from 'react';
import ChatList from './components/ChatList';
import ChatWindow from './components/ChatWindow';
import { fetchConversations } from './api';
import io from 'socket.io-client';

const socket = io((import.meta.env.VITE_SOCKET_URL) || 'http://localhost:4000');

export default function App() {
  const [conversations, setConversations] = useState([]);
  const [active, setActive] = useState(null);

  useEffect(() => {
    load();
    socket.on('update_conversation', (data) => {
      load();
      if (active && data.wa_id === active) {
        // handled by ChatWindow via socket join
      }
    });
    return () => { socket.off('update_conversation') }
  }, [active]);

  async function load() {
    const c = await fetchConversations();
    setConversations(c);
  }

  return (
    <div className="app">
      <ChatList conversations={conversations} onSelect={setActive} active={active} />
      <ChatWindow wa_id={active} socket={socket} />
    </div>
  );
}
