"""
Live Subtitle Backend
- Receives raw PCM audio chunks over WebSocket from the browser
- Transcribes with iFlytek Real-Time STT (实时语音转写大模型)
- Translates with DeepSeek
- Streams result back as JSON: { type: "subtitle", original: "...", translated: "..." }
"""

import os, json, hmac, hashlib, base64, asyncio, uuid, time
from collections import deque
from datetime import datetime, timezone, timedelta
from urllib.parse import urlencode, quote
from dotenv import load_dotenv

load_dotenv()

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
Translate the following Mandarin Chinese speech into clear, natural English.
- Keep it concise (1–2 sentences max).
- Preserve proper nouns, artist names, and exhibit titles exactly.
- If the input is already English, pass it through unchanged.
- Reply with ONLY the translated text, no explanations."""

BASE_WS_URL = "wss://office-api-ast-dx.iflyaisol.com/ast/communicate/v1"
FRAME_SIZE  = 1280  # 40ms @ 16kHz 16-bit mono
FIXED_PARAMS = {"audio_encode": "pcm_s16le", "lang": "autodialect", "samplerate": "16000"}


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
    print(f"[iFlytek] connecting...")

    confirmed_text = ""
    session_id = None

    wsc = ws_client.create_connection(url, timeout=15, enable_multithread=True)
    try:
        frames = [pcm_bytes[i:i + FRAME_SIZE] for i in range(0, len(pcm_bytes), FRAME_SIZE)]
        for frame in frames:
            wsc.send_binary(frame)
            time.sleep(0.04)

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

    return confirmed_text.strip()


async def transcribe(pcm_bytes: bytes) -> str:
    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(None, _transcribe_sync, pcm_bytes)


async def translate(text: str, history: deque) -> str:
    messages = [{"role": "system", "content": SYSTEM_PROMPT}]
    for prev_orig, prev_trans in history:
        messages.append({"role": "user",      "content": prev_orig})
        messages.append({"role": "assistant", "content": prev_trans})
    messages.append({"role": "user", "content": text})
    response = await deepseek.chat.completions.create(
        model="deepseek-chat",
        messages=messages,
        max_tokens=200,
        temperature=0.3,
    )
    return response.choices[0].message.content.strip()


@app.websocket("/ws")
async def ws_endpoint(websocket: WebSocket):
    await websocket.accept()
    print("Client connected")
    history: deque = deque(maxlen=3)
    pending_chunks: list = []   # raw PCM chunks for current utterance
    t_utterance_start: float = 0.0

    try:
        while True:
            msg = await websocket.receive()

            # --- Audio chunk: buffer it, don't open iFlytek yet ---
            if msg.get("bytes"):
                pcm_bytes = msg["bytes"]
                print(f"Received chunk: {len(pcm_bytes)} bytes")
                if not pending_chunks:
                    t_utterance_start = time.time()
                pending_chunks.append(pcm_bytes)

            # --- Done signal: transcribe chunks one at a time, then translate ---
            elif msg.get("text"):
                data = json.loads(msg["text"])
                if data.get("type") == "done" and pending_chunks:
                    try:
                        t0 = time.time()
                        results = []
                        for chunk in pending_chunks:
                            result = await transcribe(chunk)
                            results.append(result)
                        t1 = time.time()
                        pending_chunks = []

                        original = "".join(r for r in results if r).strip()
                        print(f"[zh] {original!r}")
                        print(f"[latency] STT (all chunks): {t1 - t_utterance_start:.2f}s")

                        if not original:
                            continue

                        translated = await translate(original, history)
                        t2 = time.time()
                        print(f"[en] {translated}")
                        print(f"[latency] Translation:      {t2 - t1:.2f}s")
                        print(f"[latency] Total:            {t2 - t_utterance_start:.2f}s")

                        history.append((original, translated))
                        await websocket.send_text(json.dumps({
                            "type":       "subtitle",
                            "original":   original,
                            "translated": translated,
                        }))

                    except Exception as e:
                        pending_chunks = []
                        print(f"Pipeline error: {e}")
                        await websocket.send_text(json.dumps({
                            "type":    "error",
                            "message": str(e),
                        }))

    except WebSocketDisconnect:
        print("Client disconnected")


@app.get("/health")
async def health():
    return {"status": "ok"}
