# AI job search copilot

**Find jobs that fit your experience, even when you don't know which job titles to search for.**

We're building an open-source assistant that turns your resume and preferences into a career profile, searches for relevant openings, and explains why each role might suit you. When you find a job you like, you can tailor a copy of your resume for that application.

By **Mianbao Career (面包 Career)** · [Try the editor](#quick-start) · [Roadmap](#roadmap) · [Developer guide](#developer-guide)

## What you can do today

Edit your resume directly on an A4 preview. Click a description to rewrite it, reorder entries within a section, and choose between two layouts and six accent colors. Your draft stays in your browser as you edit. Use **Print → Save as PDF** to save a copy locally.

The editor runs without an account or API key. Career profiles, automatic job search, and role-specific resume versions are on the roadmap.

## Roadmap

### Connect the editor to the Resume Agent

Configure a model, chat about your latest edits, and export the current version as a PDF or Word document from the standalone app.

### Build your career profile

Start with a PDF or DOCX resume. Review the skills and experience the copilot identifies, then add the things a resume rarely says, like where you want to live, whether you prefer remote work, and which roles you want to explore.

### Find jobs that match

If your resume mentions speeding up models on GPUs, the copilot could search for *inference engineer* roles even if you've never held that title. It will group duplicate listings and link to the original postings. Each match will show which requirements your experience supports and what still needs clarification.

### Tailor a resume for each application

Choose a listing or paste a job description. Review each proposed change, keep the edits you like, and save a separate version for that role. Your original resume stays intact.

### Continue with Mianbao Career

We plan to offer ongoing job recommendations and mock interviews based on a role you select. Connecting to Mianbao Career will be optional. You'll be able to review which profile, resume, and job details to share first.

## Quick start

<details>
<summary>Run the local editor with Node.js and npm</summary>

```bash
git clone https://github.com/mianbao-ai/resume-maker.git
cd resume-maker/frontend
npm ci
npm run dev
```

Open <http://localhost:5173>. The interface is in Chinese. Start with the sample resume and reload the page to see your saved edits.

</details>

> [!NOTE]
> **Sync**, **Chat**, and **Export PDF** require the backend. We're still connecting the standalone editor to session authentication and aligning its section order with the API. For now, use the browser's print dialog to save a PDF.

## Developer guide

<details>
<summary>Resume Agent API and backend setup</summary>

The FastAPI backend stores versioned resume documents, messages, and edit proposals in SQLite by default. It supports goal setting, streaming chat, proposal review, and PDF and DOCX generation. The web editor currently displays chat text only and does not yet expose proposal review.

### Run the backend

In a new terminal, start from the repository root with Python 3.12.

```bash
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

Check [health](http://localhost:8000/health), inspect [registered skills](http://localhost:8000/api/resume-agent/skills), or open the [interactive API docs](http://localhost:8000/docs). The Vite dev server proxies `/api` and `/health` to port 8000.

All routes below use the `/api/resume-agent` prefix. Session routes require a bearer token for an active user. This repository does not currently expose a sign-in endpoint.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/skills` | List available skills, including one-page compression |
| GET, POST | `/sessions` | List sessions, start a new one, or resume an existing one |
| GET | `/sessions/{id}` | Load the document, messages, and proposals |
| PUT | `/sessions/{id}/goal` | Set the target role, audience context, and job description |
| PATCH | `/sessions/{id}/document` | Apply edits against a document version |
| POST | `/sessions/{id}/chat/stream` | Stream text, questions, and proposals over SSE |
| POST | `/sessions/{id}/proposals/{proposal_id}/apply` | Accept all or selected edits |
| POST | `/sessions/{id}/proposals/{proposal_id}/reject` | Decline a proposal |
| POST | `/sessions/{id}/export/docx` | Download a Word document |
| POST | `/sessions/{id}/export/pdf` | Download a PDF |

</details>

<details>
<summary>Configuration and data privacy</summary>

The editor stores the current draft in `localStorage`. Sync sends resume data to the configured backend. Agent chat can send resume content and conversation history to the selected model provider.

Set model credentials in the backend environment only. Keep them out of the repository and client-side `VITE_*` variables.

| Variable | Where | Purpose |
| --- | --- | --- |
| `VITE_API_URL` | Frontend | Backend origin for a separate deployment. Defaults to same-origin requests. |
| `SQL_DATABASE_URL` | Backend | Defaults to `sqlite+aiosqlite:///./userauth.db`. |
| `CORS_ORIGINS` | Backend | Comma-separated origins. Defaults to `http://localhost:5173,http://127.0.0.1:5173`. |
| `DEEPSEEK_API_KEY` | Backend | Key for the default DeepSeek chat provider. |
| `ARK_API_KEY` | Backend | Key for chat requests that select Doubao. |

</details>

<details>
<summary>Project structure and tests</summary>

| Path | Responsibility |
| --- | --- |
| [frontend/src](frontend/src) | React, TypeScript, and Vite editor, preview, and API client |
| [backend/main.py](backend/main.py) | FastAPI entry point |
| [backend/features/resume](backend/features/resume) | Resume parsing and structured fact extraction |
| [backend/features/resume_agent](backend/features/resume_agent) | Agent sessions, proposals, patch validation, skills, and exports |
| [backend/models](backend/models) | SQLModel persistence models |
| [backend/tests](backend/tests) | API and patch tests |

Run checks from the repository root after installing both sets of dependencies.

```bash
(cd frontend && npm run build)
(cd backend && SQL_DATABASE_URL=sqlite+aiosqlite:///:memory: .venv/bin/python -m pytest)
```

</details>

<details>
<summary>Maintainers · Sync the Resume Agent subtree</summary>

The [sync script](scripts/sync_resume_agent.sh) extracts `server/features/resume_agent` from the website repository's `origin/main`, updates its remote `resume-maker` branch with `--force-with-lease`, and pulls the subtree into `backend/features/resume_agent`. This requires write access to the website repository.

```bash
WEBSITE_REPO=../website ./scripts/sync_resume_agent.sh
```

Review the subtree changes and run the checks above before publishing.

</details>

## License

[MIT](LICENSE)
