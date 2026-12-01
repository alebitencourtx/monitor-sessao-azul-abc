# Monitor de Sessões Azuis — ABC Paulista

Monitoramento automatizado em 2 etapas da API de conteúdo do Ingresso.com para sessões adaptadas (TEA / Autismo / Sessão Azul) nos **7 cinemas confirmados** de **Santo André (SP)** e **São Bernardo do Campo (SP)**.

## Recursos

- **Painel Web (GitHub Pages):** atualizado automaticamente via GitHub Actions todos os dias às **11h07 BRT** (`cron: "7 14 * * *"`), com prévia do relatório por e-mail, catálogo dos 7 cinemas, modos de simulação e explorador do pacote Python.
- **Monitor Python (`python-monitor/`):** execução independente em 2 etapas (`/dates` + `/groupBy/sessionType`) com suporte a disparo manual (`workflow_dispatch`) para POCs (`vip`, `macro xe`) e envio de e-mail SMTP opcional.

## Secrets opcionais (E-mail SMTP)

Configure em **Settings → Secrets and variables → Actions** caso deseje receber o relatório diário por e-mail:
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, `SMTP_TO`
