import { useState, useEffect, useRef, KeyboardEvent } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Message } from '../types';
import ChatMessage from '../components/ChatMessage';
import LoadingDots from '../components/LoadingDots';
import { readSSEStream } from '../lib/stream';

const MAX_QUESTIONS = 10;

export default function InterviewPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const navigate = useNavigate();

  const [messages, setMessages] = useState<Message[]>([]);
  const [streamingText, setStreamingText] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [input, setInput] = useState('');
  const [isCompleted, setIsCompleted] = useState(false);
  const [questionCount, setQuestionCount] = useState(0);
  const [jobTitle, setJobTitle] = useState('');
  const [error, setError] = useState('');
  const [loadingReport, setLoadingReport] = useState(false);

  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const hasLoaded = useRef(false);

  // Load session info and existing messages from the opening SSE stream
  // which was already consumed in SetupPage. We just fetch session info.
  useEffect(() => {
    if (hasLoaded.current || !sessionId) return;
    hasLoaded.current = true;

    fetch(`/api/sessions/${sessionId}`)
      .then((r) => r.json())
      .then((info) => {
        setJobTitle(info.jobTitle || 'the position');
        setQuestionCount(info.questionCount || 0);
        if (info.status === 'completed') setIsCompleted(true);
      })
      .catch(() => navigate('/'));

    // The first interviewer message was streamed during session creation;
    // we restore it by re-fetching — but since we don't cache it server-side
    // for GET, we instead re-trigger the opening via the seed message approach.
    // For simplicity, load the first message from sessionStorage if present.
    const cached = sessionStorage.getItem(`session-${sessionId}-messages`);
    if (cached) {
      try { setMessages(JSON.parse(cached)); } catch { /* ignore */ }
    }
  }, [sessionId, navigate]);

  // Scroll to bottom whenever messages or streaming text change
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingText]);

  // Persist messages to sessionStorage
  useEffect(() => {
    if (sessionId && messages.length > 0) {
      sessionStorage.setItem(`session-${sessionId}-messages`, JSON.stringify(messages));
    }
  }, [messages, sessionId]);

  async function sendMessage() {
    if (!input.trim() || isStreaming || isCompleted || !sessionId) return;

    const userMessage: Message = { role: 'user', content: input.trim() };
    setMessages((prev) => [...prev, userMessage]);
    setInput('');
    setIsStreaming(true);
    setStreamingText('');
    setError('');

    try {
      const res = await fetch(`/api/sessions/${sessionId}/message`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: userMessage.content }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Request failed');
      }

      let accumulated = '';

      await readSSEStream(res, (event) => {
        if (event.type === 'text') {
          accumulated += event.text;
          setStreamingText(accumulated);
        }
        if (event.type === 'done') {
          setMessages((prev) => [...prev, { role: 'assistant', content: accumulated }]);
          setStreamingText('');
          setIsStreaming(false);
          setQuestionCount((q) => q + 1);
          if (event.isCompleted) setIsCompleted(true);
        }
        if (event.type === 'error') throw new Error(event.error);
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
      setIsStreaming(false);
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  }

  async function handleEndInterview() {
    setIsCompleted(true);
  }

  async function handleGetReport() {
    if (!sessionId) return;
    setLoadingReport(true);

    try {
      const res = await fetch(`/api/sessions/${sessionId}/report`, { method: 'POST' });
      if (!res.ok) throw new Error('Failed to generate report');

      let reportText = '';
      await readSSEStream(res, (event) => {
        if (event.type === 'text') reportText += event.text;
        if (event.type === 'error') throw new Error(event.error);
      });

      sessionStorage.setItem(`session-${sessionId}-report`, reportText);
      navigate(`/report/${sessionId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate report.');
      setLoadingReport(false);
    }
  }

  const progress = Math.min((questionCount / MAX_QUESTIONS) * 100, 100);

  return (
    <div className="h-screen flex flex-col bg-slate-50">
      {/* Top bar */}
      <header className="flex-shrink-0 bg-white border-b border-slate-200 px-4 py-3">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-sm font-semibold text-slate-900 truncate">
              Interview{jobTitle ? ` · ${jobTitle}` : ''}
            </h1>
            <div className="flex items-center gap-2 mt-1">
              <div className="flex-1 h-1.5 bg-slate-200 rounded-full overflow-hidden max-w-[160px]">
                <div
                  className="h-full bg-blue-500 rounded-full transition-all duration-500"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <span className="text-xs text-slate-400 whitespace-nowrap">
                ~{questionCount} of {MAX_QUESTIONS} questions
              </span>
            </div>
          </div>

          <button
            onClick={handleEndInterview}
            disabled={isCompleted || isStreaming}
            className="flex-shrink-0 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 transition"
          >
            End Interview
          </button>
        </div>
      </header>

      {/* Messages */}
      <main className="flex-1 overflow-y-auto chat-scroll">
        <div className="max-w-3xl mx-auto px-4 py-6 space-y-5">
          {messages.map((msg, i) => (
            <ChatMessage key={i} message={msg} />
          ))}

          {/* Streaming bubble */}
          {isStreaming && (
            <ChatMessage
              message={{ role: 'assistant', content: streamingText }}
              isStreaming
            />
          )}

          {/* Interview complete banner */}
          {isCompleted && !isStreaming && (
            <div className="rounded-2xl bg-blue-50 border border-blue-200 p-5 text-center space-y-3">
              <p className="text-sm font-medium text-blue-800">
                The interview is complete. Ready to see how you did?
              </p>
              <button
                onClick={handleGetReport}
                disabled={loadingReport}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-sm font-semibold transition"
              >
                {loadingReport ? (
                  <>
                    <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
                    </svg>
                    Generating your report…
                  </>
                ) : (
                  'View Performance Report'
                )}
              </button>
            </div>
          )}

          {error && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </main>

      {/* Input area */}
      {!isCompleted && (
        <footer className="flex-shrink-0 bg-white border-t border-slate-200 px-4 py-3">
          <div className="max-w-3xl mx-auto flex gap-3 items-end">
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isStreaming || isCompleted}
              rows={1}
              placeholder="Type your answer… (Enter to send, Shift+Enter for new line)"
              className="flex-1 rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none transition disabled:opacity-60"
              style={{ maxHeight: '160px', overflowY: 'auto' }}
              onInput={(e) => {
                const el = e.currentTarget;
                el.style.height = 'auto';
                el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
              }}
            />
            <button
              onClick={sendMessage}
              disabled={!input.trim() || isStreaming}
              className="flex-shrink-0 w-10 h-10 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 text-white disabled:text-slate-400 flex items-center justify-center transition"
            >
              {isStreaming ? (
                <LoadingDots />
              ) : (
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                    d="M12 19V5m0 0l-7 7m7-7l7 7" />
                </svg>
              )}
            </button>
          </div>
        </footer>
      )}
    </div>
  );
}
