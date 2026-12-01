"""Notificador via e-mail SMTP com STARTTLS."""

from __future__ import annotations

import smtplib
from email.message import EmailMessage

from .config import Settings


def send_email(settings: Settings, subject: str, body: str) -> bool:
    """Envia relatório em texto simples via SMTP (suporta SSL na porta 465 e STARTTLS na 587)."""
    if not (settings.smtp_host and settings.smtp_user and settings.smtp_password and settings.smtp_to):
        return False

    recipients = [addr.strip() for addr in settings.smtp_to.split(",") if addr.strip()]
    if not recipients:
        return False

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = settings.smtp_from or settings.smtp_user
    msg["To"] = ", ".join(recipients)
    msg.set_content(body)

    if settings.smtp_port == 465:
        with smtplib.SMTP_SSL(settings.smtp_host, settings.smtp_port, timeout=20) as server:
            server.login(settings.smtp_user, settings.smtp_password)
            server.send_message(msg, to_addrs=recipients)
    else:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=20) as server:
            server.ehlo()
            server.starttls()
            server.ehlo()
            server.login(settings.smtp_user, settings.smtp_password)
            server.send_message(msg, to_addrs=recipients)

    return True
