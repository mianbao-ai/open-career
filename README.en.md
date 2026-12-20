<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/wordmark-dark.svg">
    <img src="docs/wordmark-light.svg" width="284" alt="Open Career">
  </picture>
</p>

<p align="center"><strong>The agent that helped you build your projects should help you find your next job.</strong></p>

<p align="center">Let it draw on project memory to highlight your most relevant work on your resume and in interviews.</p>

<p align="center">
  <a href="https://github.com/mianbao-ai/open-career/actions/workflows/check.yml"><img src="https://github.com/mianbao-ai/open-career/actions/workflows/check.yml/badge.svg?branch=main" alt="CI status on main"></a>
</p>

<p align="center"><a href="README.md" lang="zh-CN">简体中文</a> &nbsp;·&nbsp; <strong>English</strong></p>

<p align="center">
  <a href="#quick-start">Quick start</a> &nbsp;·&nbsp;
  <a href="#try-a-sample-job">Try a sample job</a> &nbsp;·&nbsp;
  <a href="#models-and-privacy">Models and privacy</a> &nbsp;·&nbsp;
  <a href="docs/architecture.md">Developer guide (中文)</a> &nbsp;·&nbsp;
  <a href="https://mianbaolab.com/">Pro</a>
</p>

<p align="center">
  <a href="docs/resume.png"><img src="docs/resume.png" width="920" alt="Open Career resume editor showing a proposed change alongside a resume tailored to a search engineering role"></a>
</p>
<p align="center"><sub>Review changes on the left and edit the resume on the right. Screenshots use fictional data and a simulated model.</sub></p>

## Quick start

**No account or API key required.** Search jobs, track applications, edit and export resumes, and practice with text before setting up any models. The interface is in Chinese. Interview questions and follow-ups are available in English and Chinese.

On macOS, Linux, or Windows with WSL, install Git, Node.js 20+ with npm, and either [uv](https://docs.astral.sh/uv/) or Python 3.12 with `venv`.

```bash
git clone https://github.com/mianbao-ai/open-career.git
cd open-career
./start.sh
```

The first run downloads dependencies. Once the server starts, open **[your local workspace](http://127.0.0.1:8765/)**.

<details>
<summary><strong>Run with Docker, change the port, or rebuild the frontend</strong></summary>

For Docker, clone the repository and run this from its root instead of `./start.sh`:

```bash
docker compose up --build
```

The address stays the same. Docker stores your workspace in the `career-data` volume. To reach a model running on the host, use `host.docker.internal` instead of `localhost` and allow connections from the container.

With the startup script, use `PORT=8766 ./start.sh` to change ports or `./start.sh --build` to force a frontend rebuild.

</details>

## Try a sample job

The [sample CSV](docs/sample-jobs.csv) contains six fictional openings. Go to **岗位发现** (Discover) → **导入岗位** (Import) → **从 CSV 或 XLSX 批量导入** (Bulk import). Choose `docs/sample-jobs.csv` and click **导入表格**. Search for `搜索后端工程师` (Search Backend Engineer) to follow along.

### 01 · Research opportunities

The sample role calls for someone who can monitor search latency. Read the requirements in **岗位发现**, then click **收藏** to keep the job in **我的收藏** (Bookmarks). Once you select a resume, choose **简历关键词匹配** to sort jobs by shared skill terms. The count measures keyword overlap, not your odds of getting hired.

Open **岗位雷达** (Job Radar), enter `搜索` for the role and `杭州` for the city, then click **订阅并扫描** (Subscribe and scan). Two sample jobs match. Radar scans your local job database by default. To refresh a public source, select one under **高级设置** (Advanced settings). Scheduled scans require the local server to be running.

<details>
<summary>See the job list, filters, and full job description</summary>

![Job discovery with six sample positions and the search engineering role selected](docs/jobs.png)

To add your own role, enter the company, title, and job description under **导入岗位**. You can also refresh a public feed under **数据源** (Sources). The initial download for the Chinese company index can exceed 150 MB.

</details>

### 02 · Prepare your resume and interview

Click **定制简历** (Tailor resume) in the job details. Upload a text-based PDF, DOCX, or TXT, paste your experience, or choose **从零开始** (Start from scratch). **使用已有简历** (Use an existing resume) creates an independent copy and preserves the original.

In the example, the candidate already has latency measurements in their project notes. Instead of saying “helped optimize the search index,” they can explain what changed and how they measured it:

> Analyzed slow queries and tuned tokenization and caching, reducing P95 search latency from 320 ms to 180 ms under the same test load.

Edit directly, or connect a chat model to **诊断匹配** (Check fit) or **按 JD 改写** (Rewrite for this job). Review each suggestion, edit or accept it, then export to Word or PDF. Only use claims and numbers you can verify.

Click **模拟面试** (Mock interview) to practice with the same job description and resume. Choose English or Chinese and 3, 5, or 8 questions. Select **文字练习** (Text practice) or **开始语音面试** (Voice interview). One question worth rehearsing for this role: “How did you keep the test load comparable between runs?”

<details>
<summary>See the full-screen voice interview, captions, and review controls</summary>

![Full-screen voice interview with a follow-up question, live dialogue, and microphone controls](docs/voice.png)

Allow microphone access and speak to interrupt the interviewer. A pause of about a second prompts a follow-up or the next question. Local recognition shows partial captions. Speech APIs return a transcript after each utterance. You can adjust speech speed, mute the microphone, or open **对话记录** (Transcript) to type an answer.

Say “next question” or use the skip button to save your answer and advance. Blank answers count as skipped. **返回选择** lets you resume later. The last answer triggers a report, or you can finish early with **结束并生成报告**. Find previous reports in **快速面试 → 练习记录** (Interview history). Reports are in Chinese.

</details>

### 03 · Track applications

Click **加入投递** (Add to tracker) to list the job under **投递管理** (Applications) as **待投递** (To apply). **This does not submit an application.** Apply on the employer's site, then update the status to **已投递** (Applied). Once invited, switch to **面试** (Interview) and note the date and projects to discuss.

<details>
<summary>See application stages, filters, and follow-up notes</summary>

![Application tracker showing a technical interview and preparation notes](docs/applications.png)

Filter by stage: to apply, applied, assessment, interview, offer, rejected, or withdrawn. Sort by latest activity to pick up where you left off.

</details>

## Models and privacy

Open Career is a single-user local application. **What leaves your computer depends on the services you select and the features you use.** Configure chat, speech recognition, and speech synthesis independently under **模型设置** (Model settings).

| Workflow | Requirements | Where the data goes |
| --- | --- | --- |
| Manual editing, tracking, text practice | No model | Basic parsing, rule-based questions, and practice statistics run locally |
| Local voice practice | Download speech models | Audio stays local. If you also enable remote AI review, the chat provider receives transcripts |
| AI rewrites, follow-ups, and reviews | Local or remote chat model | The selected service receives relevant job details, resume content, messages, or answers |

<details>
<summary><strong>Local speech</strong> · Download models and practice offline</summary>

In **模型设置**, select a recognition engine and a synthesis engine. Click **下载模型** (Download model) for each. Once both show **已安装** (Installed), review the data-sharing settings and save. Downloads require access to GitHub Releases. Inference runs on CPU without keys or a GPU. The first utterance may take a few seconds.

| Interview language | Recognition | Synthesis | Total download |
| --- | --- | --- | ---: |
| Mandarin | SenseVoice Small INT8 | MeloTTS | ~333 MB |
| English | NVIDIA Parakeet TDT 0.6B v2 INT8 | Piper Lessac INT8 | ~503 MB |

The first pair also supports English. The second is English only. To practice offline, leave chat unconfigured and disable **使用 AI 出题、追问和复盘** (AI questions, follow-ups, and review). Local speech errors never trigger an automatic switch to a remote speech API.

Models live in `backend/data/voice/` or the Docker volume. Weights come from the sherpa-onnx [ASR](https://github.com/k2-fsa/sherpa-onnx/releases/tag/asr-models) and [TTS](https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models) releases. Each has its own license. See [model sources](docs/architecture.md#语音模型).

</details>

<details>
<summary><strong>Compatible APIs</strong> · Base URLs, model discovery, and request data</summary>

In **模型设置**, enter the base URL for each OpenAI-compatible service, such as `http://localhost:11434/v1`, and its API key if required. Use model IDs and voices supported by that service.

After you enter a URL and key, the app requests `GET /models`. You can search or refresh the list without sending resume or interview content. Saved keys are reused only for the same service and base URL. For unauthenticated remote services, click **获取模型** (Fetch models). If the service cannot list models, enter the ID manually.

| Service | Appended path | Request and response |
| --- | --- | --- |
| Chat | `/chat/completions` | Relevant job details, resume content, messages, or answers. The editor streams replies over SSE |
| Speech recognition | `/audio/transcriptions` | Sends each utterance as mono 16 kHz WAV and reads the JSON `text` field |
| Speech synthesis | `/audio/speech` | Sends question or follow-up text and receives MP3 audio |

Review the data-sharing settings before enabling a service. Remote providers may charge for usage. For optional defaults, see the [environment example](backend/.env.example). Settings saved in the app take precedence over `backend/.env`.

</details>

> [!IMPORTANT]
> `backend/data/` contains unencrypted settings and keys, jobs, resumes, and interview snapshots. Keep this directory private and the server on loopback. The app does not store raw recordings. Camera previews stay in your browser. Deleting a resume does not delete its interview snapshots. Remove those separately in **快速面试**.

## FAQ

<details>
<summary>Why is there no start button in 快速面试 (Quick interview)?</summary>

Use **定制简历** in the job details, or select a resume linked to a job in **我的简历** (My resumes). Check that the job description and resume both contain text. Voice interviews require recognition and synthesis. Text practice does not.

</details>

<details>
<summary>Can I import a scan? Will the exported PDF match the preview?</summary>

Run OCR on scanned documents first, or paste the text. Local parsing recognizes common Chinese section headings, so check the imported fields. The editor supports seven templates, section reordering, photos, colors, line spacing, and undo. PDF export prefers Chrome or Chromium. Pagination may differ with LibreOffice or the built-in fallback.

</details>

## Sources and contributions

Public feeds include [jobsearchradar](https://github.com/lijiaqi-AI-Product-Manager/job_radar), China Telecom, Nankai University, and selected Greenhouse and Lever boards. No third-party job database ships with the repository. Review the [upstream data terms](https://github.com/lijiaqi-AI-Product-Manager/job_radar/blob/main/docs/DATA-LICENSE.md) and verify the original posting and deadline before applying.

Contributions to job sources, resume templates, and speech compatibility are welcome. Run the [development checks](docs/architecture.md#开发与检查) and use synthetic or redacted data when [reporting issues](https://github.com/mianbao-ai/open-career/issues).

<p align="center"><sub>Open source by Mianbao Career · Workflow inspired by <a href="https://github.com/career-ops-hq/career-ops">Career Ops</a> · <a href="LICENSE">MIT License</a> · <a href="README.md">简体中文</a></sub></p>
