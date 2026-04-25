import { useState, FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { SetupFormData } from '../types';
import { readSSEStream } from '../lib/stream';

const FIELD_CLASSES =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none transition';

export default function SetupPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState<SetupFormData>({
    jobTitle: '',
    cv: '',
    jobDescription: '',
    coverLetter: '',
    additionalInfo: '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  function set(field: keyof SetupFormData) {
    return (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((f) => ({ ...f, [field]: e.target.value }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');

    if (!form.cv.trim()) { setError('Please paste your CV / résumé.'); return; }
    if (!form.jobDescription.trim()) { setError('Please paste the job description.'); return; }

    setLoading(true);

    try {
      const res = await fetch('/api/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Failed to start session.');
      }

      let sessionId = '';
      let openingText = '';

      await readSSEStream(res, (event) => {
        if (event.type === 'text') {
          openingText += event.text;
        }
        if (event.type === 'done' && event.sessionId) {
          sessionId = event.sessionId;
        }
        if (event.type === 'error') {
          throw new Error(event.error);
        }
      });

      if (sessionId) {
        // Cache the opening message so InterviewPage can display it immediately
        sessionStorage.setItem(
          `session-${sessionId}-messages`,
          JSON.stringify([{ role: 'assistant', content: openingText }])
        );
        navigate(`/interview/${sessionId}`);
      } else {
        throw new Error('No session ID returned. Please try again.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50 flex flex-col items-center justify-center px-4 py-12">
      {/* Header */}
      <div className="text-center mb-8">
        <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-blue-600 mb-4">
          <svg className="w-6 h-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
              d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
          </svg>
        </div>
        <h1 className="text-3xl font-bold text-slate-900">InterviewMe</h1>
        <p className="text-slate-500 mt-2 max-w-md">
          Paste your details below and get a realistic AI-powered interview with a detailed performance report.
        </p>
      </div>

      {/* Form card */}
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-2xl bg-white rounded-2xl shadow-sm border border-slate-200 p-8 space-y-6"
      >
        {/* Job title */}
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1.5">
            Job Title <span className="text-slate-400 font-normal">(optional)</span>
          </label>
          <input
            type="text"
            value={form.jobTitle}
            onChange={set('jobTitle')}
            placeholder="e.g. Senior Software Engineer"
            className={FIELD_CLASSES}
          />
        </div>

        {/* CV */}
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1.5">
            CV / Résumé <span className="text-red-500">*</span>
          </label>
          <textarea
            value={form.cv}
            onChange={set('cv')}
            rows={8}
            placeholder="Paste your full CV here — work history, skills, education, etc."
            className={FIELD_CLASSES}
            required
          />
        </div>

        {/* Job description */}
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1.5">
            Job Description <span className="text-red-500">*</span>
          </label>
          <textarea
            value={form.jobDescription}
            onChange={set('jobDescription')}
            rows={7}
            placeholder="Paste the full job description or listing here."
            className={FIELD_CLASSES}
            required
          />
        </div>

        {/* Cover letter */}
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1.5">
            Cover Letter <span className="text-slate-400 font-normal">(optional)</span>
          </label>
          <textarea
            value={form.coverLetter}
            onChange={set('coverLetter')}
            rows={5}
            placeholder="Paste your cover letter if you have one."
            className={FIELD_CLASSES}
          />
        </div>

        {/* Additional info */}
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1.5">
            Additional Context <span className="text-slate-400 font-normal">(optional)</span>
          </label>
          <textarea
            value={form.additionalInfo}
            onChange={set('additionalInfo')}
            rows={3}
            placeholder="Anything else the interviewer should know — interview stage, company info, your concerns, etc."
            className={FIELD_CLASSES}
          />
        </div>

        {error && (
          <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full py-3 px-6 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white font-semibold text-sm transition flex items-center justify-center gap-2"
        >
          {loading ? (
            <>
              <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
              </svg>
              Preparing your interview…
            </>
          ) : (
            'Start Interview'
          )}
        </button>

        <p className="text-center text-xs text-slate-400">
          The AI interviewer will ask ~8–10 questions, then generate a detailed report.
        </p>
      </form>
    </div>
  );
}
