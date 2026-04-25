import express from 'express';
import cors from 'cors';
import { config } from 'dotenv';
import { v4 as uuidv4 } from 'uuid';
import Anthropic from '@anthropic-ai/sdk';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

config();

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();

app.use(cors());
app.use(express.json({ limit: '10mb' }));

if (!process.env.ANTHROPIC_API_KEY) {
  console.error('ERROR: ANTHROPIC_API_KEY is not set. Please create a .env file based on .env.example');
  process.exit(1);
}

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

interface SessionContext {
  cv: string;
  coverLetter: string;
  jobDescription: string;
  additionalInfo: string;
  jobTitle: string;
}

interface Message {
  role: 'user' | 'assistant';
  content: string;
}

interface Session {
  id: string;
  context: SessionContext;
  messages: Message[];
  status: 'active' | 'completed';
  questionCount: number;
  report?: string;
}

const sessions = new Map<string, Session>();

function buildInterviewSystem(ctx: SessionContext): string {
  return `You are a professional interviewer conducting a realistic job interview. Your goal is to help the candidate practice by running an authentic, rigorous interview.

<candidate_cv>
${ctx.cv}
</candidate_cv>

<cover_letter>
${ctx.coverLetter || 'Not provided'}
</cover_letter>

<job_description>
${ctx.jobDescription}
</job_description>

<additional_context>
${ctx.additionalInfo || 'None'}
</additional_context>

INTERVIEW RULES:
- You are the interviewer. Stay in character throughout.
- Ask ONE question at a time — never stack multiple questions.
- Base questions on the specific role and the candidate's actual background.
- Mix question types: introduction, behavioral (STAR), situational, role-specific/technical, motivational.
- After each answer, give a short natural acknowledgement (1 sentence max) before asking the next question.
- Do NOT provide coaching, hints, or feedback during the interview. That comes in the report.
- Keep your messages brief — you are running an interview, not a coaching session.
- Target 8–10 questions total, then wrap up naturally.

WRAPPING UP: After 8–10 questions, say something like:
"Thank you — that wraps up our interview today. You'll receive a detailed performance report shortly."

Start by welcoming the candidate warmly and asking them to introduce themselves.`;
}

function buildReportSystem(ctx: SessionContext, transcript: string): string {
  return `You are a senior interview coach and talent evaluator. Analyze this interview transcript and produce a thorough, honest performance report.

<job_description>
${ctx.jobDescription}
</job_description>

<candidate_cv>
${ctx.cv}
</candidate_cv>

<interview_transcript>
${transcript}
</interview_transcript>

Write the report in this exact markdown structure:

# Interview Performance Report

## Overall Score: X/10
*One sentence justification.*

## Executive Summary
2–3 sentences capturing the candidate's overall impression.

## Strengths
- Bullet each strength with a concrete example from the interview.

## Areas for Improvement
- Bullet each area with specific, actionable advice.

## Question-by-Question Breakdown
For each question asked, one short paragraph: what they said, what was good, what was missing.

## Communication & Presence
Assess clarity, structure, confidence, conciseness, and use of examples.

## Fit Assessment
How well does the candidate's demonstrated experience match the role requirements?

## Red Flags
Any concerning gaps, vague answers, or missing evidence. Write "None identified" if clean.

## Top 5 Tips for the Real Interview
Numbered list of the most impactful things they should do differently.

## Verdict
Would you recommend moving this candidate forward? Give a clear yes / borderline / no with reasoning.

Be honest and specific — generic praise is useless. Candidates need real feedback to improve.`;
}

function sseWrite(res: express.Response, data: object) {
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

function startSSE(res: express.Response) {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();
}

async function streamClaude(
  messages: Message[],
  system: string,
  res: express.Response,
  maxTokens = 1024
): Promise<string> {
  let fullText = '';

  const stream = anthropic.messages.stream({
    model: 'claude-sonnet-4-6',
    max_tokens: maxTokens,
    system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
    messages,
  });

  for await (const event of stream) {
    if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
      fullText += event.delta.text;
      sseWrite(res, { type: 'text', text: event.delta.text });
    }
  }

  return fullText;
}

// POST /api/sessions — create session and stream opening question
app.post('/api/sessions', async (req, res) => {
  const { cv, coverLetter, jobDescription, additionalInfo, jobTitle } = req.body as SessionContext;

  if (!cv?.trim() || !jobDescription?.trim()) {
    return res.status(400).json({ error: 'CV and job description are required.' });
  }

  const session: Session = {
    id: uuidv4(),
    context: {
      cv: cv.trim(),
      coverLetter: (coverLetter || '').trim(),
      jobDescription: jobDescription.trim(),
      additionalInfo: (additionalInfo || '').trim(),
      jobTitle: (jobTitle || 'the position').trim(),
    },
    messages: [],
    status: 'active',
    questionCount: 0,
  };

  sessions.set(session.id, session);
  startSSE(res);

  try {
    const system = buildInterviewSystem(session.context);
    const seedMessages: Message[] = [{ role: 'user', content: 'Please begin the interview.' }];

    const reply = await streamClaude(seedMessages, system, res);
    session.messages.push({ role: 'assistant', content: reply });
    session.questionCount++;

    sseWrite(res, { type: 'done', sessionId: session.id });
  } catch (err) {
    sseWrite(res, { type: 'error', error: 'Failed to start interview. Check your API key.' });
  }

  res.end();
});

// POST /api/sessions/:id/message — send candidate answer, stream next question
app.post('/api/sessions/:id/message', async (req, res) => {
  const session = sessions.get(req.params.id);
  if (!session) return res.status(404).json({ error: 'Session not found.' });
  if (session.status === 'completed') return res.status(400).json({ error: 'Interview is already complete.' });

  const { content } = req.body as { content: string };
  if (!content?.trim()) return res.status(400).json({ error: 'Message content is required.' });

  session.messages.push({ role: 'user', content: content.trim() });
  startSSE(res);

  try {
    const shouldWrap = session.questionCount >= 9;
    const wrapNote = shouldWrap
      ? '\n\nNOTE: You have now asked enough questions. Wrap up the interview gracefully.'
      : '';

    const system = buildInterviewSystem(session.context) + wrapNote;

    const reply = await streamClaude(session.messages, system, res);
    session.messages.push({ role: 'assistant', content: reply });
    session.questionCount++;

    const isCompleted =
      reply.toLowerCase().includes('wraps up our interview') ||
      reply.toLowerCase().includes('that concludes') ||
      reply.toLowerCase().includes('performance report shortly') ||
      session.questionCount >= 13;

    if (isCompleted) session.status = 'completed';

    sseWrite(res, { type: 'done', isCompleted });
  } catch (err) {
    sseWrite(res, { type: 'error', error: 'Failed to process message.' });
  }

  res.end();
});

// POST /api/sessions/:id/report — generate and stream performance report
app.post('/api/sessions/:id/report', async (req, res) => {
  const session = sessions.get(req.params.id);
  if (!session) return res.status(404).json({ error: 'Session not found.' });

  if (session.report) {
    startSSE(res);
    sseWrite(res, { type: 'text', text: session.report });
    sseWrite(res, { type: 'done' });
    res.end();
    return;
  }

  session.status = 'completed';
  startSSE(res);

  try {
    const transcript = session.messages
      .map((m) => `${m.role === 'user' ? 'Candidate' : 'Interviewer'}: ${m.content}`)
      .join('\n\n');

    const system = buildReportSystem(session.context, transcript);

    let reportText = '';
    const stream = anthropic.messages.stream({
      model: 'claude-sonnet-4-6',
      max_tokens: 4096,
      system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: 'Generate the interview performance report.' }],
    });

    for await (const event of stream) {
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
        reportText += event.delta.text;
        sseWrite(res, { type: 'text', text: event.delta.text });
      }
    }

    session.report = reportText;
    sseWrite(res, { type: 'done' });
  } catch (err) {
    sseWrite(res, { type: 'error', error: 'Failed to generate report.' });
  }

  res.end();
});

// GET /api/sessions/:id — session info
app.get('/api/sessions/:id', (req, res) => {
  const session = sessions.get(req.params.id);
  if (!session) return res.status(404).json({ error: 'Session not found.' });
  res.json({
    id: session.id,
    status: session.status,
    questionCount: session.questionCount,
    jobTitle: session.context.jobTitle,
    hasReport: !!session.report,
  });
});

// Serve built client in production
const clientDist = join(__dirname, '../dist/client');
app.use(express.static(clientDist));
app.get('*', (_req, res) => {
  res.sendFile(join(clientDist, 'index.html'));
});

const PORT = Number(process.env.PORT) || 3001;
app.listen(PORT, () => {
  console.log(`InterviewMe server running at http://localhost:${PORT}`);
});
