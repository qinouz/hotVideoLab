# hot-video-lab 交接文档

更新时间：2026-06-06

## 项目定位

`hot-video-lab` 是一个短视频内容实验项目，第一阶段目标是把热点新闻转换成后续 Remotion 可用的视频数据。

当前只做这一条链路：

```text
热点新闻
-> Codex 人工交互生成选题和旁白脚本
-> mimo TTS 生成音频
-> faster-whisper 本地转录逐句时间戳
-> Codex 人工交互生成 scenes-data.ts
```

第一阶段不做：

- 自动发布
- 微信通知
- 完整视频渲染
- 复杂后台
- 自动抓全网热点
- 大型 Agent 系统

## 当前状态

项目文件已经创建完成，Node 版本按 `>=20` 设计，Node 侧保持零第三方依赖。

已完成：

- 项目目录结构
- `package.json`
- `.env.example`
- `README.md`
- MiMo V2.5 TTS 对接适配
- Whisper 命令适配
- `faster-whisper` 本地转录脚本
- 基础 CLI 自检

## 重要文件

```text
package.json
README.md
.env.example
HANDOFF.md
requirements-whisper.txt

data/
  topics/
  scripts/
  audio/
  transcripts/
  scenes/

src/
  02-tts-mimo.js
  03-transcribe-whisper.js

  lib/
    config.js
    file-store.js
    mimo-tts.js
    whisper.js

tools/
  whisper_transcribe.py
```

## Node 环境

当前开发机确认过：

```text
node v20.19.0
```

换电脑后建议：

```bash
nvm use 20
node -v
```

如果还没装依赖，不需要 `npm install`，因为当前 Node 侧没有依赖包。

## Python / faster-whisper 环境

用于本地免费 Whisper 转录。

推荐 Python 3.11 或 3.12。当前机器是 Python 3.14.4，语法检查通过，但 `faster-whisper` 的底层依赖在过新的 Python 上可能暂时没有 wheel。

换电脑后执行：

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements-whisper.txt
```

如果安装失败，优先换 Python 3.11 或 3.12。

## .env 配置

复制：

```powershell
Copy-Item .env.example .env
```

推荐初始配置：

```env
MIMO_API_KEY=你的_mimo_api_key
MIMO_TTS_URL=
MIMO_TTS_MODEL=mimo-v2.5-tts
MIMO_TTS_VOICE=mimo_default
MIMO_TTS_FORMAT=mp3
MIMO_TTS_STYLE=语速稍快，适合短视频新闻解说，情绪克制但有信息密度
MIMO_TTS_COMMAND=

WHISPER_COMMAND=python tools/whisper_transcribe.py {audioFile} {outputFile}
WHISPER_MODEL=small
WHISPER_LANGUAGE=zh
WHISPER_DEVICE=auto
WHISPER_COMPUTE_TYPE=default
WHISPER_BEAM_SIZE=5
```

说明：

- `MIMO_API_KEY` 配上后，会走小米 MiMo V2.5 官方 HTTP 接口。
- `MIMO_TTS_URL` 留空时默认使用 `https://api.xiaomimimo.com/v1/chat/completions`。
- `WHISPER_MODEL=small` 是起步推荐，速度和准确度均衡。
- 第一次跑 faster-whisper 会下载模型，需要等一会儿。

## MiMo TTS 当前实现

文件：

```text
src/lib/mimo-tts.js
```

已按这个文档对接：

```text
https://platform.xiaomimimo.com/docs/zh-CN/usage-guide/speech-synthesis-v2.5
```

官方接口形态：

- `POST /v1/chat/completions`
- Header 使用 `api-key`
- 待合成文本放在 `assistant` message
- 可选风格控制放在 `user` message
- 音频在 `choices[0].message.audio.data`
- 代码会 base64 解码后保存成音频文件

## Whisper 当前实现

Node 入口：

```text
src/03-transcribe-whisper.js
```

Python 转录脚本：

```text
tools/whisper_transcribe.py
```

输出格式：

```json
[
  {
    "start": 0,
    "end": 3.46,
    "text": "第一句。"
  }
]
```

`tools/whisper_transcribe.py` 会使用 `faster-whisper` 的 segments，再按中文标点做轻量拆句。拆句后的时间会按句子长度在原 segment 内近似分配。

## 第一阶段工作流

### 1. 生成 script JSON

把热点新闻给 Codex，用这个提示词：

```text
基于下面热点新闻，选一个适合抖音/视频号的选题，并写 200 字左右、约 60 秒旁白脚本。输出 JSON，字段为 id,title,coverText,topic,angle,voiceover,sentences。
```

保存到：

```text
data/scripts/topic-001.json
```

格式：

```json
{
  "id": "topic-001",
  "title": "视频标题",
  "coverText": "封面大字",
  "topic": "选题",
  "angle": "切入角度",
  "voiceover": "200字左右、约60秒旁白",
  "sentences": [
    "第一句。",
    "第二句。"
  ]
}
```

### 2. 生成音频

```powershell
node src/02-tts-mimo.js data/scripts/topic-001.json
```

输出：

```text
data/audio/topic-001.mp3
```

### 3. 生成逐句时间戳

```powershell
node src/03-transcribe-whisper.js data/audio/topic-001.mp3
```

输出：

```text
data/transcripts/topic-001.json
```

### 4. 生成 scenes-data.ts

把 `script JSON` 和 `transcript JSON` 给 Codex，用这个提示词：

```text
基于下面 script JSON 和 Whisper transcript JSON，生成 Remotion 可用的 scenes-data.ts。要求 start/end 严格使用 transcript 时间，text 使用 transcript 原文，每个 scene 3-8 秒，visual 使用低成本元素：文字卡片、热点截图、数字卡片、简单图标。
```

保存到：

```text
data/scenes/topic-001.scenes-data.ts
```

示例：

```ts
export const scenes = [
  {
    start: 0,
    end: 3.46,
    type: "hook",
    text: "第一句。",
    visual: "黑底大字，关键词高亮",
    emphasis: ["关键词"]
  }
];
```

## 已做过的基础检查

```powershell
node -v
node --check src/lib/mimo-tts.js
node --check src/02-tts-mimo.js
node --check src/03-transcribe-whisper.js
node src/02-tts-mimo.js
node src/03-transcribe-whisper.js
python -m py_compile tools/whisper_transcribe.py
```

缺参数时两个 Node 入口会打印：

```text
Usage: node src/02-tts-mimo.js data/scripts/topic-001.json
Usage: node src/03-transcribe-whisper.js data/audio/topic-001.mp3
```

## 换电脑后优先做的事

1. 确认 Node 20：

```powershell
node -v
```

2. 创建 `.env`：

```powershell
Copy-Item .env.example .env
```

3. 填入 `MIMO_API_KEY`。

4. 安装 faster-whisper：

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements-whisper.txt
```

5. 准备一个 `data/scripts/topic-001.json`。

6. 跑 TTS：

```powershell
node src/02-tts-mimo.js data/scripts/topic-001.json
```

7. 跑 Whisper：

```powershell
node src/03-transcribe-whisper.js data/audio/topic-001.mp3
```

## 下一步建议

下一步可以做一个真实端到端样例：

- 手工创建 `data/scripts/topic-001.json`
- 调 MiMo 生成 `data/audio/topic-001.mp3`
- 用 faster-whisper 生成 `data/transcripts/topic-001.json`
- 让 Codex 基于 script + transcript 生成 `data/scenes/topic-001.scenes-data.ts`

如果 MiMo 接口实际返回字段和文档略有差异，优先检查 `src/lib/mimo-tts.js` 中读取 `choices[0].message.audio.data` 的部分。
