"""Testes unitários com os payloads JSON reais da seção 5 (UCI Metrópole)."""

import unittest
from datetime import datetime, timezone

from src.config import THEATERS
from src.main import (
    extract_matching_sessions,
    get_sao_paulo_window,
    is_unknown_session_type,
    matches_filter_terms,
    normalize_text,
    triage_dates,
)

UCI_DATES_PAYLOAD = [
    {
        "date": "2026-12-01",
        "dateFormatted": "01/12",
        "dayOfWeek": "terça-feira",
        "isToday": True,
        "sessionTypes": ["Normal", "Dublado", "Nacional", "Vip", "XPLUS", "Legendado"],
    }
]

UCI_GROUPBY_PAYLOAD = {
    "date": "2026-12-01",
    "dateFormatted": "01/12",
    "dayOfWeek": "terça-feira",
    "isToday": True,
    "movies": [
        {
            "id": "11021",
            "title": "A Escolha Perfeita 2",
            "rooms": None,
            "sessionTypes": [
                {
                    "type": ["Normal", "Legendado"],
                    "sessions": [
                        {
                            "id": "87814118",
                            "price": 30.78,
                            "room": "Sala 8",
                            "type": ["Normal", "Legendado"],
                            "types": [
                                {"id": 1, "name": "Normal", "alias": "2D", "display": False},
                                {"id": 0, "name": "Legendado", "alias": "LEG", "display": True},
                            ],
                            "date": {"localDate": "2026-12-01T16:30:00-03:00"},
                            "time": "16:30",
                            "siteURL": "https://checkout.ingresso.com/?sessionId=87814118&partnership=ingresso.com",
                            "hasSeatSelection": True,
                        }
                    ],
                },
                {
                    "type": ["Vip", "Legendado"],
                    "sessions": [
                        {
                            "id": "87814199",
                            "price": 47.88,
                            "room": "Sala 3",
                            "type": ["Vip", "Legendado"],
                            "types": [
                                {"id": 7, "name": "Vip", "alias": "VIP", "display": True},
                                {"id": 0, "name": "Legendado", "alias": "LEG", "display": True},
                            ],
                            "date": {"localDate": "2026-12-01T19:15:00-03:00"},
                            "time": "19:15",
                            "siteURL": "https://checkout.ingresso.com/?sessionId=87814199&partnership=home",
                            "hasSeatSelection": True,
                        }
                    ],
                },
            ],
        }
    ],
}


class TestMonitorFilter(unittest.TestCase):
    def test_catalog_has_7_confirmed_theaters_only(self) -> None:
        self.assertEqual(len(THEATERS), 7)
        names = [normalize_text(t.name) for t in THEATERS]
        self.assertFalse(any("iguatemi" in n for n in names))

    def test_normalize_and_filter_terms(self) -> None:
        self.assertEqual(normalize_text("Sessão Azul"), "sessao azul")
        self.assertEqual(matches_filter_terms("Sessão Azul", ["azul", "tea"]), ["azul"])
        self.assertEqual(matches_filter_terms("Vip", ["vip"]), ["vip"])
        self.assertEqual(matches_filter_terms("Teatro", ["tea"]), [])

    def test_sao_paulo_timezone_window(self) -> None:
        utc_dt = datetime(2026, 12, 1, 1, 30, tzinfo=timezone.utc)
        start, end = get_sao_paulo_window(10, utc_dt)
        self.assertEqual(start.isoformat(), "2026-11-30")
        self.assertEqual(end.isoformat(), "2026-12-10")

    def test_stage1_triage_vip(self) -> None:
        flagged, seen, unknown = triage_dates(
            UCI_DATES_PAYLOAD,
            start_iso="2026-12-01",
            end_iso="2026-12-11",
            normalized_terms=["vip"],
            flag_unknown_types=False,
        )
        self.assertEqual(len(flagged), 1)
        self.assertIn("Vip", seen)
        self.assertEqual(unknown, [])

    def test_stage2_extract_vip_from_real_payload(self) -> None:
        uci = next(t for t in THEATERS if t.theater_id == 1581)
        matches = extract_matching_sessions(
            uci,
            UCI_GROUPBY_PAYLOAD,
            normalized_terms=["vip"],
            flag_unknown_types=False,
        )
        self.assertEqual(len(matches), 1)
        self.assertEqual(matches[0].movie_title, "A Escolha Perfeita 2")
        self.assertEqual(matches[0].price, 47.88)
        self.assertEqual(matches[0].room, "Sala 3")

    def test_unknown_session_type_detection(self) -> None:
        self.assertFalse(is_unknown_session_type("XPLUS"))
        self.assertFalse(is_unknown_session_type("Macro XE"))
        self.assertFalse(is_unknown_session_type("Infinity Vision"))
        self.assertTrue(is_unknown_session_type("Sessão Azul"))

    def test_sanitize_checkout_url(self) -> None:
        from src.main import sanitize_checkout_url

        self.assertEqual(sanitize_checkout_url("javascript:alert(1)"), "")
        self.assertEqual(sanitize_checkout_url("data:text/html,hi"), "")
        self.assertEqual(
            sanitize_checkout_url("https://checkout.ingresso.com/?sessionId=1&partnership=home"),
            "https://checkout.ingresso.com/?sessionId=1&partnership=home",
        )


if __name__ == "__main__":
    unittest.main()
