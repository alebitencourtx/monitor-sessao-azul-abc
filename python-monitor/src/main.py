"""Orquestração em 2 etapas, normalização de texto, filtragem e geração de relatório."""

from __future__ import annotations

import math
import re
import sys
import unicodedata
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple
from urllib.parse import urlparse
from zoneinfo import ZoneInfo

from .config import STANDARD_SESSION_TYPES, THEATERS, Settings, Theater, load_settings
from .notifier import send_email

SAO_PAULO_TZ = ZoneInfo("America/Sao_Paulo")


@dataclass
class MatchedSession:
    date: str
    date_formatted: str
    day_of_week: str
    time: str
    movie_title: str
    theater: Theater
    session_types: List[str]
    room: str
    price: Optional[float]
    site_url: str
    matched_terms: List[str]
    unknown_types: List[str]
    match_source: str  # "sessionType" | "unknownType" | "movieTitle"


@dataclass
class TheaterReport:
    theater: Theater
    ok: bool = True
    http_status: Optional[int] = None
    error_message: Optional[str] = None
    is_waf_blocked: bool = False
    seen_session_types: List[str] = field(default_factory=list)
    unknown_session_types: List[str] = field(default_factory=list)
    matched_sessions: List[MatchedSession] = field(default_factory=list)


def normalize_text(value: str) -> str:
    """Remove acentos, converte para minúsculas e normaliza espaços."""
    decomposed = unicodedata.normalize("NFD", value)
    without_accents = "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn")
    return re.sub(r"\s+", " ", without_accents).lower().strip()


def is_unknown_session_type(label: str) -> bool:
    norm = normalize_text(label)
    if not norm:
        return False
    return norm not in STANDARD_SESSION_TYPES


def sanitize_checkout_url(raw_url: Any) -> str:
    if not isinstance(raw_url, str) or not raw_url.strip():
        return ""
    candidate = raw_url.strip()
    parsed = urlparse(candidate)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        return ""
    return candidate


def matches_filter_terms(text: str, normalized_terms: Sequence[str]) -> List[str]:
    norm = normalize_text(text)
    if not norm:
        return []
    hits: List[str] = []
    for term in normalized_terms:
        if not term:
            continue
        if len(term) <= 3 and term.isalnum():
            if re.search(rf"(^|[^a-z0-9]){re.escape(term)}([^a-z0-9]|$)", norm):
                hits.append(term)
        elif term in norm:
            hits.append(term)
    return hits


def get_sao_paulo_window(days_ahead: int, now: Optional[datetime] = None) -> Tuple[date, date]:
    current = (now or datetime.now(SAO_PAULO_TZ)).astimezone(SAO_PAULO_TZ)
    start = current.date()
    end = start + timedelta(days=days_ahead)
    return start, end


def triage_dates(
    dates_payload: Iterable[Dict[str, Any]],
    start_iso: str,
    end_iso: str,
    normalized_terms: Sequence[str],
    flag_unknown_types: bool = True,
    deep_scan_titles: bool = False,
) -> Tuple[List[Dict[str, Any]], List[str], List[str]]:
    """Etapa 1: filtra datas em D+0..D+10 e identifica quais exigem consulta detalhada."""
    seen_map: Dict[str, str] = {}
    unknown_map: Dict[str, str] = {}
    flagged: List[Dict[str, Any]] = []

    for entry in dates_payload:
        iso_date = str(entry.get("date", ""))
        if not (start_iso <= iso_date <= end_iso):
            continue

        session_types = entry.get("sessionTypes") or []
        should_fetch = deep_scan_titles

        for raw_type in session_types:
            if not isinstance(raw_type, str) or not raw_type.strip():
                continue
            cleaned = raw_type.strip()
            norm = normalize_text(cleaned)
            seen_map.setdefault(norm, cleaned)

            if matches_filter_terms(cleaned, normalized_terms):
                should_fetch = True

            if is_unknown_session_type(cleaned):
                unknown_map.setdefault(norm, cleaned)
                if flag_unknown_types:
                    should_fetch = True

        if should_fetch:
            flagged.append(entry)

    return flagged, sorted(seen_map.values()), sorted(unknown_map.values())


def extract_matching_sessions(
    theater: Theater,
    day_payload: Dict[str, Any],
    normalized_terms: Sequence[str],
    flag_unknown_types: bool = True,
    deep_scan_titles: bool = False,
) -> List[MatchedSession]:
    """Etapa 2: extrai sessões compatíveis do payload /groupBy/sessionType."""
    matches: List[MatchedSession] = []
    seen_ids = set()

    iso_date = str(day_payload.get("date", ""))
    date_formatted = str(day_payload.get("dateFormatted") or iso_date)
    day_of_week = str(day_payload.get("dayOfWeek") or "")

    for movie in day_payload.get("movies") or []:
        title = str(movie.get("title") or "Filme sem título").strip()
        title_hits = matches_filter_terms(title, normalized_terms) if deep_scan_titles else []

        for group in movie.get("sessionTypes") or []:
            group_types = [str(t) for t in (group.get("type") or []) if t]
            for session in group.get("sessions") or []:
                raw_types = list(group_types)
                raw_types.extend(str(t) for t in (session.get("type") or []) if t)
                for detail in session.get("types") or []:
                    name = detail.get("name")
                    if name:
                        raw_types.append(str(name))

                # Preserva ordem sem duplicatas
                session_types = list(dict.fromkeys(raw_types))

                type_hits: List[str] = []
                unknown_hits: List[str] = []
                for label in session_types:
                    for h in matches_filter_terms(label, normalized_terms):
                        if h not in type_hits:
                            type_hits.append(h)
                    if flag_unknown_types and is_unknown_session_type(label):
                        if label not in unknown_hits:
                            unknown_hits.append(label)

                all_terms = list(dict.fromkeys([*type_hits, *title_hits]))
                if not all_terms and not unknown_hits:
                    continue

                if type_hits:
                    source = "sessionType"
                elif unknown_hits:
                    source = "unknownType"
                else:
                    source = "movieTitle"

                dedupe_id = str(session.get("id") or f"{theater.theater_id}-{iso_date}-{session.get('time')}-{session.get('room')}-{title}")
                if dedupe_id in seen_ids:
                    continue
                seen_ids.add(dedupe_id)

                raw_price = session.get("price")
                price = (
                    float(raw_price)
                    if isinstance(raw_price, (int, float))
                    and not isinstance(raw_price, bool)
                    and math.isfinite(raw_price)
                    else None
                )

                matches.append(
                    MatchedSession(
                        date=iso_date,
                        date_formatted=date_formatted,
                        day_of_week=day_of_week,
                        time=str(session.get("time") or "--:--"),
                        movie_title=title,
                        theater=theater,
                        session_types=session_types,
                        room=str(session.get("room") or "Sala não informada"),
                        price=price,
                        site_url=sanitize_checkout_url(session.get("siteURL")),
                        matched_terms=all_terms,
                        unknown_types=unknown_hits,
                        match_source=source,
                    )
                )

    matches.sort(key=lambda s: (s.date, s.time, s.theater.name))
    return matches


def format_report(
    settings: Settings,
    start_date: date,
    end_date: date,
    executed_at: datetime,
    reports: Sequence[TheaterReport],
) -> Tuple[str, str]:
    """Formata assunto e corpo do relatório para envio via e-mail SMTP."""
    all_matches = sorted(
        (s for r in reports for s in r.matched_sessions),
        key=lambda s: (s.date, s.time, s.theater.name),
    )
    ok_reports = [r for r in reports if r.ok]
    failed_reports = [r for r in reports if not r.ok]

    period_str = f"{start_date.strftime('%d/%m/%Y')} a {end_date.strftime('%d/%m/%Y')} (D+0 a D+{settings.days_ahead})"
    executed_str = executed_at.astimezone(SAO_PAULO_TZ).strftime("%d/%m/%Y %H:%M:%S BRT")

    lines: List[str] = []
    if all_matches:
        lines.append(f"MONITOR DE SESSOES AZUIS — {len(all_matches)} SESSAO(OES) ENCONTRADA(S)")
    else:
        lines.append("MONITOR DE SESSOES AZUIS — Nenhuma sessao compativel encontrada")

    lines.append(f"Execucao: {executed_str}")
    lines.append(f"Periodo: {period_str}")
    lines.append(f"Filtro: {', '.join(settings.filter_terms)} | Partnership: {settings.partnership}")
    lines.append(f"Cinemas verificados: {len(ok_reports)}/{len(reports)} OK")
    lines.append("")

    if all_matches:
        lines.append("SESSOES ENCONTRADAS:")
        for s in all_matches:
            price_str = f"R$ {s.price:.2f}".replace(".", ",") if s.price is not None else "N/D"
            day_label = f"{s.date_formatted} ({s.day_of_week})" if s.day_of_week else s.date_formatted
            if s.match_source == "unknownType":
                reason = f"Tipo incomum: {', '.join(s.unknown_types)}"
            elif s.match_source == "movieTitle":
                reason = f"Titulo: {', '.join(s.matched_terms)}"
            else:
                reason = f"Filtro: {', '.join(s.matched_terms)}"
            lines.append(f"- {day_label} {s.time} | {s.movie_title}")
            lines.append(f"  {s.theater.name} ({s.theater.city}) | {s.room} | {price_str}")
            lines.append(f"  Tipo: {', '.join(s.session_types)} [{reason}]")
            if s.site_url:
                lines.append(f"  Compra: {s.site_url}")
        lines.append("")
    else:
        lines.append("RESUMO DOS SESSIONTYPES VISTOS POR UNIDADE:")
        for r in ok_reports:
            seen = ", ".join(r.seen_session_types) if r.seen_session_types else "Nenhuma data disponivel"
            lines.append(f"- {r.theater.name} ({r.theater.city}): {seen}")
        lines.append("")

    if failed_reports:
        lines.append("ALERTA — FALHAS / BLOQUEIOS POR UNIDADE:")
        for r in failed_reports:
            status_label = f"HTTP {r.http_status}" if r.http_status else "Erro de rede"
            waf_note = " [Possivel bloqueio WAF/Cloudflare]" if r.is_waf_blocked else ""
            lines.append(
                f"- {r.theater.name} ({r.theater.city_id}/{r.theater.theater_id}): "
                f"{status_label}{waf_note} — {r.error_message}"
            )

    body = "\n".join(lines).strip()
    if all_matches:
        subject = (
            f"[Sessao Azul ABC] {len(all_matches)} sessao(oes) encontrada(s) "
            f"({start_date.strftime('%d/%m')}–{end_date.strftime('%d/%m')})"
        )
    elif failed_reports:
        subject = f"[Sessao Azul ABC] 0 sessoes ({len(failed_reports)} cinema(s) com erro HTTP)"
    else:
        subject = (
            f"[Sessao Azul ABC] 0 sessoes "
            f"({start_date.strftime('%d/%m')} a {end_date.strftime('%d/%m')})"
        )
    return subject, body


def run_monitor() -> int:
    from .ingresso_api import IngressoAPIError, IngressoClient

    settings = load_settings()
    normalized_terms = [normalize_text(t) for t in settings.filter_terms if normalize_text(t)]
    executed_at = datetime.now(SAO_PAULO_TZ)
    start_date, end_date = get_sao_paulo_window(settings.days_ahead, executed_at)

    client = IngressoClient(
        partnership=settings.partnership,
        timeout=settings.request_timeout,
        pause_min=settings.request_pause_min,
        pause_max=settings.request_pause_max,
    )

    reports: List[TheaterReport] = []

    for theater in THEATERS:
        report = TheaterReport(theater=theater)
        try:
            dates_payload = client.get_theater_dates(theater.city_id, theater.theater_id)
            flagged_dates, seen_types, unknown_types = triage_dates(
                dates_payload,
                start_iso=start_date.isoformat(),
                end_iso=end_date.isoformat(),
                normalized_terms=normalized_terms,
                flag_unknown_types=settings.flag_unknown_types,
                deep_scan_titles=settings.deep_scan_titles,
            )
            report.seen_session_types = seen_types
            report.unknown_session_types = unknown_types

            failed_dates: List[str] = []
            first_stage2_err: Optional[IngressoAPIError] = None

            for entry in flagged_dates:
                iso_date = str(entry.get("date") or "")
                if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", iso_date):
                    continue
                try:
                    day_payload = client.get_sessions_grouped_by_type(
                        theater.city_id, theater.theater_id, iso_date
                    )
                    matches = extract_matching_sessions(
                        theater,
                        day_payload,
                        normalized_terms=normalized_terms,
                        flag_unknown_types=settings.flag_unknown_types,
                        deep_scan_titles=settings.deep_scan_titles,
                    )
                    report.matched_sessions.extend(matches)
                except IngressoAPIError as exc:
                    failed_dates.append(iso_date)
                    if first_stage2_err is None:
                        first_stage2_err = exc

            if first_stage2_err is not None:
                report.ok = False
                report.http_status = first_stage2_err.status_code
                report.is_waf_blocked = first_stage2_err.is_waf_blocked
                report.error_message = (
                    f"Falha parcial na Etapa 2 ({', '.join(failed_dates)}): {first_stage2_err}"
                )
            else:
                report.http_status = 200
        except IngressoAPIError as exc:
            report.ok = False
            report.http_status = exc.status_code
            report.is_waf_blocked = exc.is_waf_blocked
            report.error_message = str(exc)
        except Exception as exc:  # noqa: BLE001
            report.ok = False
            report.error_message = f"Erro inesperado: {exc}"

        reports.append(report)

    subject, body = format_report(settings, start_date, end_date, executed_at, reports)
    print(body)

    has_matches = any(r.matched_sessions for r in reports)
    has_errors = any(not r.ok for r in reports)

    if settings.notify_always or has_matches or has_errors:
        sent_email = send_email(settings, subject, body)
        if not sent_email:
            print("\n[INFO] SMTP nao configurado. Relatorio impresso no stdout.")

    return 0


if __name__ == "__main__":
    sys.exit(run_monitor())
