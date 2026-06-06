# hot-video-lab

把热点新闻整理成可供后续 Remotion 渲染使用的视频数据。

第一阶段只覆盖这条链路：

```text
热点新闻
-> 选题
-> 200 字左右 / 约 60 秒旁白脚本
-> mimo TTS 生成 audio.mp3
-> Whisper 转逐句时间戳
-> 根据时间戳生成 scenes-data.ts
```

第一阶段暂不做自动发布、微信通知、完整视频渲染、复杂后台、自动抓全网热点或大型 Agent 系统。

## 目录结构

```text
hot-video-lab/
  package.json
  README.md
  .env.example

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
```

## 环境变量

复制 `.env.example` 为 `.env`，或者在终端里直接设置环境变量。

```env
MIMO_API_KEY=
MIMO_TTS_URL=
MIMO_TTS_MODEL=mimo-v2.5-tts
MIMO_TTS_VOICE=
MIMO_TTS_FORMAT=mp3
MIMO_TTS_STYLE=
MIMO_TTS_COMMAND=
WHISPER_COMMAND=
```

Node 版本要求：`>=20`。

## 步骤 1：让 Codex 生成 script JSON

把热点新闻给 Codex，并使用这个提示词：

```text
基于下面热点新闻，选一个适合抖音/视频号的选题，并写 200 字左右、约 60 秒旁白脚本。输出 JSON，字段为 id,title,coverText,topic,angle,voiceover,sentences。
```

保存为：

```text
data/scripts/<id>.json
```

格式示例：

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

## 步骤 2：运行 mimo TTS

```bash
node src/02-tts-mimo.js data/scripts/topic-001.json
```

脚本会读取 `voiceover` 字段，并生成：

```text
data/audio/topic-001.mp3
```

### TTS HTTP 模式：MiMo V2.5 官方接口

参考文档：[语音合成 MiMo-V2.5-TTS](https://platform.xiaomimimo.com/docs/zh-CN/usage-guide/speech-synthesis-v2.5)

配置：

```env
MIMO_API_KEY=your-api-key
MIMO_TTS_MODEL=mimo-v2.5-tts
MIMO_TTS_VOICE=mimo_default
MIMO_TTS_FORMAT=mp3
MIMO_TTS_STYLE=语速稍快，适合短视频新闻解说，情绪克制但有信息密度
```

`MIMO_TTS_URL` 可选，默认使用：

```text
https://api.xiaomimimo.com/v1/chat/completions
```

官方 MiMo V2.5 TTS 接口走 OpenAI 兼容的 Chat Completions 形态。适配层会发起：

```http
POST /v1/chat/completions
Content-Type: application/json
api-key: <MIMO_API_KEY>
```

其中：

```json
{
  "model": "mimo-v2.5-tts",
  "messages": [
    {
      "role": "user",
      "content": "语速稍快，适合短视频新闻解说，情绪克制但有信息密度"
    },
    {
      "role": "assistant",
      "content": "这里是要合成的旁白正文"
    }
  ],
  "audio": {
    "format": "mp3",
    "voice": "mimo_default"
  },
  "stream": false
}
```

注意：官方规则要求待合成文本放在 `assistant` 消息里，`user` 消息只用于语气、语速、情绪等风格控制。返回音频位于 `choices[0].message.audio.data`，适配层会自动 base64 解码并保存为 `data/audio/<id>.<format>`。

如果你设置了 `MIMO_TTS_FORMAT=wav`，输出会变成：

```text
data/audio/topic-001.wav
```

后续 Whisper 命令请对应传入实际音频路径。

### TTS 自定义二进制 HTTP 模式

如果没有配置 `MIMO_API_KEY`，但配置了 `MIMO_TTS_URL`，适配层会回退到最初的自定义 HTTP 模式：

```json
{
  "text": "...",
  "voice": "..."
}
```

这种模式期望接口直接返回音频二进制。

### TTS 命令模式

配置：

```env
MIMO_TTS_COMMAND="mimo-tts --text-file {textFile} --voice {voice} --out {outputFile}"
MIMO_TTS_VOICE=your-voice
```

当前命令适配层支持这些占位符：

```text
{textFile}   临时文本文件，内容为 voiceover
{outputFile} 目标 mp3 文件路径
{voice}      MIMO_TTS_VOICE
```

同时会传入环境变量：

```text
MIMO_TTS_TEXT
MIMO_TTS_TEXT_FILE
MIMO_TTS_OUTPUT
MIMO_TTS_VOICE
```

TODO：等你提供真实 mimo 命令格式后，再把 `src/lib/mimo-tts.js` 的命令模式收窄成更贴合实际的调用方式。

## 步骤 3：运行 Whisper

推荐本地使用 `faster-whisper`。这是 SYSTRAN 基于 CTranslate2 实现的 Whisper 转录库，`transcribe()` 会返回带 `start` / `end` / `text` 的 segments，正好可以转换成我们需要的 JSON 时间戳格式。

安装 Python 依赖：

```bash
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements-whisper.txt
```

如果你的 Python 版本太新导致 `ctranslate2`、`tokenizers` 等依赖安装失败，建议改用 Python 3.11 或 3.12 创建虚拟环境。

配置 `.env`：

```env
WHISPER_COMMAND=python tools/whisper_transcribe.py {audioFile} {outputFile}
WHISPER_MODEL=small
WHISPER_LANGUAGE=zh
WHISPER_DEVICE=auto
WHISPER_COMPUTE_TYPE=default
WHISPER_BEAM_SIZE=5
```

模型选择建议：

```text
base   更快，准确度够用时可选
small  推荐起步，速度和准确度比较均衡
medium 更准，但更慢、更占资源
```

第一次运行会自动下载模型文件，需要等一会儿。

```bash
node src/03-transcribe-whisper.js data/audio/topic-001.mp3
```

输出：

```text
data/transcripts/topic-001.json
```

格式为逐句时间戳：

```json
[
  {
    "start": 0,
    "end": 3.46,
    "text": "第一句。"
  }
]
```

### Whisper 命令模式

配置：

```env
WHISPER_COMMAND="python tools/whisper_transcribe.py {audioFile} {outputFile}"
```

当前适配层支持这些占位符：

```text
{audioFile}  输入音频文件
{outputFile} 输出 transcript JSON 文件
```

也会传入环境变量：

```text
WHISPER_AUDIO_INPUT
WHISPER_TRANSCRIPT_OUTPUT
```

`WHISPER_COMMAND` 可以把 transcript JSON 打印到 stdout，也可以写入 `{outputFile}` / `WHISPER_TRANSCRIPT_OUTPUT`。

如果没有配置 `WHISPER_COMMAND`，脚本会给出明确错误提示。

## 步骤 4：让 Codex 生成 scenes-data.ts

把 `script JSON` 和 `Whisper transcript JSON` 给 Codex，并使用这个提示词：

```text
基于下面 script JSON 和 Whisper transcript JSON，生成 Remotion 可用的 scenes-data.ts。要求 start/end 严格使用 transcript 时间，text 使用 transcript 原文，每个 scene 3-8 秒，visual 使用低成本元素：文字卡片、热点截图、数字卡片、简单图标。
```

保存为：

```text
data/scenes/<id>.scenes-data.ts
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
