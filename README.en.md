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
4. Open **模拟面试** from the editor or use the current resume in **快速面试**. Check the job and resume, select 3, 5 or 8 questions and click **开始语音面试**. Grant microphone access to hear the opening question. Choose **文字练习** for text practice.

Speak to interrupt the interviewer. A pause of about a second triggers a follow-up or the next question. Local recognition shows interim captions. Compatible HTTP APIs return a transcript after each utterance. Adjust the speaking rate at the top. Use the bottom controls to mute, open the draggable local camera preview or show the transcript and type an answer. Camera frames stay in the browser.

Say “next question” or use the skip button to save your current answer and advance. Empty answers count as skipped. **返回选择** leaves a session available to resume. The final answer triggers a report. Choose **结束并生成报告** to finish early.

## Models and privacy

Basic search, tracking, manual editing, export and rule-based text practice run without keys. In **模型设置**, choose local speech recognition and synthesis independently or mix either with an OpenAI-compatible API.

### Local speech

Select a model under each speech engine, click **下载模型**, wait for both to show **已安装**, review consent and save. Downloads require GitHub Releases access. Once installed, the models run on CPU without keys or a GPU. Allow a few seconds for the first utterance.

| Interview | Recognition | Synthesis | Total download |
| --- | --- | --- | --- |
| Mandarin | SenseVoice Small INT8 | MeloTTS | ~333 MB |
| English | NVIDIA Parakeet TDT 0.6B v2 INT8 | Piper Lessac INT8 | ~503 MB |

SenseVoice and MeloTTS also support English. Parakeet v2 and Piper Lessac are English only. Select **面试语言** to change the language of questions and follow-ups. Reports are in Chinese. For offline practice, leave chat unconfigured and disable AI questions. When using remote chat, transcripts can be sent for follow-ups and review. A failed local engine never falls back to a speech API.

Models live in `backend/data/voice/` or the Docker data volume. Weights are downloaded separately from the [ASR](https://github.com/k2-fsa/sherpa-onnx/releases/tag/asr-models) and [TTS](https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models) releases of sherpa-onnx. Each model has its own terms. See [model sources](docs/architecture.md#语音模型).

### API configuration

After you enter a URL and API key, the app requests `GET /models` for that service. Search the list or refresh it without sending resume or interview data. Saved keys are reused only for the same service and base URL. For a remote endpoint without authentication, click **获取模型**. If listing is unavailable, type the model ID manually.

Configure the OpenAI-compatible endpoints you need. Enter base URLs including the API version. Keys are optional for local servers without authentication.

| Service | Appended path | Data sent after opt-in |
| --- | --- | --- |
| Chat | `/chat/completions` | Relevant JD, resume, messages and answers. Editor chat uses SSE |
| Speech recognition | `/audio/transcriptions` | Mono 16 kHz WAV utterances. Expects JSON with a text field |
| Speech synthesis | `/audio/speech` | Question or follow-up text. Expects MP3 audio |

See the [environment example](backend/.env.example) for optional defaults. Saved UI settings override environment values. Remote providers may charge for usage. Audio is processed per utterance and is not stored by the app. Response time depends on pause detection, network and inference.

Keep the server on loopback. The local `backend/data/` directory contains unencrypted settings, credentials, applications, resumes and interview snapshots. Delete interview records separately from resume drafts. Do not share this directory.

## Sources

Public feeds include [jobsearchradar](https://github.com/lijiaqi-AI-Product-Manager/job_radar), China Telecom, Nankai University and selected Greenhouse and Lever boards. Check the original posting and [upstream data terms](https://github.com/lijiaqi-AI-Product-Manager/job_radar/blob/main/docs/DATA-LICENSE.md) before using third-party content. The repository ships code under MIT and no third-party vacancy database. The workflow draws inspiration from [Career Ops](https://github.com/career-ops-hq/career-ops).
