// Pure, lit-free localization helpers for group prefixes, glued phase text
// emitted by upstream sanitizers, and ISO/UEFA country & national team names.

const LOCALE_MAP = {
  en: 'en-GB',
  nl: 'nl-NL',
  it: 'it-IT',
  fr: 'fr-FR',
  de: 'de-DE',
  es: 'es-ES',
  pt: 'pt-PT',
};

const GROUP_PREFIX_RE = /^(?:group|grupo|groep|groupe|gruppe|gruppo)\s+([a-z0-9][a-z0-9\s./-]*)$/i;

/**
 * Repair common glued phase labels created when an upstream sanitizer strips
 * "/" or "-" without inserting whitespace (e.g. "Promotionrelegation Playoffs").
 */
export function repairGluedPhaseWords(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  return s
    .replace(/\bpromotionrelegation\b/gi, 'Promotion/Relegation')
    .replace(/\bpromotionplayoffs?\b/gi, m => `Promotion ${m.slice(9)}`)
    .replace(/\brelegationplayoffs?\b/gi, m => `Relegation ${m.slice(10)}`)
    .replace(/\brelegationplayouts?\b/gi, m => `Relegation ${m.slice(10)}`)
    .replace(/\bknockoutplayoffs?\b/gi, m => `Knockout ${m.slice(8)}`)
    .replace(/\bquarterfinals?\b/gi, m => m.length === 13 ? 'Quarter-finals' : 'Quarter-final')
    .replace(/\bsemifinals?\b/gi, m => m.length === 10 ? 'Semi-finals' : 'Semi-final')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Localise group names across Standings, MiniStandings, Bracket Groups, and editors.
 * Translates "Group A1" -> "Grupo A1" (pt/es), "Groep A1" (nl), etc.
 */
export function formatGroupLabel(name, translateFn, totalGroups = 1) {
  const tFn = typeof translateFn === 'function' ? translateFn : (k, v) => (k === 'group.label' && v?.id ? `Group ${v.id}` : k);
  const raw = String(name || '').trim();
  if (!raw || raw.toLowerCase() === 'n/a') return tFn('card.standings');
  const lower = raw.toLowerCase();

  if (lower === 'league phase' || lower === 'fase de liga' || lower === 'league-phase') {
    return tFn('round.league_phase');
  }
  if (lower === 'group stage' || lower === 'fase de grupos' || lower === 'group-stage') {
    return tFn('round.group_stage');
  }

  const groupMatch = raw.match(GROUP_PREFIX_RE);
  if (groupMatch) {
    const id = groupMatch[1].trim().toUpperCase();
    return tFn('group.label', { id });
  }

  if (totalGroups <= 1 && (lower === 'standings' || lower === 'table' || lower === 'regular season' || lower === 'regular-season' || lower === 'classificação')) {
    return tFn('card.standings');
  }

  return raw;
}

// Compact ISO 3166-1 alpha-2 map for UEFA + major international national teams.
// Browser-native Intl.DisplayNames resolves localised names across all 7 languages.
const COUNTRY_NAME_TO_ISO = {
  'south africa':'ZA', qatar:'QA', paraguay:'PY', ecuador:'EC', 'ivory coast':'CI',
  curacao:'CW', tunisia:'TN', iran:'IR', 'new zealand':'NZ', 'saudi arabia':'SA',
  'cape verde':'CV', iraq:'IQ', algeria:'DZ', jordan:'JO', uzbekistan:'UZ',
  'congo dr':'CD', panama:'PA', ghana:'GH',
  albania: 'AL', andorra: 'AD', armenia: 'AM', austria: 'AT', azerbaijan: 'AZ',
  belarus: 'BY', belgium: 'BE', 'bosnia and herzegovina': 'BA', 'bosnia-herzegovina': 'BA', bosnia: 'BA',
  bulgaria: 'BG', croatia: 'HR', cyprus: 'CY', czechia: 'CZ', 'czech republic': 'CZ',
  denmark: 'DK', estonia: 'EE', 'faroe islands': 'FO', finland: 'FI', france: 'FR',
  georgia: 'GE', germany: 'DE', gibraltar: 'GI', greece: 'GR', hungary: 'HU',
  iceland: 'IS', 'republic of ireland': 'IE', ireland: 'IE', israel: 'IL', italy: 'IT',
  kazakhstan: 'KZ', kosovo: 'XK', latvia: 'LV', liechtenstein: 'LI', lithuania: 'LT', luxembourg: 'LU',
  malta: 'MT', moldova: 'MD', montenegro: 'ME', netherlands: 'NL', holland: 'NL',
  'north macedonia': 'MK', 'macedonia': 'MK', norway: 'NO', poland: 'PL', portugal: 'PT',
  romania: 'RO', russia: 'RU', 'san marino': 'SM', serbia: 'RS', slovakia: 'SK',
  slovenia: 'SI', spain: 'ES', sweden: 'SE', switzerland: 'CH',
  turkiye: 'TR', turkey: 'TR', ukraine: 'UA',
  argentina: 'AR', australia: 'AU', brazil: 'BR', canada: 'CA', chile: 'CL', colombia: 'CO',
  egypt: 'EG', japan: 'JP', mexico: 'MX', morocco: 'MA', nigeria: 'NG', senegal: 'SN',
  'south korea': 'KR', 'united states': 'US', usa: 'US', uruguay: 'UY',
};

// UK home nations are not ISO alpha-2 regions in Intl.DisplayNames.
const NON_ISO_TEAMS = {
  england: { pt: 'Inglaterra', es: 'Inglaterra', fr: 'Angleterre', it: 'Inghilterra', nl: 'Engeland', de: 'England', en: 'England' },
  scotland: { pt: 'Escócia', es: 'Escocia', fr: 'Écosse', it: 'Scozia', nl: 'Schotland', de: 'Schottland', en: 'Scotland' },
  wales: { pt: 'País de Gales', es: 'Gales', fr: 'Pays de Galles', it: 'Galles', nl: 'Wales', de: 'Wales', en: 'Wales' },
  'northern ireland': { pt: 'Irlanda do Norte', es: 'Irlanda del Norte', fr: 'Irlande du Nord', it: 'Irlanda del Nord', nl: 'Noord-Ierland', de: 'Nordirland', en: 'Northern Ireland' },
};

// Preferred PT-PT exonyms where CLDR/ICU can occasionally differ or keep older forms.
const COUNTRY_OVERRIDES = {
  CZ: { pt: 'Chéquia' },
  NL: { pt: 'Países Baixos' },
  TR: { pt: 'Turquia' },
  MK: { pt: 'Macedónia do Norte' },
  PL: { pt: 'Polónia' },
  RO: { pt: 'Roménia' },
  SI: { pt: 'Eslovénia' },
  SK: { pt: 'Eslováquia' },
  LV: { pt: 'Letónia' },
  EE: { pt: 'Estónia' },
  LT: { pt: 'Lituânia' },
  AM: { pt: 'Arménia' },
  BA: { pt: 'Bósnia e Herzegovina' },
  IS: { pt: 'Islândia' },
};

const _displayNamesCache = new Map();

function getRegionDisplayNames(lang) {
  const code = String(lang || 'en').split(/[-_]/)[0].toLowerCase();
  if (_displayNamesCache.has(code)) return _displayNamesCache.get(code);
  let instance = null;
  try {
    if (typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function') {
      instance = new Intl.DisplayNames([LOCALE_MAP[code] || code], { type: 'region' });
    }
  } catch (_) {
    instance = null;
  }
  _displayNamesCache.set(code, instance);
  return instance;
}

/**
 * Localise international national team / country names generically using
 * ISO-3166 region display names. Club names pass through untouched.
 */
export function localizeTeamName(name, lang = 'en') {
  const raw = String(name || '').trim();
  if (!raw || raw.toLowerCase() === 'n/a') return raw;
  const langKey = String(lang || 'en').split(/[-_]/)[0].toLowerCase();
  if (langKey === 'en') return raw;

  const folded = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

  if (NON_ISO_TEAMS[folded]?.[langKey]) return NON_ISO_TEAMS[folded][langKey];

  const iso = COUNTRY_NAME_TO_ISO[folded];
  if (!iso) return raw;
  if (COUNTRY_OVERRIDES[iso]?.[langKey]) return COUNTRY_OVERRIDES[iso][langKey];

  const dn = getRegionDisplayNames(langKey);
  if (dn) {
    try {
      const localized = dn.of(iso);
      if (localized && localized !== iso) return localized;
    } catch (_) {
      /* fall through to original */
    }
  }
  return raw;
}
