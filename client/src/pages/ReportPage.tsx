import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';

export default function ReportPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const navigate = useNavigate();
  const [report, setReport] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!sessionId) { navigate('/'); return; }

    const cached = sessionStorage.getItem(`session-${sessionId}-report`);
    if (cached) { setReport(cached); return; }

    // If navigated directly, generate the report
    setLoading(true);
    let text = '';

    fetch(`/api/sessions/${sessionId}/report`, { method: 'POST' })
      .then(async (res) => {
        if (!res.ok) throw new Error('Failed to generate report');
        const reader = res.body!.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';
          for (const line of lines) {
            if (!line.startsWith('data: ')) continue;
            try {
              const event = JSON.parse(line.slice(6));
              if (event.type === 'text') {
                text += event.text;
                setReport(text);
              }
            } catch { /* skip */ }
          }
        }
      })
      .catch(() => setReport('Failed to generate report. Please go back and try again.'))
      .finally(() => setLoading(false));
  }, [sessionId, navigate]);

  function handlePrint() {
    window.print();
  }

  function copyToClipboard() {
    navigator.clipboard.writeText(report).catch(() => {});
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50">
      {/* Sticky top bar */}
      <header className="sticky top-0 z-10 bg-white/90 backdrop-blur border-b border-slate-200 px-4 py-3 print:hidden">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate('/')}
              className="flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-900 transition"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
              New Interview
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={copyToClipboard}
              disabled={!report}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 transition"
            >
              Copy
            </button>
            <button
              onClick={handlePrint}
              disabled={!report}
              className="px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-40 transition"
            >
              Print / Save PDF
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-10">
        {loading && !report && (
          <div className="text-center py-20 space-y-3">
            <div className="inline-flex gap-1.5">
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="block w-2.5 h-2.5 rounded-full bg-blue-400 animate-bounce"
                  style={{ animationDelay: `${i * 0.15}s` }}
                />
              ))}
            </div>
            <p className="text-sm text-slate-500">Analysing your interview performance…</p>
          </div>
        )}

        {report && (
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-8 print:shadow-none print:border-none">
            <div className="report-prose">
              <ReactMarkdown>{report}</ReactMarkdown>
            </div>
          </div>
        )}

        {report && (
          <div className="mt-6 text-center print:hidden">
            <button
              onClick={() => navigate('/')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition"
            >
              Practice Again
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
