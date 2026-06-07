"""
Live Subtitle Backend
- Receives raw PCM audio chunks over WebSocket from the browser
- Transcribes with iFlytek Real-Time STT (实时语音转写大模型)
- Translates with DeepSeek
- Streams result back as JSON: { type: "subtitle", original: "...", translated: "..." }
"""

import os, json, hmac, hashlib, base64, asyncio, uuid, time, re
from collections import deque
from datetime import datetime, timezone, timedelta
from urllib.parse import urlencode, quote
from dotenv import load_dotenv

load_dotenv()

import jieba
import websocket as ws_client
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from openai import AsyncOpenAI

app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

deepseek = AsyncOpenAI(
    api_key=os.environ["DEEPSEEK_API_KEY"],
    base_url="https://api.deepseek.com",
)

IFLYTEK_APPID      = os.environ["IFLYTEK_APPID"]
IFLYTEK_API_KEY    = os.environ["IFLYTEK_API_KEY"]
IFLYTEK_API_SECRET = os.environ["IFLYTEK_API_SECRET"]

SYSTEM_PROMPT = """You are a real-time interpreter for museum tours.
Translate the following Mandarin Chinese speech into clear, natural English subtitles.
- Split the translation into short subtitle lines, one natural clause per line (5-12 words each).
- Separate each line with a newline character.
- Preserve proper nouns, artist names, and exhibit titles exactly.
- If the input is already English, pass it through unchanged.
- Reply with ONLY the translated lines, no explanations, no numbering.
- If the input is similar to the prior history, do not repeat the same translation and produce empty lines."""

# Chinese punctuation that iFlytek incorrectly inserts at chunk boundaries
_CHUNK_PUNCT_RE = re.compile(r"[。，、；]$")



BASE_WS_URL = "wss://office-api-ast-dx.iflyaisol.com/ast/communicate/v1"
FRAME_SIZE  = 1280  # 40ms @ 16kHz 16-bit mono
FIXED_PARAMS = {"audio_encode": "pcm_s16le", "lang": "autodialect", "samplerate": "16000", "ptt": "1"}


def _iflytek_auth_url() -> str:
    beijing_tz = timezone(timedelta(hours=8))
    utc_time = datetime.now(beijing_tz).strftime("%Y-%m-%dT%H:%M:%S%z")
    params = {
        "accessKeyId": IFLYTEK_API_KEY,
        "appId":       IFLYTEK_APPID,
        "uuid":        uuid.uuid4().hex,
        "utc":         utc_time,
        **FIXED_PARAMS,
    }
    sorted_params = dict(sorted((k, v) for k, v in params.items() if v))
    base_str = "&".join(f"{quote(k, safe='')}={quote(v, safe='')}" for k, v in sorted_params.items())
    signature = base64.b64encode(
        hmac.new(IFLYTEK_API_SECRET.encode(), base_str.encode(), hashlib.sha1).digest()
    ).decode()
    params["signature"] = signature
    return f"{BASE_WS_URL}?{urlencode(params)}"


def _transcribe_sync(pcm_bytes: bytes) -> str:
    """Synchronous iFlytek transcription using websocket-client."""
    url = _iflytek_auth_url()
    t0 = time.time()
    print(f"[iFlytek] connecting to: {url}")

    confirmed_text = ""
    session_id = None

    wsc = ws_client.create_connection(url, timeout=15, enable_multithread=True)
    t1 = time.time()
    print(f"[iFlytek] connected in {t1 - t0:.2f}s, uploading {len(pcm_bytes)} bytes...")

    try:
        frames = [pcm_bytes[i:i + FRAME_SIZE] for i in range(0, len(pcm_bytes), FRAME_SIZE)]
        for frame in frames:
            wsc.send_binary(frame)
        t2 = time.time()
        print(f"[iFlytek] upload done in {t2 - t1:.2f}s, waiting for result...")

        wsc.send(json.dumps({"end": True}))

        while True:
            raw = wsc.recv()
            if not raw:
                break
            if isinstance(raw, bytes):
                continue

            msg = json.loads(raw)
            print(f"[iFlytek] {msg}")

            if "sessionId" in msg.get("data", {}):
                session_id = msg["data"]["sessionId"]

            data = msg.get("data", {})
            st = data.get("cn", {}).get("st", {})

            if st.get("type") == "0":
                for rt in st.get("rt", []):
                    for ws_item in rt.get("ws", []):
                        for cw in ws_item.get("cw", []):
                            confirmed_text += cw.get("w", "")

            if data.get("ls") is True:
                break
    finally:
        wsc.close()

    t3 = time.time()
    print(f"[iFlytek] result received in {t3 - t2:.2f}s | total {t3 - t0:.2f}s | text: {confirmed_text!r}")
    return confirmed_text.strip()


async def transcribe(pcm_bytes: bytes) -> str:
    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(None, _transcribe_sync, pcm_bytes)


async def translate(text: str, history: deque) -> list[str]:
    """Translate Chinese text and return a list of subtitle lines."""
    messages = [{"role": "system", "content": SYSTEM_PROMPT}]
    for prev_orig, prev_trans in history:
        messages.append({"role": "user",      "content": prev_orig})
        messages.append({"role": "assistant", "content": "\n".join(prev_trans) if isinstance(prev_trans, list) else prev_trans})
    messages.append({"role": "user", "content": text})
    response = await deepseek.chat.completions.create(
        model="deepseek-chat",
        messages=messages,
        max_tokens=200,
        temperature=0.3,
    )
    raw = response.choices[0].message.content.strip()
    lines = [l.strip() for l in raw.splitlines() if l.strip()]
    return lines


async def send_clause(clause: str, history: deque, websocket: WebSocket):
    """Translate a single complete clause and send it as subtitle lines."""
    lines = await translate(clause, history)
    history.append((clause, "\n".join(lines)))
    print(f"[zh] {clause!r} → [en] {lines}")
    for line in lines:
        await websocket.send_text(json.dumps({
            "type":       "subtitle",
            "original":   clause,
            "translated": line,
        }))


CLAUSE_WORD_LIMIT = 8  # send a subtitle after this many jieba words


def extract_clauses(text: str) -> tuple[list[str], str]:
    """
    Split text into subtitle-sized clauses using jieba word segmentation.
    If iFlytek returns punctuation we split on that first; otherwise we
    fall back to carving off CLAUSE_WORD_LIMIT words at a time.
    Returns (complete_clauses, remainder).
    """
    # If there IS punctuation, prefer splitting on it
    if re.search(r"[。，！？；]", text):
        parts = re.split(r"([。，！？；])", text)
        clauses = []
        i = 0
        while i + 1 < len(parts):
            clause = parts[i].strip()
            if clause:
                clauses.append(clause)
            i += 2
        remainder = parts[-1].strip() if parts else ""
        return clauses, remainder

    # No punctuation — use jieba word count to find clause boundaries
    words = list(jieba.cut(text))
    clauses = []
    while len(words) >= CLAUSE_WORD_LIMIT:
        clause_words = words[:CLAUSE_WORD_LIMIT]
        clauses.append("".join(clause_words))
        words = words[CLAUSE_WORD_LIMIT:]
    remainder = "".join(words)
    return clauses, remainder


@app.websocket("/ws")
async def ws_endpoint(websocket: WebSocket):
    await websocket.accept()
    print("Client connected")
    history: deque = deque(maxlen=3)

    # Queue: PCM bytes for each chunk, or None as "done" sentinel
    chunk_queue: asyncio.Queue = asyncio.Queue()
    accumulated_text: str = ""
    t_utterance_start: float = 0.0

    async def pipeline():
        """Consume chunk_queue: transcribe each chunk, send complete clauses immediately."""
        nonlocal accumulated_text, t_utterance_start
        while True:
            item = await chunk_queue.get()

            if item is None:
                # "done" — flush whatever is left in the buffer
                if accumulated_text.strip():
                    print(f"[flush] {accumulated_text!r}")
                    await send_clause(accumulated_text.strip(), history, websocket)
                    accumulated_text = ""
                chunk_queue.task_done()
                continue

            # Transcribe the 2s chunk
            pcm_bytes = item
            try:
                result = await transcribe(pcm_bytes)
            except Exception as e:
                print(f"[STT] chunk error: {e}")
                chunk_queue.task_done()
                continue

            if not result:
                chunk_queue.task_done()
                continue

            # Strip iFlytek's trailing chunk-boundary punctuation then accumulate
            result = _CHUNK_PUNCT_RE.sub("", result)
            accumulated_text += result
            print(f"[buf] {accumulated_text!r}")

            # Check for complete clauses in the buffer
            clauses, remainder = extract_clauses(accumulated_text)
            accumulated_text = remainder
            for clause in clauses:
                await send_clause(clause, history, websocket)

            chunk_queue.task_done()

    processor = asyncio.create_task(pipeline())

    try:
        while True:
            msg = await websocket.receive()

            if msg.get("bytes"):
                if chunk_queue.empty():
                    t_utterance_start = time.time()
                print(f"[recv] chunk {len(msg['bytes'])} bytes")
                await chunk_queue.put(msg["bytes"])

            elif msg.get("text"):
                data = json.loads(msg["text"])
                if data.get("type") == "done":
                    await chunk_queue.put(None)  # sentinel to flush

    except WebSocketDisconnect:
        print("Client disconnected")
    finally:
        processor.cancel()


@app.get("/health")
async def health():
    return {"status": "ok"}
