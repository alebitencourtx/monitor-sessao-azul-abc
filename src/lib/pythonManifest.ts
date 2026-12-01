export interface PythonFileManifestItem {
  relativePath: string;
  language: 'python' | 'yaml' | 'text' | 'markdown';
  description: string;
}

export const PYTHON_FILE_MANIFEST: readonly PythonFileManifestItem[] = [
  {
    relativePath: 'src/config.py',
    language: 'python',
    description:
      'Catálogo confirmado dos 7 cinemas (Santo André e SBC), termos padrão e leitura de variáveis de ambiente.',
  },
  {
    relativePath: 'src/ingresso_api.py',
    language: 'python',
    description:
      'Cliente HTTP com requests.Session, User-Agent de navegador, retry exponencial e pausa entre chamadas.',
  },
  {
    relativePath: 'src/main.py',
    language: 'python',
    description:
      'Orquestrador em 2 etapas, janela America/Sao_Paulo, isolamento de falhas por cinema/data e formatação de relatório.',
  },
  {
    relativePath: 'src/notifier.py',
    language: 'python',
    description: 'Envio de relatório via e-mail SMTP com suporte a STARTTLS (587) e SSL (465).',
  },
  {
    relativePath: 'tests/test_filter.py',
    language: 'python',
    description:
      'Testes unitários validando normalização, fuso horário BRT, filtro VIP, ordenação cronológica e payloads reais.',
  },
  {
    relativePath: '.github/workflows/monitor.yml',
    language: 'yaml',
    description:
      'Workflow do GitHub Actions agendado a cada 6h (cron 7 2,8,14,20 * * * · 05h07, 11h07, 17h07 e 23h07 BRT) com workflow_dispatch.',
  },
  {
    relativePath: 'requirements.txt',
    language: 'text',
    description: 'Dependências enxutas de produção (requests e tzdata).',
  },
  {
    relativePath: 'README.md',
    language: 'markdown',
    description:
      'Guia rápido de execução local, POCs (VIP e Macro XE) e configuração de Secrets SMTP no GitHub Actions.',
  },
] as const;
