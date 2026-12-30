"""Sirve únicamente el build confiable de web, sin invadir el espacio API."""
from pathlib import Path

from fastapi import HTTPException, Request
from fastapi.responses import FileResponse

# Build de Vite y manifiesto; no servir archivos de configuración ni source maps.
STATIC_SUFFIXES = frozenset({
    ".html", ".js", ".mjs", ".css", ".json", ".webmanifest", ".svg",
    ".png", ".jpg", ".jpeg", ".webp", ".ico", ".woff", ".woff2", ".ttf",
})


class WebBuild:
    def __init__(self, directory: str | None) -> None:
        self.root = Path(directory).resolve() if directory else None

    def serve(self, request: Request, path: str) -> FileResponse:
        root = self.root
        parts = path.split("/")
        if (root is None or not root.is_dir() or
            path == "api" or path.startswith("api/") or
            "\\" in path or "\x00" in path or
            any(part.startswith(".") for part in parts)):
            raise HTTPException(status_code=404)
        try:
            candidate = (root / (path or "index.html")).resolve()
            if not candidate.is_relative_to(root):
                raise HTTPException(status_code=404)
            if (not any(part.startswith(".") for part in candidate.relative_to(root).parts)
                    and candidate.is_file() and candidate.suffix.lower() in STATIC_SUFFIXES):
                return FileResponse(candidate)
            # El fallback SPA se limita a navegación HTML sin extensión; nunca
            # sustituye archivos faltantes ni devuelve index.html para la API.
            accept = request.headers.get("accept", "")
            if path and not any("." in part for part in parts) and "text/html" in accept:
                index = (root / "index.html").resolve()
                if index.is_relative_to(root) and index.is_file():
                    return FileResponse(index)
        except (OSError, RuntimeError):
            pass
        raise HTTPException(status_code=404)
