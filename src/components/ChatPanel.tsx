import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import type { ChatMessage, PublicUser } from '../shared/cricket.ts';

interface ChatPanelProps {
  matchId: string;
  messages: ChatMessage[];
  user: PublicUser | null;
  token: string | null;
  onRequireAuth: () => void;
  onMessageSent: (msg: ChatMessage) => void;
}

export function ChatPanel({
  matchId,
  messages,
  user,
  token,
  onRequireAuth,
  onMessageSent,
}: ChatPanelProps) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages.length]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !token) {
      onRequireAuth();
      return;
    }
    const clean = text.trim();
    if (!clean) return;

    setSending(true);
    setError(null);
    try {
      const res = await fetch(`/api/matches/${encodeURIComponent(matchId)}/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ text: clean }),
      });
      const data = (await res.json()) as { message?: ChatMessage; error?: string };
      if (!res.ok) {
        if (res.status === 422) {
          setError(data.error || 'Message blocked by moderation policy.');
        } else if (res.status === 429) {
          setError(data.error || 'Slow down — max 5 messages per 10 seconds.');
        } else {
          setError(data.error || 'Could not send message.');
        }
        return;
      }
      if (data.message) {
        onMessageSent(data.message);
      }
      setText('');
    } catch {
      setError('Connection issue. Please try again.');
    } finally {
      setSending(false);
    }
  };

  return (
    <section
      aria-label="Live fan chat"
      className="rounded-2xl bg-white border border-[#E2E8E4] flex flex-col h-[480px] lg:h-[440px] overflow-hidden"
    >
      <div className="px-5 py-3.5 border-b border-[#EDF1EE] flex items-center justify-between gap-2 shrink-0">
        <h2 className="text-base font-semibold text-[#0F1B16]">Live Fan Chat</h2>
        <span className="text-xs text-[#4E6158]">5 msg / 10s · Moderated</span>
      </div>

      <div
        ref={listRef}
        className="flex-1 overflow-y-auto px-5 py-4 space-y-3"
        aria-live="polite"
      >
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4">
            <p className="text-sm font-medium text-[#0F1B16]">No messages yet</p>
            <p className="mt-1 text-xs text-[#4E6158]">
              Share your match reactions. Friendly cricket banter is welcome.
            </p>
          </div>
        ) : (
          messages.map((msg) => (
            <div key={msg.id} className="text-sm">
              <div className="flex items-baseline gap-2">
                <span className="font-semibold text-[#0F1B16]">
                  {msg.userName}
                  {msg.role === 'admin' ? ' (Admin)' : ''}
                </span>
                <span className="text-[11px] font-mono text-[#6E8278] tabular-nums">
                  {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
              <p className="mt-0.5 text-[#2B3D35] leading-relaxed break-words">{msg.text}</p>
            </div>
          ))
        )}
      </div>

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="border-t border-[#EDF1EE] p-3.5 bg-[#FAFBFB] shrink-0"
      >
        {error && (
          <p
            role="alert"
            className="mb-2.5 rounded-lg bg-[#FDF2F2] border border-[#F5C6C8] px-3 py-2 text-xs text-[#9B1C22]"
          >
            {error}
          </p>
        )}
        <div className="flex items-center gap-2">
          <label htmlFor="chat-input" className="sr-only">
            Send a chat message
          </label>
          <input
            id="chat-input"
            type="text"
            maxLength={300}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={user ? 'Write a message…' : 'Sign in to join live chat…'}
            className="flex-1 min-h-[44px] rounded-lg border border-[#D4DDD8] bg-white px-3.5 text-sm text-[#0F1B16] placeholder:text-[#7B8C84] focus:border-[#0B6B46] focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending}
            aria-label="Send message"
            className="min-h-[44px] min-w-[44px] px-4 rounded-lg bg-[#0B6B46] text-white inline-flex items-center justify-center hover:bg-[#09593a] disabled:opacity-60 transition-colors shrink-0"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </form>
    </section>
  );
}
