from fastapi.staticfiles import StaticFiles

from app.main import app

# API routes take precedence over the static site.
app.mount("/", StaticFiles(directory="/app/public", html=True), name="web")
