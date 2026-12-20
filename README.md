<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/wordmark-dark.svg">
    <img src="docs/wordmark-light.svg" width="284" alt="Open Career">
  </picture>
</p>

<p align="center"><strong>陪你做项目的 Agent，也应该帮你找工作。</strong></p>

<p align="center">让它从项目记忆中找出与岗位最相关的经历，帮你在简历和面试中讲清自己的贡献。</p>

<p align="center">
  <a href="https://github.com/mianbao-ai/open-career/actions/workflows/check.yml"><img src="https://github.com/mianbao-ai/open-career/actions/workflows/check.yml/badge.svg?branch=main" alt="主分支 CI 状态"></a>
</p>

<p align="center"><strong>简体中文</strong> &nbsp;·&nbsp; <a href="README.en.md" lang="en">English</a></p>

<p align="center">
  <a href="#快速开始">快速开始</a> &nbsp;·&nbsp;
  <a href="#试一个岗位">试一个岗位</a> &nbsp;·&nbsp;
  <a href="#模型与隐私">模型与隐私</a> &nbsp;·&nbsp;
  <a href="docs/architecture.md">开发指南</a> &nbsp;·&nbsp;
  <a href="https://mianbaolab.com/">专业版</a>
</p>

<p align="center">
  <a href="docs/resume.png"><img src="docs/resume.png" width="920" alt="Open Career 简历工作台：左侧逐项对比原文与建议，右侧预览搜索后端工程师的简历"></a>
</p>
<p align="center"><sub>左侧审阅改写建议，右侧编辑简历。截图使用虚构资料和模拟模型。</sub></p>

## 快速开始

**不用注册，也不需要 API 密钥。** 先在本机筛选岗位、编辑和导出简历、做文字面试。需要 AI 改写或语音练习时，再配置相应的模型。

在 macOS、Linux 或 Windows 的 WSL 中，准备好 Git、Node.js 20+ 和 npm，以及 [uv](https://docs.astral.sh/uv/) 或带 `venv` 的 Python 3.12。

```bash
git clone https://github.com/mianbao-ai/open-career.git
cd open-career
./start.sh
```

首次启动需要联网安装依赖。服务启动后，打开 **[本地工作台](http://127.0.0.1:8765/)**。

<details>
<summary><strong>使用 Docker、切换端口或重建前端</strong></summary>

使用 Docker 时，克隆仓库后在根目录运行以下命令，替代 `./start.sh`：

```bash
docker compose up --build
```

访问地址不变，数据保存在命名卷 `career-data`。连接宿主机上的模型时，用 `host.docker.internal` 代替 `localhost`，并确认服务允许容器访问。

使用启动脚本时，`PORT=8766 ./start.sh` 可更换端口，`./start.sh --build` 可强制重建前端。

</details>

## 试一个岗位

仓库内的 [示例岗位表](docs/sample-jobs.csv) 包含 6 个虚构职位。打开 **岗位发现 → 导入岗位 → 从 CSV 或 XLSX 批量导入**，选择 `docs/sample-jobs.csv`，点击 **导入表格**。搜索「搜索后端工程师」即可跟着下面的例子操作。

### 01 · 情报收集

这份岗位描述要求跟踪检索延迟。先在 **岗位发现** 查看职责和要求，再点 **收藏**，就能在 **我的收藏** 找回它。选好一份简历后，切换到 **简历关键词匹配**，可以按技能词重合数排序。这个数字不代表录用概率。

打开 **岗位雷达**，求职方向填「搜索」，工作城市填「杭州」，点击 **订阅并扫描**。示例表中有两个岗位符合条件。雷达默认只扫描本地岗位库，可在 **高级设置** 中选择联网更新的公开来源。定时扫描需要本地服务保持运行。

<details>
<summary>查看岗位列表、筛选条件和完整岗位描述</summary>

![岗位发现：在六个示例岗位中查看远岫数据的搜索后端工程师职位](docs/jobs.png)

也可以在 **导入岗位** 粘贴企业名称、岗位名称和岗位描述（JD），或通过 **数据源** 手动更新公开渠道。国内企业索引首次下载可能超过 150 MB。

</details>

### 02 · 准备

在岗位详情点 **定制简历**。上传可选中文字的 PDF、DOCX 或 TXT，直接粘贴经历，或选择 **从零开始**。选择 **使用已有简历** 会创建独立副本，原稿不变。

例如，候选人的项目记录里已经有一组延迟数据。与其只写「参与索引性能优化」，不如写清楚做了什么、怎么验证：

> 分析慢查询日志，调整分词和缓存策略，在相同测试流量下将检索 P95 延迟从 320 ms 降至 180 ms。

可以直接编辑，也可以配置对话模型后点 **诊断匹配** 或 **按 JD 改写**。逐项核对建议，修改或采纳后再导出 Word 或 PDF。只使用自己能解释、能核实的经历和数字。

接着点 **模拟面试**。面试会沿用这份 JD 和简历。选择中文或英语、3 / 5 / 8 题，开始 **文字练习** 或 **语音面试**。上面的例子就可以练习回答：「怎样保证两次延迟测试的流量可比？」

<details>
<summary>查看全屏语音面试、字幕和复盘方式</summary>

![全屏语音面试：面试官追问、实时对话和麦克风控制](docs/voice.png)

允许麦克风后，直接开口即可打断朗读。停顿约一秒，面试官会追问或切题。本机识别可显示临时字幕，语音 API 通常在每段发言结束后返回转写。可以调节语速、静音，或打开 **对话记录** 打字回答。

说「下一题」或点击切题按钮可保存当前回答并前进，空白题记为未作答。**返回选择** 后可稍后继续。最后一题答完会生成报告，也可以提前 **结束并生成报告**。在 **快速面试 → 练习记录** 查看历史报告。复盘使用中文。

</details>

### 03 · 进度管理

在岗位详情点 **加入投递**，岗位会进入 **投递管理**，初始状态为「待投递」。**这一步不会替你提交申请。** 请在招聘方网站完成投递，再更新为「已投递」。收到面试邀请后，改为「面试」，在备注里记下时间和要准备的项目。

<details>
<summary>查看投递进度、筛选和跟进备注</summary>

![投递管理：按阶段筛选岗位，记录技术一面的时间和准备事项](docs/applications.png)

可按待投递、已投递、笔试、面试、录用、未通过、已撤回筛选，也可以按最近跟进时间排序。

</details>

## 模型与隐私

Open Career 是单人本地应用。**是否把资料发给外部服务，取决于你在「模型设置」中选了什么，并实际启用了哪些功能。** 对话、语音识别和语音合成可以独立配置。

| 使用方式 | 需要什么 | 数据去向 |
| --- | --- | --- |
| 手动编辑、投递跟踪、文字练习 | 无需模型 | 基础解析、规则出题和统计在本机运行 |
| 本机语音练习 | 下载识别与合成模型 | 语音在本机处理。另启远程 AI 复盘时，回答文本会发给对话服务 |
| AI 改写、追问和复盘 | 本地或远程对话模型 | 所选服务会收到本次操作涉及的 JD、简历、对话或回答 |

<details>
<summary><strong>本机语音</strong> · 下载模型与离线练习</summary>

在 **模型设置** 分别选择识别和合成引擎，点 **下载模型**。两项显示已安装后，核对数据使用范围并保存。首次下载需要访问 GitHub Releases，之后可用 CPU 推理，无需密钥或 GPU。首次加载可能需要几秒。

| 练习语言 | 语音识别 | 语音合成 | 合计下载量 |
| --- | --- | --- | ---: |
| 中文 | SenseVoice Small INT8 | MeloTTS | 约 333 MB |
| 英语 | NVIDIA Parakeet TDT 0.6B v2 INT8 | Piper Lessac INT8 | 约 503 MB |

第一组也支持英语，第二组仅支持英语。离线练习时留空对话服务，关闭 **使用 AI 出题、追问和复盘**。本机语音出错时不会自动切换到远程语音 API。

模型保存在 `backend/data/voice/` 或 Docker 数据卷中。权重来自 sherpa-onnx 的[识别模型库](https://github.com/k2-fsa/sherpa-onnx/releases/tag/asr-models)和[合成模型库](https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models)，各有许可条款。详见[语音模型](docs/architecture.md#语音模型)。

</details>

<details>
<summary><strong>兼容 API</strong> · 服务地址、模型列表与请求内容</summary>

在 **模型设置** 填写 OpenAI 兼容服务的 API 根地址，例如 `http://localhost:11434/v1`，以及服务要求的密钥。无需认证的本地服务可留空密钥。模型名称和音色须与服务支持的值一致。

输入地址和密钥后，应用会请求 `GET /models`。列表支持搜索和刷新，请求不含简历或面试内容。已保存的密钥只在同一服务地址复用。无密钥的远程服务可点 **获取模型**，不提供列表时可手动填写模型名。

| 服务 | 自动追加路径 | 发送和接收的内容 |
| --- | --- | --- |
| 对话 | `/chat/completions` | 发送相关岗位、简历、对话或回答。编辑器使用 SSE 流式接收回复 |
| 语音识别 | `/audio/transcriptions` | 逐段上传 16 kHz 单声道 WAV，读取 JSON 的 `text` 字段 |
| 语音合成 | `/audio/speech` | 发送题目或追问文字，接收 MP3 音频 |

首次启用前需确认数据使用范围。远程服务可能收费。也可以按[配置示例](backend/.env.example)设置 `backend/.env`，界面保存的配置优先。

</details>

> [!IMPORTANT]
> `backend/data/` 含明文配置和密钥、岗位、简历及面试快照。请勿公开此目录或将服务暴露到公网。应用不保存原始录音，摄像头画面仅在浏览器预览。删除简历不会删除面试快照，请在 **快速面试** 中单独删除记录。

## 常见问题

<details>
<summary>为什么「快速面试」里没有开始按钮？</summary>

先在岗位详情中 **定制简历**，或在 **我的简历** 选一份已有目标岗位的简历。确认岗位描述和简历都有内容。语音面试还需要配置识别与合成，文字练习不需要。

</details>

<details>
<summary>扫描件能导入吗？导出的 PDF 和预览会完全一致吗？</summary>

扫描件请先做 OCR，或直接粘贴文字。本机解析器按常见中文标题整理经历，导入后请核对。编辑器提供七种模板，支持模块排序、照片、主题色、行距和撤销。PDF 优先使用 Chrome 或 Chromium 导出，回退到 LibreOffice 或内置排版时分页可能不同。

</details>

## 数据来源与贡献

公开岗位来源包括 [jobsearchradar](https://github.com/lijiaqi-AI-Product-Manager/job_radar)、中国电信、南开大学及部分 Greenhouse 和 Lever 招聘页。仓库不分发第三方岗位数据库。使用前请阅读[上游数据说明](https://github.com/lijiaqi-AI-Product-Manager/job_radar/blob/main/docs/DATA-LICENSE.md)，投递前核实招聘原文和截止时间。

欢迎贡献数据源、简历模板和语音兼容性改进。请按[开发指南](docs/architecture.md#开发与检查)运行检查，[反馈问题](https://github.com/mianbao-ai/open-career/issues)时只附虚构或脱敏资料。

<p align="center"><sub>由面包 Career 开源 · 工作流参考 <a href="https://github.com/career-ops-hq/career-ops">Career Ops</a> · <a href="LICENSE">MIT 许可证</a> · <a href="README.en.md">English</a></sub></p>
