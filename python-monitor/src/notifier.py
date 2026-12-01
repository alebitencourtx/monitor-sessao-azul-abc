"""Notificador via e-mail SMTP com STARTTLS."""

from __future__ import annotations

import smtplib
from email.message import EmailMessage

from .config import Settings


def send_email(settings: Settings, subject: str, body: str) -> bool:
    """Envia relatório em texto simples via SMTP com STARTTLS."""
    if not (settings.smtp_host and settings.smtp_user and settings.smtp_password and settings.smtp_to):
        return False

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = settings.smtp_from or settings.smtp_user
    msg["To"] = settings.smtp_to
    msg.set_content(body)

    with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=20) as server:
        server.starttls()
        server.login(settings.smtp_user, settings.smtp_password)
        server.send_message(msg)

    return True
