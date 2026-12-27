/**
 * Maps ESPN API stat keys to i18n translation keys.
 * Keys that already existed: team.possession, team.shots, team.on_target, team.fouls
 * New keys added: stat.*
 */
const STAT_KEY_MAP = {
  possessionPct:    'team.possession',
  goalDifference:   'stat.goal_difference',
  goalsConceded:    'stat.goals_conceded',
  shotPct:          'stat.shot_pct',
  passPct:          'stat.pass_pct',
  crossPct:         'stat.cross_pct',
  longballPct:      'stat.longball_pct',
  tacklePct:        'stat.tackle_pct',
  totalCrosses:     'stat.crosses',
  totalLongBalls:   'stat.long_balls',
  effectiveTackles: 'stat.effective_tackles',
  effectiveClearance: 'stat.effective_clearance',
  defensiveInterventions: 'stat.defensive_interventions',
  penaltyKickShots: 'stat.penalty_shots',
  totalShots:       'team.shots',
  shotsOnTarget:    'team.on_target',
  foulsCommitted:   'team.fouls',
  goalAssists:      'stat.assists',
  totalGoals:       'stat.goals',
  wonCorners:       'stat.corners',
  appearances:      'stat.appearances',
  shotAssists:      'stat.shot_assists',
  yellowCards:      'stat.yellow_cards',
  redCards:         'stat.red_cards',
  offsides:         'stat.offsides',
  saves:            'stat.saves',
  blockedShots:     'stat.blocked_shots',
  shotsOffTarget:   'stat.shots_off_target',
  expectedGoals:    'stat.expected_goals',
  expectedGoalsOpenPlay:   'stat.expected_goals_open_play',
  expectedGoalsSetPlay:    'stat.expected_goals_set_play',
  expectedGoalsNonPenalty: 'stat.expected_goals_non_penalty',
  expectedGoalsOnTarget:   'stat.expected_goals_on_target',
  touchesInOppositionBox: 'stat.touches_opposition_box',
  bigChances:       'stat.big_chances',
  bigChancesMissed: 'stat.big_chances_missed',
  accuratePasses:   'stat.accurate_passes',
  totalPasses:      'stat.total_passes',
  passesCompleted:  'stat.passes_completed',
  tacklesTotal:     'stat.tackles',
  interceptions:    'stat.interceptions',
  aerialDuelsWon:   'stat.aerial_duels_won',
  freeKickGoals:    'stat.free_kick_goals',
  penaltyGoals:     'stat.penalty_goals',
  accurateCrosses:  'stat.accurate_crosses',
  clearances:       'stat.clearances',
  successfulDribbles: 'stat.successful_dribbles',
  duelsWon:         'stat.duels_won',
  groundDuelsWon:   'stat.ground_duels_won',
  accurateLongBalls: 'stat.accurate_long_balls',
  oppositionHalfPasses: 'stat.opposition_half_passes',
  ownHalfPasses:    'stat.own_half_passes',
  throws:           'stat.throws',
  blocks:           'stat.blocks',
  shotsInsideBox:   'stat.shots_inside_box',
  shotsOutsideBox:  'stat.shots_outside_box',
  hitWoodwork:      'stat.hit_woodwork',
};

const NORMALIZED_STAT_KEYS = Object.fromEntries(
  Object.keys(STAT_KEY_MAP).map(key => [key.replace(/[^a-z0-9]/gi, '').toLowerCase(), key]),
);

Object.assign(NORMALIZED_STAT_KEYS, {
  totaltackles: 'tacklesTotal',
  totalclearance: 'clearances',
  penaltykickgoals: 'penaltyGoals',
  ballpossesion: 'possessionPct',
  touchesoppbox: 'touchesInOppositionBox',
  touchesoppositionbox: 'touchesInOppositionBox',
  bigchance: 'bigChances',
  bigchancemissed: 'bigChancesMissed',
  bigchancemissedtitle: 'bigChancesMissed',
  accuratepass: 'accuratePasses',
  accuratepasses: 'accuratePasses',
  yellowcard: 'yellowCards',
  shotsontarget: 'shotsOnTarget',
  shotsofftarget: 'shotsOffTarget',
  corners: 'wonCorners',
  offsides: 'offsides',
  accuratecrosses: 'accurateCrosses',
  aerialswon: 'aerialDuelsWon',
  clearances: 'clearances',
  dribblessucceeded: 'successfulDribbles',
  duelwon: 'duelsWon',
  fouls: 'foulsCommitted',
  groundduelswon: 'groundDuelsWon',
  interceptions: 'interceptions',
  keepersaves: 'saves',
  longballsaccurate: 'accurateLongBalls',
  tackles: 'tacklesTotal',
  matchstatsheaderstackles: 'tacklesTotal',  // legacy: pre-fix FotMob leaked this raw key
  passes: 'totalPasses',                     // FotMob "passes" = total passes attempted
  // API-Football spells several stats out ("Ball Possession", "Corner Kicks", …);
  // alias them to the same canonical key as the normalized variants so they
  // dedupe against them and pick up a translated label.
  ballpossession: 'possessionPct',
  shotsongoal: 'shotsOnTarget',
  shotsoffgoal: 'shotsOffTarget',
  cornerkicks: 'wonCorners',
  goalkeepersaves: 'saves',
  passesaccurate: 'accuratePasses',
  oppositionhalfpasses: 'oppositionHalfPasses',
  ownhalfpasses: 'ownHalfPasses',
  playerthrows: 'throws',
  redcards: 'redCards',
  shotblocks: 'blocks',
  shotsinsidebox: 'shotsInsideBox',
  shotsoutsidebox: 'shotsOutsideBox',
  shotswoodwork: 'hitWoodwork',
});

/**
 * Returns a human-readable label for an ESPN stat key.
 * Falls back to camelCase → Title Case conversion when no translation exists.
 */
export const canonicalStatKey = key => {
  const rawKey = String(key || '');
  return NORMALIZED_STAT_KEYS[rawKey.replace(/[^a-z0-9]/gi, '').toLowerCase()] || rawKey;
};

export const matchStatRows = (homeStats, awayStats = {}) => {
  const rows = new Map();
  for (const [side, stats] of [['home', homeStats], ['away', awayStats]]) {
    if (!stats || typeof stats !== 'object') continue;
    for (const [name, value] of Object.entries(stats)) {
      if (value == null || value === '') continue;
      const key = canonicalStatKey(name);
      if (!key || key === 'Unknown' || key === 'appearances') continue;
      if (!rows.has(key)) rows.set(key, {key, home:'—', away:'—'});
      const row = rows.get(key);
      if (row[side] !== '—') continue;
      const number = Number(value);
      if (key.endsWith('Pct') && Number.isFinite(number)) {
        const pct = key !== 'possessionPct' && number <= 1 ? number * 100 : number;
        row[side] = Math.round(pct * 10) / 10 + '%';
      } else {
        row[side] = value;
      }
    }
  }
  return [...rows.values()];
};

export const translateStatKey = (key, t) => {
  const rawKey = String(key || '');
  const canonicalKey = canonicalStatKey(rawKey);
  const i18nKey = STAT_KEY_MAP[canonicalKey];
  if (i18nKey) {
    const translated = t(i18nKey);
    if (translated && translated !== i18nKey) return translated;
  }
  return rawKey
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/^./, s => s.toUpperCase())
    .trim();
};
