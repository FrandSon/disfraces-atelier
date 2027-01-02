"""Only synthetic loopback browser test. All Telegram outbound I/O is replaced."""
import os
import secrets
from urllib.parse import urlsplit

from app.main import create_app
from app.settings import Settings
from app.telegram_security import TelegramConfig, TelegramService, SendResult

url = urlsplit(os.environ["DATABASE_URL"])
origin = urlsplit(os.environ["APP_ORIGIN"])
if (os.getenv("ATELIER_TELEGRAM_BROWSER_LAB") != "1"
        or os.getenv("APP_ENV") != "local" or url.hostname != "127.0.0.1"
        or not url.path.startswith("/atelier_lab") or origin.hostname != "127.0.0.1"
        or origin.scheme != "http" or os.getenv("APP_TELEGRAM_BOT_TOKEN")
        or os.getenv("APP_TELEGRAM_REGISTER_WEBHOOK")):
    raise RuntimeError("Sólo laboratorio desechable loopback sin bot real")
config = Settings.from_env()
app = create_app(config)
secret = os.environ["ATELIER_TELEGRAM_BROWSER_SECRET"]
app.state.telegram = TelegramService(config.auth_secret or "", app.state.database.engine,
    TelegramConfig(str(1+secrets.randbelow(10**10))+":"+secrets.token_urlsafe(32),secret,"AtelierSynthetic_bot"),
    sender=lambda *_: SendResult())
