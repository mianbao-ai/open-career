# 架构与开发

Open Career 面向单台电脑上的一位求职者。一个 FastAPI 进程提供本地 API 和编译后的 React 应用。部署时使用一个 worker，采集互斥锁与面试轮次控制都在该进程中。岗位、简历和面试记录各用独立 SQLite 文件，将大批量岗位更新的写锁与编辑、面试分开。

```mermaid
flowchart LR
    C[公开源和手动导入] --> J[(岗位索引)]
    J --> B[按订阅定时扫描]
    B --> Q[机会收件箱]
    Q --> S
    E --> M[选中简历的技能和项目]
    M --> S
    J --> S[筛选和匹配]
    S --> U[(收藏和投递进度)]
    S --> D[岗位目标和 JD 快照]
    R[上传或手写经历] --> E[简历工作台]
    D --> E
    E --> P[审阅建议和编辑]
    P --> A[Word 和 PDF]
    P --> I[JD 和简历内容快照]
    I --> T[面试轮次控制]
    T --> V[转写和追问]
    V --> T
    T --> F[报告与历史]
```

## 关键取舍

| 原有问题 | 当前方案 | 局限 |
| --- | --- | --- |
| 取回全量岗位与正文后在浏览器筛选 | SQLite FTS5 trigram、服务端分页，选中后再加载正文 | 少于三个字符的包含查询可能扫描更多记录 |
| 每次更新都写入相同岗位 | 使用稳定标识、变化检测和批量事务 | 相关职位的多个不同链接仍可能重复 |
| 单份草稿、网站登录、支付和外部服务耦合 | 每份简历对应一个本机会话，使用同一文档结构和编辑补丁 | 无多人隔离，部署限本机 |
| 独立解析和排版逻辑容易漂移 | 统一使用 mapping.py，预览与导出共享 resume_layout.json | 浏览器、Word 和内置 PDF 排版引擎仍有差异 |
| 简历和岗位内容跨页面传递容易串岗 | 创建简历时保存岗位来源和 JD，开始面试时冻结最新 JD 和经历 | 后续岗位更新不会自动覆盖既有快照 |
| 语音回答与手动切题可能发生竞争 | 在浏览器检测发声、停止播放，服务端先记回答，按题号和版本接收模型结果 | 噪声与设备回声会影响停顿判断 |

## 模块边界

后端采用模块化单体。`backend/main.py` 创建应用、注册路由和同源保护，`backend/core` 负责生命周期、路由装配与跨业务查询。`core/listings.py` 在同一个 SQLite 读事务里组合岗位、投递状态和雷达命中记录，供岗位发现、收藏、投递和收件箱共用。

`backend/features/` 按业务职责划分，前端的「情报收集、准备、进度管理」可以复用同一份岗位和简历：

| 目录 | 职责 |
| --- | --- |
| `jobs/` | 导入和更新岗位、维护正文索引、提供可复用的岗位筛选条件。 |
| `radar/` | 管理订阅、执行到期扫描、记录命中批次和用户的已读与忽略操作。 |
| `applications/` | 保存收藏、投递阶段、备注和跟进时间。更新岗位来源不会改写这些数据。 |
| `memory/` | 从用户选中简历的项目经历中提取项目名和技能依据，不读取代码仓库或编程助手的聊天历史。 |
| `profile/` | 从简历内容生成当前求职者的文本、技能和项目摘要，不把目标 JD 当作个人能力。 |
| `matching/` | 用同一套技能词表处理岗位和简历。按重合技能数排序，不推断录用概率。 |
| `resumes/` | 从岗位和材料创建草稿，负责 SSE、版本检查、建议审阅和导出。改写先生成提案，可部分采纳或拒绝。 |
| `interviews/` | 冻结面试材料，按题号和版本校验异步结果，处理追问、语音、报告和历史。 |

`backend/agents/` 放简历提示词、改写技能和面试练习逻辑。`backend/integrations/` 对接岗位渠道和模型服务，模型设置查询不返回密钥，改地址时不迁移密钥。`backend/infrastructure/` 提供数据库连接与后台调度。`frontend/src/radar/` 分开显示收件箱和订阅管理，与岗位发现共用 `frontend/src/jobs/Detail.tsx`。

### 升级已有工作区

先停止旧服务并备份 `backend/data/`（Docker 部署备份 `career-data` 卷），再启动新版。首次启动时，程序在 `jobs.sqlite` 的同一事务中创建 `applications` 表并复制旧 `jobs` 表的收藏、阶段、备注和跟进时间。之后只读写新表，重启不会重新导入过期值。旧列保留但不再同步，**不要让新旧服务同时使用同一数据目录**。如需回退，请先停机并恢复升级前的备份。

## 岗位雷达

首次使用时创建订阅，之后默认进入机会收件箱。`/api/radar/subscriptions` 提供订阅与扫描操作，`POST /api/radar/inbox` 按岗位 ID 合并多条订阅的命中结果，支持分页、按订阅筛选和查看未读或已忽略的岗位。保留 `/api/jobs/radars` 和 `/api/jobs/search` 的 `radar_id` 查询，供旧客户端使用。

`core/lifespan.py` 初始化数据库后启动调度线程，创建、启用和手动扫描会唤醒线程，空闲时每分钟检查一次。规则按上次完成时间间隔 1、6、12 或 24 小时运行。关闭浏览器不影响扫描；本地服务停机时不运行，重启后每条过期规则只补扫一次。暂停后仍可手动扫描，不会重新开启定时任务。

默认只查本地岗位库。选定公开来源后，每轮先通过 `features/jobs/feeds.py` 更新该来源，再只匹配这个来源的岗位。同批到期的同源规则共用一次采集，与手动更新及原文读取共享互斥锁。网络请求期间不持有数据库写锁。来源失败时保留上次匹配，下个周期重试。扫描不调用大模型，也不提交申请。

`jobs.sqlite` 中的 `radars` 保存规则、下次执行时间和已读批次，`radar_hits` 按订阅和岗位 ID 记录首次及最近命中的批次，不复制 JD。全部标为已读只处理页面已知的批次，不会覆盖后来扫描到的机会。单个岗位的已读和忽略操作由 `radar_feedback` 跨订阅保存，恢复后仍为已读。更改筛选条件会重建该订阅的匹配记录，删除订阅不影响原岗位、收藏与投递。

## 实时面试

点击开始时初始化 AudioContext。进入房间后，浏览器通过同源 WebSocket `/api/interviews/{key}/live` 与本机后端双向传输语音。服务端校验来源、面试状态、模型配置和授权。在开发或代理部署时需要透传 WebSocket 升级请求和原始 Host。

- AudioWorklet 每 40 毫秒输出一帧 16 kHz 单声道 PCM16。检测到约 120 毫秒连续发声时，本地立即停播，发送取消指令，并连同短暂预录的开头发送语音帧。静音约 920 毫秒触发收尾。
- 本机识别约每秒更新一次临时字幕。长回答在第 8 至 10 秒内选较安静的切分点，保留后半段继续识别。兼容 HTTP 接口每次发言仅在收尾时请求一次转写，避免重复提交。只有最终转写进入问答记录。
- 提问按短句合成，音频带播放序号。打断后丢弃迟到的音频及解码结果。手动切题会先等待已有转写，再按题号提交回答。模型追问在提交之后生成，版本过期的结果不会推进面试。
- 麦克风与连接断开时可以改用文字或重新连接。退出时关闭媒体轨道和语音连接。摄像头只绑定本地预览元素。

## 语音模型

识别和合成各自有独立的引擎字段。旧配置默认为 `api`，切换本机引擎保留已有地址和密钥。启用前需确认数据用途。每次请求只读取一次配置，本机推理失败会返回错误。转写文本能作为回答进入面试记录和所选对话服务，应用不保存原始音频。

`backend/integrations/model_providers/voice_models.py` 维护固定包名、大小、SHA-256 和必需文件列表。安装器仅从 sherpa-onnx 发布页获取指定包，在临时目录校验、解压后再移入模型目录。下载进度在单进程内共享。重启后通过模型文件判断安装状态。可在服务启动前设置 `VOICE_MODEL_DIR` 指定模型根目录。

| ID | 来源 | 说明 |
| --- | --- | --- |
| `sensevoice` | [ASLP-lab SenseVoice Small 粤语版本](https://huggingface.co/ASLP-lab/WSYue-ASR/tree/main/sensevoice_small_yue) | 2025-09-09 INT8 识别包 |
| `parakeet-v2` | [NVIDIA Parakeet TDT 0.6B v2](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v2) | sherpa-onnx 导出和量化，[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `melo` | [MeloTTS](https://github.com/myshell-ai/MeloTTS) | 中英双语包的完整 model.onnx |
| `piper` | [Piper Lessac medium](https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/lessac/medium) | 美式英语，INT8，数据集说明见包内 MODEL_CARD |

`backend/features/interviews/local_voice.py` 为识别和合成各自按需启动一个 CPU 推理进程。每类模型各缓存一个。已开始的合成计算可能在打断后才结束，不会占用识别进程。合成返回单声道 WAV，浏览器和 API 模式共用打断与切题逻辑。依赖固定在支持包内 eSpeak 数据的 sherpa-onnx 1.13.8，升级前请运行两组真实语音测试。

## 开发与检查

使用 Python 3.12、SQLite 3.34+（含 FTS5）、Node 20+。以下命令在仓库根目录执行。首次先运行 `./start.sh` 完成安装，按 Ctrl+C 停止服务。

```bash
uv pip install --python backend/.venv/bin/python pytest
backend/.venv/bin/python -m pytest backend -q
npm --prefix frontend run build
frontend/node_modules/.bin/playwright install chromium
node frontend/tests/journey.mjs
```

无 uv 时用 `backend/.venv/bin/python -m pip install pytest`。需要热更新时，先在 backend 目录执行 `.venv/bin/python -m uvicorn main:app --reload`，再从根目录执行 `npm --prefix frontend run dev`。开发服务器将 API 代理到本机 8000 端口。

浏览器测试在临时目录启动独立服务，使用合成 JD、模拟模型、模拟麦克风和音频。覆盖从导入到报告、已采纳修改传递、语音打断、追问、自动和手动切题、摄像头与麦克风释放、拒绝授权后重试、重载记录与窄屏。不会使用真实模型配额，不能反映实际供应商准确率和端到端延时。用 `CAPTURE_DIR` 可输出合成数据截图及导出样本。

在默认模型目录安装对应组合后，还可以运行真实 CPU 语音测试。测试会把本机 TTS 生成的回答送入模拟麦克风，通过浏览器采集、打断朗读、等待静音、实际转写并断言报告中的回答。对话模型继续用本地测试服务，并检查语音 API 调用数为零。

```bash
LOCAL_VOICE=zh node frontend/tests/journey.mjs
LOCAL_VOICE=en node frontend/tests/journey.mjs
```

新增采集器时，请保留原文链接、来源、读取时间和访问间隔。通过临时库检查空结果不会误下架，重复同步不会清空投递记录。提交问题时请使用合成材料，避免附上数据库、密钥或真实简历。
