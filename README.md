# Open Career

[English](README.en.md) · [架构与开发](docs/architecture.md) · [MIT](LICENSE)

一款在自己电脑上运行的中文求职工作台。找到感兴趣的岗位后，可以用同一份 JD 制作简历、练习语音面试，再根据复盘调整简历。由面包 Career 开源。

![岗位定制简历，左侧逐项审阅修改建议，右侧编辑 A4 预览](docs/resume.png)

## 快速开始

在 macOS、Linux 或 Windows 的 WSL 中安装 Node.js 20+、npm 和 [uv](https://docs.astral.sh/uv/)。已有 Python 3.12 和 venv 时也可直接运行。

```bash
git clone https://github.com/mianbao-ai/open-career.git
cd open-career
./start.sh
```

打开 [本地工作台](http://127.0.0.1:8765)。首次运行需要联网安装依赖。可用 `PORT=8766 ./start.sh` 换端口，用 `./start.sh --build` 重建前端。

使用 Docker 时，在仓库根目录运行 `docker compose up --build`。端口相同，数据保存在命名卷 `career-data`。连接宿主机模型时使用 `host.docker.internal`，确保服务接受来自容器的连接。

## 第一次使用

1. **找到岗位**。打开「岗位发现 → 数据源」手动更新一个公开渠道，或点「导入岗位」粘贴公司、职位和 JD。也支持 CSV / XLSX。首次更新国内企业索引可能下载超过 150 MB。按关键词、城市、招聘类型、来源和截止日期筛选，收藏或加入投递表。实际投递请打开原文。
2. **准备简历**。在岗位详情点「定制简历」。核对 JD，上传可复制文字的 PDF、DOCX、TXT，或从零填写。扫描件需要先做 OCR。在「我的简历」可以指定搜索用的简历，回到岗位页选择「简历关键词匹配」。排序依据是技能词重合数。
3. **针对 JD 修改**。从已有简历创建副本可保留原稿。使用「诊断匹配」「按 JD 改写」或对话补充事实。逐项勾选建议，可先改写建议再接受。支持七种模板、模块排序、照片、行内编辑、撤销、主题色、行距、一页精简建议和 Word / PDF 导出。检测到 Chrome 或 Chromium 时优先用页面排版导出 PDF，其余环境回退到 LibreOffice 或内置排版，分页可能不同。
4. **快速面试**。在编辑器点「模拟面试」，或从「快速面试」使用当前简历。核对 JD 和简历，选择 3、5 或 8 题。点「开始语音面试」并允许麦克风，面试官会自动开场。也可直接选「文字练习」。

进入全屏面试后，直接说话就能打断朗读。停顿约一秒，面试官会追问或进入下一题。本机识别会随说话更新临时字幕，兼容 API 在每次发言结束后返回转写。顶部可以调语速，底部可静音、打开本地摄像头预览或查看对话记录。摄像头画面仅在浏览器显示，预览窗可以拖动。

说「下一题」或点底部切题按钮可以结束追问，切题前会保存当前回答，空白题记为未作答。点「返回选择」可以稍后继续。最后一题答完会自动生成报告，也可点「结束并生成报告」提前结束。麦克风不可用时，可在对话记录里打字或重试语音。

<details><summary>岗位和面试截图（合成资料）</summary>

![按技能搜索岗位](docs/jobs.png)
![双向语音与手动切题](docs/voice.png)

</details>

## 模型与本地数据

免登录。无需模型也可以获取和检索岗位、管理投递、按常见中文标题整理简历、手动编辑、导出和文字练习。本机规则只做基础提取和练习统计。语音识别与合成可独立选择本机引擎或 OpenAI 兼容 API。

### 本机语音

在「模型设置」分别选择识别和合成引擎，点「下载模型」。两项显示「已安装」后，确认数据使用范围并保存。首次下载需要连接 GitHub Releases。安装后语音推理使用本机 CPU，无需密钥或 GPU。首次朗读和转写需要几秒加载模型。

| 练习语言 | 识别回答 | 朗读问题 | 合计下载量 |
| --- | --- | --- | --- |
| 中文 | SenseVoice Small INT8 | MeloTTS | 约 333 MB |
| 英语 | NVIDIA Parakeet TDT 0.6B v2 INT8 | Piper Lessac INT8 | 约 503 MB |

SenseVoice 和 MeloTTS 也支持英语。Parakeet v2 和 Piper Lessac 仅支持英语。面试准备页可切换中英文出题和追问，复盘使用中文。要离线练习，可留空对话服务并关闭「使用 AI 出题、追问和复盘」。如启用远程对话服务，转写后的回答会用于追问和复盘。本机语音模型出错时不会自动改用语音 API。

模型保存在 `backend/data/voice/`，Docker 使用同一数据卷。模型文件按需下载自 sherpa-onnx 的[识别模型库](https://github.com/k2-fsa/sherpa-onnx/releases/tag/asr-models)和[合成模型库](https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models)，适用各自的许可条款。详见[模型来源](docs/architecture.md#语音模型)。

### 兼容 API

填写服务地址和 API 密钥后，应用会自动请求服务的 `GET /models`，列表支持搜索和刷新。请求仅用于列出模型，不包含简历或面试内容。已保存的密钥只在原服务地址下复用。无密钥的远程服务可点「获取模型」。若服务没有提供列表，请直接填写模型名称。

在「模型设置」独立填写需要的服务。地址填到 API 根路径，例如 `http://localhost:11434/v1`。模型名和音色填所用服务实际支持的值。无鉴权的本地模型可留空密钥。

| 服务 | 自动追加路径 | 功能和发送内容 |
| --- | --- | --- |
| 对话 | `/chat/completions` | 生成、诊断、改写、出题和复盘，按操作发送相关 JD、简历、对话、回答。编辑器使用 SSE |
| STT | `/audio/transcriptions` | 将一段麦克风声音作为 16 kHz 单声道 WAV 上传，读取 JSON 的 text 字段 |
| TTS | `/audio/speech` | 发送题目或追问，接收可播放的 MP3 音频 |

首次使用需确认数据发送范围。也可参照 [后端配置示例](backend/.env.example) 填写 `backend/.env`，界面保存的配置优先。模型服务可能产生费用。语音按语句请求，延迟取决于停顿检测、网络与模型速度。

本地工作区在 `backend/data/`，包含明文模型配置、岗位、简历和面试快照。录音仅为提交转写而临时处理。删除简历不会删除独立的面试记录，可在「快速面试」另行删除。本服务供单人本机使用，只绑定回环地址。请勿分享配置和数据目录。

## 数据来源与贡献

支持 [jobsearchradar 国内企业索引](https://github.com/lijiaqi-AI-Product-Manager/job_radar)、中国电信、南开大学和 Greenhouse / Lever 等公开招聘渠道。仓库不附带第三方岗位数据库。来源可能调整或下线，投递前请核实原文、截止时间和使用权限。使用索引请阅读[上游数据说明](https://github.com/lijiaqi-AI-Product-Manager/job_radar/blob/main/docs/DATA-LICENSE.md)。MIT 许可证适用于项目代码。

产品流程参考 [Career Ops](https://github.com/career-ops-hq/career-ops)。欢迎贡献公开数据源适配、简历模板和语音兼容性修复。提交前请按[开发指南](docs/architecture.md)运行检查，使用合成的复现材料。
