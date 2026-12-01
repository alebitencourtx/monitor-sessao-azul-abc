export interface TheaterConfig {
  city: 'Santo André (SP)' | 'São Bernardo do Campo (SP)';
  cityId: number;
  name: string;
  theaterId: number;
  chain: 'Cinemark' | 'PlayArte' | 'Cinépolis' | 'UCI';
}

export type Partnership = 'home' | 'ingresso.com';

export const ALLOWED_PARTNERSHIPS: readonly Partnership[] = ['home', 'ingresso.com'] as const;

export const THEATERS: readonly TheaterConfig[] = [
  {
    city: 'Santo André (SP)',
    cityId: 45,
    name: 'Cinemark Atrium',
    theaterId: 1173,
    chain: 'Cinemark',
  },
  {
    city: 'Santo André (SP)',
    cityId: 45,
    name: 'Cinemark Grand Plaza Shopping',
    theaterId: 350,
    chain: 'Cinemark',
  },
  {
    city: 'Santo André (SP)',
    cityId: 45,
    name: 'Playarte Multiplex ABC',
    theaterId: 599,
    chain: 'PlayArte',
  },
  {
    city: 'São Bernardo do Campo (SP)',
    cityId: 43,
    name: 'Cinemark Extra Anchieta',
    theaterId: 347,
    chain: 'Cinemark',
  },
  {
    city: 'São Bernardo do Campo (SP)',
    cityId: 43,
    name: 'Cinemark Golden Square',
    theaterId: 1159,
    chain: 'Cinemark',
  },
  {
    city: 'São Bernardo do Campo (SP)',
    cityId: 43,
    name: 'Cinépolis São Bernardo do Campo',
    theaterId: 1103,
    chain: 'Cinépolis',
  },
  {
    city: 'São Bernardo do Campo (SP)',
    cityId: 43,
    name: 'UCI Metrópole',
    theaterId: 1581,
    chain: 'UCI',
  },
] as const;

export const DEFAULT_FILTER_TERMS = [
  'azul',
  'inclusiv',
  'adaptad',
  'tea',
  'autis',
  'sensorial',
] as const;

export const STANDARD_SESSION_TYPES = [
  'normal',
  '2d',
  'dublado',
  'legendado',
  'nacional',
  'original',
  '3d',
  'xd',
  'xplus',
  'macro xe',
  'vip',
  'cinematerna',
  'd-box',
  'imax',
  '4dx',
  'laser',
  'atmos',
  'dolby atmos',
  'prime',
  'bradesco prime',
  'screenx',
  'infinity vision',
] as const;

export interface ScanPreset {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  filterTerms: string;
  daysAhead: number;
  flagUnknownTypes: boolean;
  deepScanTitles: boolean;
}

export const SCAN_PRESETS: readonly ScanPreset[] = [
  {
    id: 'producao',
    label: 'Produção — Sessão Azul (TEA)',
    shortLabel: 'Produção (Azul)',
    description: 'Busca todos os termos de sessões adaptadas/inclusivas e tipos incomuns.',
    filterTerms: DEFAULT_FILTER_TERMS.join(','),
    daysAhead: 10,
    flagUnknownTypes: true,
    deepScanTitles: false,
  },
  {
    id: 'poc-vip',
    label: 'POC 1 — VIP (UCI Metrópole)',
    shortLabel: 'POC 1: VIP',
    description: 'Valida o pipeline ponta a ponta capturando sessões VIP (ex.: UCI Metrópole).',
    filterTerms: 'vip',
    daysAhead: 10,
    flagUnknownTypes: false,
    deepScanTitles: false,
  },
  {
    id: 'poc-macroxe',
    label: 'POC 2 — Macro XE (Cinépolis SBC)',
    shortLabel: 'POC 2: Macro XE',
    description: 'Valida o filtro de termo composto capturando salas Macro XE no Cinépolis SBC.',
    filterTerms: 'macro xe',
    daysAhead: 10,
    flagUnknownTypes: false,
    deepScanTitles: false,
  },
] as const;
