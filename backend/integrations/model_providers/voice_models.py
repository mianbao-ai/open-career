"""Fixed, checksummed CPU model catalogue. No microphone data reaches the installer."""

import hashlib
import os
import tarfile
import tempfile
from dataclasses import dataclass
from pathlib import Path
from threading import Lock

import httpx
from fastapi import APIRouter, BackgroundTasks, HTTPException

router = APIRouter(prefix="/api/voice/models")
ROOT = Path(os.getenv("VOICE_MODEL_DIR") or "data/voice")


@dataclass(frozen=True)
class Model:
    kind: str
    name: str
    language: str
    archive: str
    size: int
    sha256: str
    files: tuple[str, ...]

    @property
    def path(self):
        return ROOT / self.archive

    def ready(self):
        return all((self.path / f).is_file() for f in ("tokens.txt", *self.files))


MODELS = {
    "sensevoice": Model(
        "stt",
        "SenseVoice Small · INT8",
        "普通话、粤语、英语、日语、韩语",
        "sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2025-09-09",
        165783878,
        "7305f7905bfcf77fa0b39388a313f3da35c68d971661a65475b56fb2162c8e63",
        ("model.int8.onnx",),
    ),
    "parakeet-v2": Model(
        "stt",
        "Parakeet TDT 0.6B v2 · INT8",
        "仅英语",
        "sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8",
        482440461,
        "6fc4426b54aa549a0019b8a75b8dea59164e71790a37ac56a045ad57f915f714",
        ("encoder.int8.onnx", "decoder.int8.onnx", "joiner.int8.onnx"),
    ),
    "melo": Model(
        "tts",
        "MeloTTS",
        "普通话、英语",
        "vits-melo-tts-zh_en",
        167006755,
        "e58351ed7149f290a54534538badd4077cdbe6fddc964b24d0bee870415d1514",
        ("model.onnx", "lexicon.txt", "date.fst", "phone.fst", "number.fst"),
    ),
    "piper": Model(
        "tts",
        "Piper Lessac · INT8",
        "仅英语",
        "vits-piper-en_US-lessac-medium-int8",
        20969179,
        "f1c6d0295cf16087b05f80fdca5b44daca5cd78e2c425d419a42ba34929805f9",
        ("en_US-lessac-medium.onnx", "espeak-ng-data/phondata"),
    ),
}

_lock = Lock()
_progress: dict[str, int] = {}
_errors: dict[str, str] = {}


def ready(kind: str, engine: str) -> bool:
    model = MODELS.get(engine)
    return bool(model and model.kind == kind and model.ready())


@router.get("")
def catalogue():
    result = []
    with _lock:
        for key, model in MODELS.items():
            error = _errors.get(key, "")
            if model.ready():
                status = "ready"
            elif key in _progress:
                status = "downloading"
            else:
                status = "error" if error else "missing"
            result.append(
                dict(
                    id=key,
                    kind=model.kind,
                    name=model.name,
                    language=model.language,
                    size=model.size,
                    status=status,
                    error=error,
                    progress=100 if status == "ready" else _progress.get(key, 0),
                )
            )
    return result


def _download(key: str, dest: Path):
    model = MODELS[key]
    tag = "asr-models" if model.kind == "stt" else "tts-models"
    url = f"https://github.com/k2-fsa/sherpa-onnx/releases/download/{tag}/{model.archive}.tar.bz2"
    digest = hashlib.sha256()
    with httpx.stream("GET", url, follow_redirects=True, timeout=90) as response:
        response.raise_for_status()
        with dest.open("wb") as out:
            for chunk in response.iter_bytes(256 * 1024):
                if out.tell() + len(chunk) > model.size:
                    raise ValueError
                out.write(chunk)
                digest.update(chunk)
                with _lock:
                    _progress[key] = int(100 * out.tell() / model.size)
    if dest.stat().st_size != model.size or digest.hexdigest() != model.sha256:
        raise ValueError


def _install(key: str):
    model = MODELS[key]
    error = ""
    try:
        ROOT.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=ROOT) as tmp:
            archive = Path(tmp) / "model.tar.bz2"
            _download(key, archive)
            with tarfile.open(archive, "r:bz2") as tar:
                # Retain licences and runtime assets, omit recordings and the MeloTTS LFS pointer.
                members = (
                    m
                    for m in tar
                    if m.isfile()
                    and "/test_wavs/" not in m.name
                    and m.name != "vits-melo-tts-zh_en/model.int8.onnx"
                )
                tar.extractall(tmp, members=members, filter="data")
            staged = Path(tmp) / model.archive
            if not all((staged / f).is_file() for f in ("tokens.txt", *model.files)):
                raise ValueError
            if model.path.exists():
                model.path.rename(Path(tmp) / "incomplete")
            staged.rename(model.path)
    except httpx.HTTPError:
        error = "下载失败，请检查能否连接 GitHub Releases 后重试。"
    except (ValueError, tarfile.TarError, EOFError):
        error = "模型文件校验失败，请重新下载。"
    except OSError:
        error = "安装失败，请检查模型目录权限和磁盘容量。"
    finally:
        with _lock:
            _progress.pop(key, None)
            if error:
                _errors[key] = error


@router.post("/{key}/install", status_code=202)
def install(key: str, tasks: BackgroundTasks):
    if key not in MODELS:
        raise HTTPException(404, "未找到该语音模型")
    with _lock:
        if not MODELS[key].ready() and key not in _progress:
            _errors.pop(key, None)
            _progress[key] = 0
            tasks.add_task(_install, key)
    return {"id": key}
