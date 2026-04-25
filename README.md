# InterviewMe

AI-powered interview practice tool. Paste your CV, job description, and cover letter — get a realistic interview and a detailed performance report.

## Setup

```bash
cp .env.example .env
# Add your ANTHROPIC_API_KEY to .env
npm install
```

## Development

```bash
npm run dev
```

- Client: http://localhost:5173
- Server: http://localhost:3001

## How it works

1. **Setup** — Paste your CV, job description, cover letter, and any extra context.
2. **Interview** — The AI interviewer asks ~8–10 tailored questions (behavioral, situational, technical). Answer each one in the chat.
3. **Report** — Receive a detailed evaluation: overall score, strengths, areas for improvement, question-by-question breakdown, and specific tips for the real interview.
