import { useState, useRef, useEffect } from 'react';
import { Loader2, Megaphone, MessageCircle, SendHorizontal } from 'lucide-react';
import EmptyState from './EmptyState';
import { useI18n } from '../../i18n';
import { useAuthStore } from '../../store/authStore';
import {
  getGlobalChatMessages,
  getGlobalChatMessagesBefore,
  sendGlobalChatMessage,
  GlobalChatError,
  GlobalChatMessage,
} from '../../db/globalChatApi';
import PlayerProfileModal from '../Auth/PlayerProfileModal';
import { tryRenderSystemBody, isSystemActor } from './SystemMessageCard';

const MAX_STORED_MESSAGES = 200;

export default function GlobalChat() {
  const { t, locale } = useI18n();
  const { user } = useAuthStore();
  const isAuthed = !!user;
  const [text, setText] = useState('');
  const [messages, setMessages] = useState<GlobalChatMessage[]>([]);
  const [lastMessageId, setLastMessageId] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;

    const loadInitial = async () => {
      try {
        const page = await getGlobalChatMessages();
        const msgs = Array.isArray(page?.messages) ? page.messages : [];
        if (!cancelled) {
          setMessages(msgs);
          setHasMore(page?.hasMore ?? false);
          setLastMessageId(msgs.length > 0 ? msgs[msgs.length - 1].id : 0);
        }
      } catch {
        // ignore initial load errors
      }
    };

    loadInitial();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let timeout: ReturnType<typeof setTimeout>;

    const poll = async () => {
      try {
        const page = await getGlobalChatMessages(lastMessageId || undefined);
        const msgs = Array.isArray(page?.messages) ? page.messages : [];
        if (!cancelled && msgs.length > 0) {
          setMessages((prev) => {
            const knownIds = new Set(prev.map(msg => msg.id));
            const newMessages = msgs.filter(msg => !knownIds.has(msg.id));
            return [...prev, ...newMessages].slice(-MAX_STORED_MESSAGES);
          });
          setLastMessageId(msgs[msgs.length - 1].id);
        }
      } catch {
        // Keep the current messages and retry after the next delay.
      } finally {
        if (!cancelled) timeout = setTimeout(poll, 2000);
      }
    };

    timeout = setTimeout(poll, 2000);
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [lastMessageId]);

  const handleLoadMore = async () => {
    if (!messages.length || loadingMore) return;
    const oldestId = messages[0].id;
    const container = scrollContainerRef.current;
    const prevScrollHeight = container?.scrollHeight ?? 0;
    setLoadingMore(true);
    try {
      const page = await getGlobalChatMessagesBefore(oldestId);
      setMessages(prev => [...page.messages, ...prev].slice(-MAX_STORED_MESSAGES));
      setHasMore(page.hasMore);
      // Restore scroll position so the view doesn't jump to top.
      requestAnimationFrame(() => {
        if (container) {
          container.scrollTop = container.scrollHeight - prevScrollHeight;
        }
      });
    } catch {
      // ignore load-more errors
    } finally {
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    const scroll = () => {
      const container = messagesEndRef.current?.parentElement;
      if (container) container.scrollTop = container.scrollHeight;
    };
    scroll();
    const raf = requestAnimationFrame(scroll);
    return () => cancelAnimationFrame(raf);
  }, [messages]);

  const handleSend = async () => {
    if (!isAuthed || !text.trim() || isSending) return;
    const payload = text.trim();
    setIsSending(true);
    setSendError('');
    try {
      const msg = await sendGlobalChatMessage(payload);
      setMessages((prev) => {
        if (prev.some(existing => existing.id === msg.id)) return prev;
        return [...prev, msg].slice(-MAX_STORED_MESSAGES);
      });
      setLastMessageId(current => Math.max(current, msg.id));
      setText('');
    } catch (err) {
      setSendError(err instanceof GlobalChatError && err.status === 429
        ? t.chatRateLimitError
        : t.chatSendError);
    } finally {
      setIsSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const formatTime = (createdAt: number) => {
    const d = new Date(createdAt);
    return d.toLocaleString(locale, { 
      day: '2-digit', 
      month: '2-digit', 
      hour: '2-digit', 
      minute: '2-digit' 
    });
  };

  return (
    <>
    <div className="flex flex-col h-full bg-white dark:bg-gray-800 overflow-hidden rounded-b-2xl">
      <div className="px-4 py-3 border-b border-gray-200 dark:border-gray-700">
        <h3 className="font-semibold text-gray-500 dark:text-gray-400 text-xs uppercase tracking-wide">
          {t.globalChat}
        </h3>
      </div>

      <div ref={scrollContainerRef} className="flex-1 overflow-y-auto p-3 space-y-3 min-h-0">
        {hasMore && (
          <div className="text-center">
            <button
              onClick={handleLoadMore}
              disabled={loadingMore}
              className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 rounded"
            >
              {loadingMore ? '…' : t.loadEarlierMessages}
            </button>
          </div>
        )}
        {messages.length === 0 ? (
          <EmptyState icon={<MessageCircle size={24} strokeWidth={1.5} />} className="py-8">
            {t.noMessagesYet}
          </EmptyState>
        ) : (
          messages.map((msg) => {
            const isMe = msg.username === user?.username;
            const isSystem = isSystemActor(msg.username);
            const systemRender = isSystem ? tryRenderSystemBody(msg.message) : null;
            return (
              <div key={msg.id} className="flex items-start gap-2">
                {isSystem ? (
                  <div className="w-7 h-7 rounded-full bg-amber-100 dark:bg-amber-900/40 border border-amber-200 dark:border-amber-800 flex items-center justify-center text-amber-700 dark:text-amber-300 flex-shrink-0">
                    <Megaphone size={14} />
                  </div>
                ) : (
                  <div className="w-7 h-7 rounded-full bg-indigo-100 dark:bg-indigo-900/50 flex items-center justify-center text-indigo-700 dark:text-indigo-300 text-xs font-bold flex-shrink-0">
                    {msg.username.charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    {isSystem ? (
                      <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                        {msg.username}
                      </span>
                    ) : (
                      <button
                        onClick={() => setSelectedUserId(msg.userId)}
                        className={`text-xs font-semibold hover:underline ${isMe ? 'text-indigo-600 dark:text-indigo-400' : 'text-gray-700 dark:text-gray-300'}`}
                      >
                        {msg.username}
                      </button>
                    )}
                    <span className="text-xs text-gray-500 dark:text-gray-400">
                      {formatTime(msg.createdAt)}
                    </span>
                  </div>
                  {systemRender ? (
                    <div className="mt-1">{systemRender.node}</div>
                  ) : (
                    <p className="text-sm text-gray-800 dark:text-gray-200 break-words">
                      {msg.message}
                    </p>
                  )}
                </div>
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      <div className="p-3 border-t border-gray-200 dark:border-gray-700">
        {!isAuthed && (
          <p className="mb-2 text-xs text-gray-500 dark:text-gray-400">
            {t.chatLoginToWrite}
          </p>
        )}
        <div className="flex gap-2">
          <input
            type="text"
            value={text}
            onChange={(e) => { setText(e.target.value); setSendError(''); }}
            onKeyDown={handleKeyDown}
            placeholder={t.messagePlaceholder}
            disabled={!isAuthed || isSending}
            maxLength={500}
            className="flex-1 min-w-0 px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg
                       bg-white dark:bg-gray-700 text-gray-800 dark:text-gray-200
                       focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-indigo-400 disabled:opacity-60 disabled:cursor-not-allowed"
          />
          <button
            onClick={handleSend}
            disabled={!isAuthed || !text.trim() || isSending}
            title={t.send}
            aria-label={t.send}
            className="w-10 h-10 flex items-center justify-center flex-shrink-0 bg-indigo-500 text-white rounded-lg
                       hover:bg-indigo-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {isSending ? <Loader2 size={18} className="animate-spin" /> : <SendHorizontal size={18} />}
          </button>
        </div>
        {sendError && (
          <p role="alert" className="mt-2 text-xs text-red-500 dark:text-red-400">
            {sendError}
          </p>
        )}
      </div>
    </div>

    {selectedUserId !== null && (
      <PlayerProfileModal
        playerId={selectedUserId}
        onClose={() => setSelectedUserId(null)}
      />
    )}
    </>
  );
}
