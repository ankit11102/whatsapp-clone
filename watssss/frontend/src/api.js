const API = (process.env.VITE_API_URL) || 'http://localhost:4000/api';

export async function fetchConversations() {
  const res = await fetch(API + '/messages/conversations');
  return res.json();
}

export async function fetchMessages(wa_id) {
  const res = await fetch(API + '/messages/' + wa_id);
  return res.json();
}

export async function sendMessage(wa_id, text) {
  const res = await fetch(API + '/messages/' + wa_id + '/send', {
    method: 'POST',
    headers: {'Content-Type':'application/json'},
    body: JSON.stringify({ text })
  });
  return res.json();
}
