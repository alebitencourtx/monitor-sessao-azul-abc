import { Partnership, TheaterConfig } from './catalog';
import {
  formatIsoDateBr,
  IngressoDateEntry,
  IngressoGroupByDayPayload,
  SourceMode,
} from './monitorEngine';

const WEEKDAYS_PT = [
  'domingo',
  'segunda-feira',
  'terça-feira',
  'quarta-feira',
  'quinta-feira',
  'sexta-feira',
  'sábado',
];

function getWeekdayPt(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return WEEKDAYS_PT[dt.getUTCDay()];
}

function buildCheckoutUrl(sessionId: string, partnership: Partnership, slug: string): string {
  if (partnership === 'home') {
    return `https://checkout.ingresso.com/?sessionId=${sessionId}&partnership=home`;
  }
  return `https://checkout.ingresso.com/?sessionId=${sessionId}&partnership=ingresso.com&ing_source=api&ing_medium=link-checkout&ing_campaign=ingresso.com&ing_content=${slug}`;
}

/**
 * Exact real JSON payload from Section 5 of the technical specification (UCI Metrópole, 2026-12-01)
 * used in unit tests and deterministic fixture mode.
 */
export const SPEC_UCI_DATES_SAMPLE: IngressoDateEntry = {
  date: '2026-12-01',
  dateFormatted: '01/12',
  dayOfWeek: 'terça-feira',
  isToday: true,
  sessionTypes: ['Normal', 'Dublado', 'Nacional', 'Vip', 'XPLUS', 'Legendado'],
};

export const SPEC_UCI_GROUPBY_SAMPLE: IngressoGroupByDayPayload = {
  date: '2026-12-01',
  dateFormatted: '01/12',
  dayOfWeek: 'terça-feira',
  isToday: true,
  movies: [
    {
      id: '11021',
      title: 'A Escolha Perfeita 2',
      sessionTypes: [
        {
          type: ['Normal', 'Legendado'],
          sessions: [
            {
              id: '87814118',
              price: 30.78,
              room: 'Sala 8',
              type: ['Normal', 'Legendado'],
              types: [
                { id: 1, name: 'Normal', alias: '2D', display: false },
                { id: 0, name: 'Legendado', alias: 'LEG', display: true },
              ],
              date: { localDate: '2026-12-01T16:30:00-03:00' },
              time: '16:30',
              siteURL:
                'https://checkout.ingresso.com/?sessionId=87814118&partnership=ingresso.com&ing_source=api&ing_medium=link-checkout&ing_campaign=ingresso.com&ing_content=a-escolha-perfeita-2',
              hasSeatSelection: true,
            },
          ],
        },
        {
          type: ['Vip', 'Legendado'],
          sessions: [
            {
              id: '87814199',
              price: 47.88,
              room: 'Sala 3',
              type: ['Vip', 'Legendado'],
              types: [
                { id: 7, name: 'Vip', alias: 'VIP', display: true },
                { id: 0, name: 'Legendado', alias: 'LEG', display: true },
              ],
              date: { localDate: '2026-12-01T19:15:00-03:00' },
              time: '19:15',
              siteURL:
                'https://checkout.ingresso.com/?sessionId=87814199&partnership=ingresso.com&ing_source=api&ing_medium=link-checkout&ing_campaign=ingresso.com&ing_content=a-escolha-perfeita-2',
              hasSeatSelection: true,
            },
          ],
        },
      ],
    },
  ],
};

export function getFixtureDatesForTheater(
  theater: TheaterConfig,
  windowDates: readonly string[],
  mode: SourceMode
): { httpStatus: number; data?: IngressoDateEntry[]; errorMessage?: string } {
  if (mode === 'fixture_waf' && (theater.theaterId === 1173 || theater.theaterId === 1103)) {
    return {
      httpStatus: theater.theaterId === 1173 ? 403 : 429,
      errorMessage:
        theater.theaterId === 1173
          ? 'Acesso bloqueado pelo Cloudflare WAF (HTTP 403 Forbidden)'
          : 'Limite de requisicoes excedido (HTTP 429 Too Many Requests)',
    };
  }

  const d0 = windowDates[0];
  const d2 = windowDates[Math.min(2, windowDates.length - 1)];
  const d5 = windowDates[Math.min(5, windowDates.length - 1)];

  const includeAzul = mode === 'fixture' || mode === 'fixture_waf';

  switch (theater.theaterId) {
    case 1581: // UCI Metrópole
      return {
        httpStatus: 200,
        data: [
          {
            date: d0,
            dateFormatted: formatIsoDateBr(d0),
            dayOfWeek: getWeekdayPt(d0),
            isToday: true,
            sessionTypes: ['Normal', 'Dublado', 'Nacional', 'Vip', 'XPLUS', 'Legendado'],
          },
          {
            date: d5,
            dateFormatted: formatIsoDateBr(d5),
            dayOfWeek: getWeekdayPt(d5),
            isToday: false,
            sessionTypes: includeAzul
              ? ['Normal', 'Dublado', 'Vip', 'Sessão Azul']
              : ['Normal', 'Dublado', 'Vip', 'XPLUS'],
          },
        ],
      };

    case 1103: // Cinépolis São Bernardo do Campo
      return {
        httpStatus: 200,
        data: [
          {
            date: d0,
            dateFormatted: formatIsoDateBr(d0),
            dayOfWeek: getWeekdayPt(d0),
            isToday: true,
            sessionTypes: ['Normal', 'Dublado', 'Legendado', 'Macro XE', 'Vip'],
          },
          {
            date: d2,
            dateFormatted: formatIsoDateBr(d2),
            dayOfWeek: getWeekdayPt(d2),
            isToday: false,
            sessionTypes: includeAzul
              ? ['Normal', 'Dublado', 'Macro XE', 'Cine Inclusivo']
              : ['Normal', 'Dublado', 'Macro XE'],
          },
        ],
      };

    case 350: // Cinemark Grand Plaza Shopping
      return {
        httpStatus: 200,
        data: [
          {
            date: d0,
            dateFormatted: formatIsoDateBr(d0),
            dayOfWeek: getWeekdayPt(d0),
            isToday: true,
            sessionTypes: ['Normal', 'Dublado', 'Legendado', 'XD', 'D-BOX'],
          },
          {
            date: d5,
            dateFormatted: formatIsoDateBr(d5),
            dayOfWeek: getWeekdayPt(d5),
            isToday: false,
            sessionTypes: includeAzul
              ? ['Normal', 'Dublado', 'XD', 'Sessão Sensorial']
              : ['Normal', 'Dublado', 'XD'],
          },
        ],
      };

    case 1159: // Cinemark Golden Square
      return {
        httpStatus: 200,
        data: [
          {
            date: d0,
            dateFormatted: formatIsoDateBr(d0),
            dayOfWeek: getWeekdayPt(d0),
            isToday: true,
            sessionTypes: ['Normal', 'Dublado', 'Legendado', '3D', 'Cinematerna'],
          },
        ],
      };

    case 599: // Playarte Multiplex ABC
      return {
        httpStatus: 200,
        data: [
          {
            date: d0,
            dateFormatted: formatIsoDateBr(d0),
            dayOfWeek: getWeekdayPt(d0),
            isToday: true,
            sessionTypes: ['Normal', 'Dublado', 'Legendado', 'Nacional'],
          },
        ],
      };

    case 347: // Cinemark Extra Anchieta
      return {
        httpStatus: 200,
        data: [
          {
            date: d0,
            dateFormatted: formatIsoDateBr(d0),
            dayOfWeek: getWeekdayPt(d0),
            isToday: true,
            sessionTypes: ['Normal', 'Dublado', 'Legendado'],
          },
        ],
      };

    case 1173: // Cinemark Atrium
    default:
      return {
        httpStatus: 200,
        data: [
          {
            date: d0,
            dateFormatted: formatIsoDateBr(d0),
            dayOfWeek: getWeekdayPt(d0),
            isToday: true,
            sessionTypes: ['Normal', 'Dublado', 'Legendado', '3D'],
          },
        ],
      };
  }
}

export function getFixtureDayPayload(
  theater: TheaterConfig,
  date: string,
  partnership: Partnership,
  windowDates: readonly string[],
  mode: SourceMode
): IngressoGroupByDayPayload {
  const d0 = windowDates[0];
  const d2 = windowDates[Math.min(2, windowDates.length - 1)];
  const d5 = windowDates[Math.min(5, windowDates.length - 1)];
  const includeAzul = mode === 'fixture' || mode === 'fixture_waf';

  const base: IngressoGroupByDayPayload = {
    date,
    dateFormatted: formatIsoDateBr(date),
    dayOfWeek: getWeekdayPt(date),
    isToday: date === d0,
    movies: [],
  };

  if (theater.theaterId === 1581 && date === d0) {
    base.movies = [
      {
        id: '11021',
        title: 'A Escolha Perfeita 2',
        sessionTypes: [
          {
            type: ['Normal', 'Legendado'],
            sessions: [
              {
                id: '87814118',
                price: 30.78,
                room: 'Sala 8',
                type: ['Normal', 'Legendado'],
                types: [
                  { id: 1, name: 'Normal', alias: '2D', display: false },
                  { id: 0, name: 'Legendado', alias: 'LEG', display: true },
                ],
                time: '16:30',
                siteURL: buildCheckoutUrl('87814118', partnership, 'a-escolha-perfeita-2'),
              },
            ],
          },
          {
            type: ['Vip', 'Legendado'],
            sessions: [
              {
                id: '87814199',
                price: 47.88,
                room: 'Sala 3',
                type: ['Vip', 'Legendado'],
                types: [
                  { id: 7, name: 'Vip', alias: 'VIP', display: true },
                  { id: 0, name: 'Legendado', alias: 'LEG', display: true },
                ],
                time: '19:15',
                siteURL: buildCheckoutUrl('87814199', partnership, 'a-escolha-perfeita-2'),
              },
              {
                id: '87814205',
                price: 47.88,
                room: 'Sala 4',
                type: ['Vip', 'Dublado'],
                types: [
                  { id: 7, name: 'Vip', alias: 'VIP', display: true },
                  { id: 2, name: 'Dublado', alias: 'DUB', display: true },
                ],
                time: '21:30',
                siteURL: buildCheckoutUrl('87814205', partnership, 'a-escolha-perfeita-2'),
              },
            ],
          },
        ],
      },
    ];
    return base;
  }

  if (theater.theaterId === 1581 && date === d5 && includeAzul) {
    base.movies = [
      {
        id: '33410',
        title: 'Divertida Mente 2',
        sessionTypes: [
          {
            type: ['Sessão Azul', 'Dublado'],
            sessions: [
              {
                id: '90412011',
                price: 22.0,
                room: 'Sala 2',
                type: ['Sessão Azul', 'Dublado'],
                time: '11:00',
                siteURL: buildCheckoutUrl('90412011', partnership, 'divertida-mente-2'),
              },
            ],
          },
        ],
      },
    ];
    return base;
  }

  if (theater.theaterId === 1103 && date === d0) {
    base.movies = [
      {
        id: '41209',
        title: 'Robô Selvagem',
        sessionTypes: [
          {
            type: ['Macro XE', 'Dublado'],
            sessions: [
              {
                id: '89220144',
                price: 39.5,
                room: 'Sala Macro XE 1',
                type: ['Macro XE', 'Dublado'],
                time: '15:40',
                siteURL: buildCheckoutUrl('89220144', partnership, 'robo-selvagem'),
              },
              {
                id: '89220150',
                price: 39.5,
                room: 'Sala Macro XE 1',
                type: ['Macro XE', 'Legendado'],
                time: '18:20',
                siteURL: buildCheckoutUrl('89220150', partnership, 'robo-selvagem'),
              },
            ],
          },
        ],
      },
    ];
    return base;
  }

  if (theater.theaterId === 1103 && date === d2 && includeAzul) {
    base.movies = [
      {
        id: '41209',
        title: 'Robô Selvagem',
        sessionTypes: [
          {
            type: ['Cine Inclusivo', 'Dublado'],
            sessions: [
              {
                id: '89220988',
                price: 19.9,
                room: 'Sala 5',
                type: ['Cine Inclusivo', 'Dublado'],
                time: '11:30',
                siteURL: buildCheckoutUrl('89220988', partnership, 'robo-selvagem'),
              },
            ],
          },
        ],
      },
    ];
    return base;
  }

  if (theater.theaterId === 350 && date === d5 && includeAzul) {
    base.movies = [
      {
        id: '51902',
        title: 'Moana 2',
        sessionTypes: [
          {
            type: ['Sessão Sensorial', 'Dublado'],
            sessions: [
              {
                id: '91003421',
                price: 21.5,
                room: 'Sala 4',
                type: ['Sessão Sensorial', 'Dublado'],
                time: '10:30',
                siteURL: buildCheckoutUrl('91003421', partnership, 'moana-2'),
              },
            ],
          },
        ],
      },
    ];
    return base;
  }

  if (theater.theaterId === 599 && date === d0 && includeAzul) {
    base.movies = [
      {
        id: '60012',
        title: 'Meu Malvado Favorito 4 — Sessão Azul TEA',
        sessionTypes: [
          {
            type: ['Normal', 'Dublado'],
            sessions: [
              {
                id: '91500012',
                price: 18.0,
                room: 'Sala 1',
                type: ['Normal', 'Dublado'],
                time: '11:15',
                siteURL: buildCheckoutUrl('91500012', partnership, 'meu-malvado-favorito-4'),
              },
            ],
          },
        ],
      },
    ];
    return base;
  }

  return base;
}
