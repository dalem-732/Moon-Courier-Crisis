from __future__ import annotations

import os
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .db import init_db
from .routers.game import router as game_router

PROJECT_ROOT = Path(__file__).resolve().parents[2]
STATIC_DIR = Path(os.environ.get("MOON_STATIC", PROJECT_ROOT / "frontend" / "dist")).resolve()

app = FastAPI(title="Moon Courier Crisis", version="1.0.0")

_cors = os.environ.get(
    "CORS_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173",
)
_origins = [o.strip() for o in _cors.split(",") if o.strip()]
# Same-origin deploy (Railway) + local Vite; "*" if CORS_ORIGINS=*
if _origins == ["*"]:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )
else:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

app.include_router(game_router)


@app.on_event("startup")
def on_startup() -> None:
    init_db()
    from .db import get_conn

    with get_conn() as conn:
        row = conn.execute("SELECT id FROM game_state WHERE id = 1").fetchone()
        if not row:
            from .db import seed_game

            seed_game(conn)


@app.get("/health")
def health():
    return {"status": "ok"}


def _spa_index() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html")


if STATIC_DIR.is_dir() and (STATIC_DIR / "index.html").is_file():
    assets_dir = STATIC_DIR / "assets"
    if assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.get("/")
    def root():
        return _spa_index()

    @app.get("/{full_path:path}")
    def spa(full_path: str):
        # API / health already matched above; serve built files or SPA shell
        candidate = (STATIC_DIR / full_path).resolve()
        try:
            candidate.relative_to(STATIC_DIR)
        except ValueError:
            return _spa_index()
        if candidate.is_file():
            return FileResponse(candidate)
        return _spa_index()
