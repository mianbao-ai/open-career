# 🍞 Resume Maker

**An open-source AI job search copilot by Mianbao Career (面包 Career)**

Start with a resume you can edit in your browser. Our goal is to help you discover roles that fit your experience, understand why they match, and tailor a resume for each application.

- **Available today** · [Local resume editor](#try-the-editor) and [Resume Agent API](#resume-agent-api)
- **On the roadmap** · [Career profiles, automatic job search, and tailored resumes](#roadmap)

## Try the editor

With Node.js and npm installed, run these commands from the repository root.

```bash
cd frontend
npm ci
npm run dev
```

Open <http://localhost:5173>. You can edit the sample resume without an account, a model key, or a running backend. The editor interface is in Chinese.

- Click text in the A4 preview to edit your contact details, summary, experience, projects, education, and skills.
- Reorder or delete work, project, and education entries.
- Choose a professional or minimal layout and one of six accent colors.
- Reload the page to resume editing your draft. The browser stores it in `localStorage`.
- Use your browser's **Print** command to print or save a PDF locally.

> [!IMPORTANT]
> The **Sync**, **Chat**, and **Export PDF** controls depend on the backend. The standalone app does not yet sign in to the Agent API, and the sample document's section order needs to be aligned with the backend. Use browser printing for local PDF output.

## Roadmap

The design centers on **one editable career profile and a separate resume for each opportunity**. Your profile holds your experience and preferences. Each resume highlights the parts that matter for a specific role.

| Milestone | What you'll be able to do |
| --- | --- |
| 1. Standalone setup | Import a PDF or DOCX, configure your model, and use chat and export with your latest edits. |
| 2. Career profile | Review skills and experience extracted from your resume. Correct AI suggestions and add preferences such as location, role, and work style. |
| 3. Automatic job search | Search across configurable sources using your profile. Review deduplicated listings with source links, evidence for each match, and gaps to investigate. |
| 4. Tailored resumes | Paste a job description or select a listing. Review suggested edits one by one and save a job-specific version while keeping your original. |
| 5. Mianbao Career integration | Opt in to ongoing job recommendations and practice interviews based on the role and resume you choose. |

For example, a candidate with CUDA projects could discover inference engineering roles, see which requirements their projects already demonstrate, and decide whether to highlight a benchmark in a tailored resume. If the result is missing, the assistant should ask for it before suggesting a number.

### Local data and optional services

Today, editing saves the draft in the current browser. Sync sends resume data to the configured backend. Agent chat uses a model provider that can receive resume content and conversation history.

We plan to keep profile editing and job search with user-configured sources available in the open-source app. Connecting to **Mianbao Career** will be optional. You'll be able to review what would be shared before transferring a profile, resume, or job description.

## Resume Agent API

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

### Configuration

Set model credentials in the backend environment only. Keep them out of the repository and client-side `VITE_*` variables.

| Variable | Where | Purpose |
| --- | --- | --- |
| `VITE_API_URL` | Frontend | Backend origin for a separate deployment. Defaults to same-origin requests. |
| `SQL_DATABASE_URL` | Backend | Defaults to `sqlite+aiosqlite:///./userauth.db`. |
| `CORS_ORIGINS` | Backend | Comma-separated origins. Defaults to `http://localhost:5173,http://127.0.0.1:5173`. |
| `DEEPSEEK_API_KEY` | Backend | Key for the default DeepSeek chat provider. |
| `ARK_API_KEY` | Backend | Key for chat requests that select Doubao. |

## Development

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
