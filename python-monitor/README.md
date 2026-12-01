# Monitor de Sessões Azuis — ABC Paulista (Python + GitHub Actions)

Serviço automatizado em 2 etapas que consulta a API de conteúdo do Ingresso.com **a cada 6 horas** — às **05h07, 11h07, 17h07 e 23h07 BRT** (`cron: "7 2,8,14,20 * * *"`) — para os **7 cinemas confirmados** de Santo André (SP) e São Bernardo do Campo (SP).

## Execução Local

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# 1. Testes unitários com payloads reais
python -m unittest discover -s tests -v

# 2. POC 1 (VIP — UCI Metrópole)
FILTER_TERMS="vip" FLAG_UNKNOWN_TYPES="false" python -m src.main

# 3. POC 2 (Macro XE — Cinépolis SBC)
FILTER_TERMS="macro xe" FLAG_UNKNOWN_TYPES="false" python -m src.main

# 4. Produção (Sessões Azuis / TEA)
python -m src.main
```

## Secrets no GitHub Actions (E-mail SMTP)

Configure em **Settings → Secrets and variables → Actions** (opcional — sem SMTP, o relatório é impresso nos logs do Actions):
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, `SMTP_TO`
