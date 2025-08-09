import React from 'react';

export default function ChatList({ conversations, onSelect, active }) {
  return (
    <div className="sidebar">
      {conversations.map(c => (
        <div key={c._id} className={'chat-list-item ' + (active===c._id ? 'active':'')} onClick={() => onSelect(c._id)}>
          <div><strong>{c.lastMessage.name || c._id}</strong></div>
          <div style={{fontSize:12,color:'#666'}}>{c.lastMessage.text}</div>
        </div>
      ))}
    </div>
  );
}
