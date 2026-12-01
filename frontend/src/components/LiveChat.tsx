import React, { useState, useRef, useEffect } from 'react';
import { Send, Megaphone } from 'lucide-react';
import { Avatar } from './ui/Glyph.js';
import { useWallet } from '../context/WalletContext.js';

export const LiveChat: React.FC = () => {
  const { chatMessages, sendChatMessage, user } = useWallet();
  const [inputMessage, setInputMessage] = useState<string>('');
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ block: 'end' });
  }, [chatMessages.length]);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputMessage.trim()) return;
    sendChatMessage(inputMessage);
    setInputMessage('');
  };

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center gap-2 pb-2 text-xs text-ink-400">
        <span className="w-2 h-2 rounded-full bg-win animate-pulse" /> {chatMessages.length} messages · live
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto space-y-2 pr-1 min-h-[260px]">
        {chatMessages.map(msg => {
          const isCurrentUser = msg.userId === user?.id;

          if (msg.isSystem) {
            return (
              <div key={msg.id} className="flex items-start gap-2 rounded-lg bg-ink-800 border-l-2 border-brand px-3 py-2">
                <Megaphone className="w-4 h-4 text-brand shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-widest text-brand">{msg.badge || 'Big win'}</div>
                  <div className="text-xs text-ink-300 leading-snug break-words">{msg.message}</div>
                </div>
              </div>
            );
          }

          return (
            <div key={msg.id} className={`flex items-start gap-2 ${isCurrentUser ? 'flex-row-reverse' : ''}`}>
              <Avatar value={msg.avatar || 'bot'} className="mt-0.5" />
              <div className={`max-w-[80%] rounded-lg px-3 py-2 ${isCurrentUser ? 'bg-ink-600' : 'bg-ink-800'}`}>
                <div className="flex items-center gap-1.5 text-[11px]">
                  <span className={`font-bold ${isCurrentUser ? 'text-brand' : 'text-white'}`}>{msg.username}</span>
                  <span className="text-ink-500">{new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                </div>
                <div className="text-sm text-ink-300 break-words leading-snug">{msg.message}</div>
              </div>
            </div>
          );
        })}
        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <form onSubmit={handleSend} className="pt-3 flex items-center gap-2">
        <input
          type="text"
          value={inputMessage}
          onChange={e => setInputMessage(e.target.value)}
          placeholder={user ? 'Type a message…' : 'Sign in to chat'}
          maxLength={150}
          aria-label="Chat message"
          className="flex-1 min-w-0 rounded-md bg-ink-950 border border-ink-700 px-3 py-2.5 text-sm text-white outline-none focus:border-ink-500 placeholder:text-ink-500"
        />
        <button
          type="submit"
          disabled={!inputMessage.trim()}
          aria-label="Send"
          className="w-10 h-10 grid place-items-center rounded-md bg-brand hover:bg-brand-hover text-ink-950 disabled:bg-ink-700 disabled:text-ink-400"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
};
