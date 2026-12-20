"""Use one lazy worker per audio direction so synthesis never stalls recognition."""

import asyncio
import io
import multiprocessing
import wave
from concurrent.futures import ProcessPoolExecutor
from concurrent.futures.process import BrokenProcessPool
from functools import lru_cache

from fastapi import HTTPException

from integrations.model_providers.voice_models import MODELS, ready

_pools: dict[str, ProcessPoolExecutor] = {}


def close_worker():
    for pool in _pools.values():
        pool.shutdown(wait=False, cancel_futures=True)
    _pools.clear()


async def infer(kind, key, payload):
    if not ready(kind, key):
        raise HTTPException(400, "请在模型设置中安装所选语音模型。")
    if kind not in _pools:
        _pools[kind] = ProcessPoolExecutor(
            1, mp_context=multiprocessing.get_context("spawn")
        )
    pool = _pools[kind]
    fn = _recognize if kind == "stt" else _synthesize
    try:
        return await asyncio.get_running_loop().run_in_executor(pool, fn, key, payload)
    except Exception as exc:
        if isinstance(exc, BrokenProcessPool) and pool is _pools.get(kind):
            _pools.pop(kind).shutdown(wait=False, cancel_futures=True)
        raise HTTPException(
            503, "本机语音推理失败，请检查模型文件、语种和可用内存。"
        ) from exc


@lru_cache(maxsize=1)
def _recognizer(key):
    import sherpa_onnx as s

    root = MODELS[key].path
    common = {"tokens": str(root / "tokens.txt"), "num_threads": 3}
    if key == "sensevoice":
        return s.OfflineRecognizer.from_sense_voice(
            model=str(root / "model.int8.onnx"), language="auto", use_itn=True, **common
        )
    return s.OfflineRecognizer.from_transducer(
        encoder=str(root / "encoder.int8.onnx"),
        decoder=str(root / "decoder.int8.onnx"),
        joiner=str(root / "joiner.int8.onnx"),
        model_type="nemo_transducer",
        **common,
    )


def _segments(samples):
    """Split long turns near a quiet 100 ms interval, keeping all samples."""
    import numpy as np

    while len(samples) > 20 * 16000:
        window = samples[15 * 16000 : 20 * 16000].reshape(-1, 1600)
        quiet = int(np.argmin(np.mean(window**2, axis=1)))
        cut = 15 * 16000 + quiet * 1600 + 800
        yield samples[:cut]
        samples = samples[cut:]
    yield samples


def _recognize(key, pcm):
    import numpy as np

    audio = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768
    peak = np.abs(audio).max()
    if peak < 0.001:
        return ""
    recognizer = _recognizer(key)
    parts = []
    for segment in _segments(audio / peak):
        stream = recognizer.create_stream()
        stream.accept_waveform(16000, segment)
        recognizer.decode_stream(stream)
        parts.append(stream.result.text.strip())
    return " ".join(parts).strip()


@lru_cache(maxsize=1)
def _speaker(key):
    import sherpa_onnx as s

    root = MODELS[key].path
    vits = s.OfflineTtsVitsModelConfig(
        model=str(root / MODELS[key].files[0]),
        tokens=str(root / "tokens.txt"),
        lexicon=str(root / "lexicon.txt") if key == "melo" else "",
        data_dir=str(root / "espeak-ng-data") if key == "piper" else "",
    )
    rules = ",".join(str(root / f) for f in ("phone.fst", "date.fst", "number.fst"))
    config = s.OfflineTtsConfig(
        model=s.OfflineTtsModelConfig(vits=vits, num_threads=3),
        rule_fsts=rules if key == "melo" else "",
    )
    return s.OfflineTts(config)


def _synthesize(key, text):
    import numpy as np

    speaker = _speaker(key)
    wav = io.BytesIO()
    with wave.open(wav, "wb") as out:
        out.setparams((1, 2, speaker.sample_rate, 0, "NONE", "NONE"))
        for i in range(0, len(text), 160):
            audio = speaker.generate(text[i : i + 160])
            samples = np.clip(audio.samples, -1, 1)
            out.writeframes((samples * 32767).astype("<i2").tobytes())
        if not out.getnframes():
            raise ValueError("Empty audio")
    return wav.getvalue()
