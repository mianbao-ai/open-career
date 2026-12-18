# Open Career

[中文](README.md) · [Architecture and checks](docs/architecture.md) · [MIT](LICENSE)

Open Career is a local, single-user job search workspace by Mianbao Career. Search openings, tailor a resume to a specific job description, then practice an interview using that resume and the same job description. The user interface is in Chinese.

![Review individual changes and edit an A4 resume](docs/resume.png)

## Run locally

Use Linux, macOS or WSL with Node 20+, npm and [uv](https://docs.astral.sh/uv/) or Python 3.12 with venv.

```bash
git clone https://github.com/mianbao-ai/open-career.git
cd open-career
./start.sh
```

Open [localhost:8765](http://127.0.0.1:8765). To run in Docker, use `docker compose up --build` from the repository root. The container stores its workspace in the named volume `career-data`. Use `host.docker.internal` for compatible services reachable on the host.

## Try the workflow

1. In **岗位发现**, open **数据源** to sync a public feed, or **导入岗位** to paste a JD or import CSV/XLSX. The domestic index may download over 150 MB. Filter by location, keywords, source or hiring track. Bookmark jobs and track applications. Apply on the employer's site.
2. Choose **定制简历** to upload a text PDF, DOCX or TXT, start from scratch, or tailor a separate copy of an existing draft. Select a resume under **我的简历** to sort listings by shared skill terms.
3. Edit inline, adjust the layout, review individual changes and export PDF or Word. Seven layouts are available. PDF export uses Chrome when available, with LibreOffice or a built-in layout as fallbacks. Pagination may differ.
4. Choose **模拟面试** for 3, 5 or 8 questions. Type or enable the microphone. Speech interrupts playback. After a pause, the browser sends the utterance for transcription. **下一题** saves the answer and moves on, counting blank answers as skipped. **完成面试** produces a review. Reopen sessions in **快速面试**.

## Models and privacy

Basic search, tracking, manual editing, export and rule-based text practice run without keys. For AI features, open **模型设置** and configure the three OpenAI-compatible endpoints independently. Enter base URLs including the API version. Keys are optional for local servers without authentication.

| Service | Appended path | Data sent after opt-in |
| --- | --- | --- |
| Chat | `/chat/completions` | Relevant JD, resume, messages and answers. Editor chat uses SSE |
| Speech recognition | `/audio/transcriptions` | Mono 16 kHz WAV utterances. Expects JSON with a text field |
| Speech synthesis | `/audio/speech` | Question or follow-up text. Expects MP3 audio |

See the [environment example](backend/.env.example) for optional defaults. Saved UI settings override environment values. Remote providers may charge for usage. Audio is processed per utterance and is not stored by the app. Response time depends on pause detection, network and inference.

Keep the server on loopback. The local `backend/data/` directory contains unencrypted settings, credentials, applications, resumes and interview snapshots. Delete interview records separately from resume drafts. Do not share this directory.

## Sources

Public feeds include [jobsearchradar](https://github.com/lijiaqi-AI-Product-Manager/job_radar), China Telecom, Nankai University and selected Greenhouse and Lever boards. Check the original posting and [upstream data terms](https://github.com/lijiaqi-AI-Product-Manager/job_radar/blob/main/docs/DATA-LICENSE.md) before using third-party content. The repository ships code under MIT and no third-party vacancy database. The workflow draws inspiration from [Career Ops](https://github.com/career-ops-hq/career-ops).
