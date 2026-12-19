"""Open Career runs a single local workspace on one origin."""

from contextlib import asynccontextmanager
from pathlib import Path
from dotenv import load_dotenv

load_dotenv(Path(__file__).with_name(".env"))

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from infrastructure.database.sql import init_db, close_db
from features.resume_agent.api import router as editor
import interviews
import jobs
import providers
import voice_models
import workspace


@asynccontextmanager
async def lifespan(app):
    await init_db()
    jobs.init()
    interviews.init()
    yield
    interviews.close_worker()
    await close_db()


app = FastAPI(title="Open Career", lifespan=lifespan)
app.add_middleware(
    TrustedHostMiddleware,
    allowed_hosts=["localhost", "127.0.0.1", "[::1]", "testserver"],
)


@app.middleware("http")
async def local_origin(req: Request, call_next):
    host = req.headers.get("host")
    if (
        req.headers.get("origin") not in (None, f"http://{host}", f"https://{host}")
        or req.headers.get("sec-fetch-site") == "cross-site"
    ):
        return JSONResponse({"detail": "仅允许同源访问"}, 403)
    response = await call_next(req)
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    if req.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/health")
def health():
    return {"status": "ok"}


for router in (
    editor,
    workspace.router,
    jobs.router,
    interviews.router,
    providers.router,
    voice_models.router,
):
    app.include_router(router)

dist = Path(__file__).resolve().parents[1] / "frontend" / "dist"
if dist.is_dir():
    app.mount("/", StaticFiles(directory=dist, html=True))
