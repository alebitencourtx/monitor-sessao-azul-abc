"""Cliente HTTP resiliente para a API de conteúdo do Ingresso.com."""

from __future__ import annotations

import random
import time
from typing import Any, Dict, List, Optional

import requests

BASE_URL = "https://api-content.ingresso.com/v0"

DEFAULT_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "application/json, text/plain, */*",
    "Accept-Language": "pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7",
    "Origin": "https://www.ingresso.com",
    "Referer": "https://www.ingresso.com/",
}


class IngressoAPIError(Exception):
    """Erro estruturado ao consultar a API do Ingresso.com."""

    def __init__(self, message: str, status_code: Optional[int] = None) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.is_waf_blocked = status_code in {403, 429}


class IngressoClient:
    """Cliente HTTP com retry exponencial para 5xx/timeout e pausa amigável."""

    def __init__(
        self,
        partnership: str = "home",
        timeout: int = 15,
        pause_min: float = 0.3,
        pause_max: float = 0.5,
        max_retries: int = 3,
    ) -> None:
        if partnership not in {"home", "ingresso.com"}:
            raise ValueError(f"Partnership inválido: {partnership}")
        self.partnership = partnership
        self.timeout = timeout
        self.pause_min = pause_min
        self.pause_max = pause_max
        self.max_retries = max_retries
        self.session = requests.Session()
        self.session.headers.update(DEFAULT_HEADERS)
        self._has_requested = False

    def _sleep_between_requests(self) -> None:
        if self._has_requested and self.pause_max > 0:
            time.sleep(random.uniform(self.pause_min, self.pause_max))
        self._has_requested = True

    def _get_json(self, url: str, params: Optional[Dict[str, str]] = None) -> Any:
        self._sleep_between_requests()
        last_error: Optional[Exception] = None

        for attempt in range(1, self.max_retries + 1):
            try:
                response = self.session.get(url, params=params, timeout=self.timeout)
                status = response.status_code

                if status == 200:
                    return response.json()

                # Bloqueio WAF/Cloudflare ou erro 4xx não deve mascarar status HTTP
                if 400 <= status < 500:
                    raise IngressoAPIError(
                        f"HTTP {status} em {url}",
                        status_code=status,
                    )

                # 5xx: tentar novamente com backoff exponencial
                last_error = IngressoAPIError(
                    f"HTTP {status} (tentativa {attempt}/{self.max_retries})",
                    status_code=status,
                )
            except (requests.Timeout, requests.ConnectionError) as exc:
                last_error = IngressoAPIError(
                    f"Timeout/erro de rede (tentativa {attempt}/{self.max_retries}): {exc}",
                    status_code=None,
                )
            except IngressoAPIError:
                raise
            except ValueError as exc:
                raise IngressoAPIError(f"JSON inválido retornado por {url}: {exc}", status_code=200) from exc

            if attempt < self.max_retries:
                backoff = (2 ** (attempt - 1)) + random.uniform(0.1, 0.4)
                time.sleep(backoff)

        assert last_error is not None
        raise last_error

    def get_theater_dates(self, city_id: int, theater_id: int) -> List[Dict[str, Any]]:
        """Etapa 1: retorna todas as datas disponíveis já com o array sessionTypes."""
        url = (
            f"{BASE_URL}/sessions/city/{city_id}/theater/{theater_id}"
            f"/dates/partnership/{self.partnership}"
        )
        payload = self._get_json(url)
        if not isinstance(payload, list):
            return []
        return payload

    def get_sessions_grouped_by_type(
        self, city_id: int, theater_id: int, iso_date: str
    ) -> Dict[str, Any]:
        """Etapa 2: payload leve agrupado por sessionType para uma data específica."""
        url = (
            f"{BASE_URL}/sessions/city/{city_id}/theater/{theater_id}"
            f"/partnership/{self.partnership}/groupBy/sessionType"
        )
        payload = self._get_json(url, params={"date": iso_date})
        if isinstance(payload, list):
            return payload[0] if payload else {"date": iso_date, "movies": []}
        if isinstance(payload, dict):
            return payload
        return {"date": iso_date, "movies": []}
