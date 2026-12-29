import {css, html} from 'lit';
import {dateFormatter, formatDateOnly, parseMatchDate, t} from '../i18n.js';
import {liveIndicator, interruptionLabel} from './shared-match-status.js';
import {localizeTeamName} from './shared-localization.js';
import {resolveMatchOutcome, isTeamResultForSide} from './shared-match-result.js';
import {scoreText, finalStatusText} from './shared-score.js';

export function formBadge(result, lang) {
  return result ? html`<span class="form-badge ${result}" title=${t('profile.' + ({W:'wins',D:'draws',L:'losses'})[result], lang)}>${t('form.' + result, lang)}</span>` : '';
}

// One representation for the dashboard and the nested standings sheet.
export function fixtureList(title, matches, team, lang, open, timeZone) {
  if (!matches.length) return '';
  const clock = dateFormatter('clock',lang,timeZone);
  const translate = key => t(key,lang);
  return html`<div class="fixture-list">
    <h4>${title}</h4>
    <div class="fixture-rows">${matches.map(m => {
      const outcome = resolveMatchOutcome(m);
      const result = team && isTeamResultForSide(m, team);
      const stamp = m.date_iso || m.date;
      const parsed = parseMatchDate(stamp);
      const stop = interruptionLabel(outcome.statusCode,lang);
      const score = stop ? t('match.vs',lang) : outcome.isPending
        ? (parsed && !m.time_tbd ? clock.format(parsed) : t('match.vs',lang))
        : `${scoreText(m.home_score, '–')} – ${scoreText(m.away_score, '–')}`;
      const sub = outcome.isLive ? liveIndicator(m,lang)
        : stop || finalStatusText(outcome, translate, true);
      const crest = side => {
        const logo = m[side + '_logo'];
        return logo && logo !== 'N/A' ? html`<img src=${logo} alt="" loading="lazy"
          @error=${e => e.target.hidden = true} @load=${e => e.target.hidden = false}>` : '';
      };
      return html`<button class="fixture" data-event=${m.event_id || ''} type="button" aria-haspopup="dialog" @click=${() => open(m)}>
        <time>${formatDateOnly(stamp,lang,timeZone) || ''}</time>
        <span class="fixture-side home"><span>${localizeTeamName(m.home_team,lang)}</span>${crest('home')}</span>
        <b class="fixture-score ${result || ''}">${score}${sub ? html`<small>${sub}</small>` : ''}</b>
        <span class="fixture-side away">${crest('away')}<span>${localizeTeamName(m.away_team,lang)}</span></span>
        <span class="fixture-end">${formBadge(result,lang)}<span aria-hidden="true">›</span></span>
      </button>`;
    })}</div>
  </div>`;
}

export const fixtureStyles = css`
  .fixture:has(.slh-live.verbose) {--score-width:84px}
  .fixture-score .slh-live {font-size:9px;max-width:100%;box-sizing:border-box}
  .fixture-list{container-type:inline-size;margin:14px 0;color:var(--cl-text)}
  .fixture-list h4,.slh-standing .recent h4{margin:0 0 8px;font-size:12px;letter-spacing:.04em;text-transform:uppercase;color:var(--cl-text-2)}
  .fixture-rows{overflow:hidden;border:1px solid var(--cl-divider);border-radius:12px}
  .fixture-list button.fixture{display:grid;grid-template-columns:52px minmax(0,1fr) var(--score-width,64px) minmax(0,1fr) 52px;width:100%;box-sizing:border-box;
    background:none;color:inherit;align-items:center;text-align:center;padding:7px 10px;gap:7px;min-height:43px;cursor:pointer;
    border:0;font:inherit;font-weight:600;font-size:13px;font-variant-numeric:tabular-nums}
  .fixture-list .fixture+.fixture{border-top:1px solid var(--cl-divider)}
  .fixture-list .fixture:hover{background:color-mix(in srgb,var(--cl-accent) 8%,transparent)}
  .fixture-list .fixture:focus-visible{outline:2px solid var(--cl-accent);outline-offset:-2px}
  .fixture time{font-weight:500;font-size:12px;color:var(--cl-text-2);text-align:left}
  .fixture-side,.fixture-end,.slh-standing .recent{display:flex;align-items:center;gap:7px}
  .fixture-side{overflow-wrap:anywhere;line-height:1.28;text-align:left;min-width:0}
  .fixture-side.home,.fixture-end{justify-content:flex-end;text-align:right}
  .fixture-end{font-size:17px;color:var(--cl-text-2)}
  .fixture-side img{height:22px;width:22px;flex:none;object-fit:contain}
  .fixture-score{border-radius:8px;line-height:1.25;padding:5px 3px;background:var(--cl-divider);font-size:14px}
  .fixture-score small{display:block;font-size:10px}
  .fixture-score.W,.form-badge.W,.slh-standing .W{--tone:color-mix(in srgb,#08ab6a 68%,var(--cl-text))}
  .fixture-score.L,.form-badge.L,.slh-standing .L{--tone:color-mix(in srgb,#ed405c 73%,var(--cl-text))}
  .fixture-score.D,.form-badge.D,.slh-standing .D{--tone:var(--cl-text-2)}
  .form-badge,.fixture-score:is(.W,.D,.L),.slh-standing dl>div{color:var(--tone,var(--cl-text));background:color-mix(in srgb,var(--tone,var(--cl-text)) 10%,var(--cl-bg))}
  .form-badge{display:inline-grid;place-items:center;width:22px;height:22px;border-radius:7px;font-size:11px;font-weight:800}
  @container(max-width:500px){
    .fixture-list button.fixture{padding:7px 5px;gap:4px;grid-template-columns:36px minmax(0,1fr) var(--score-width,48px) minmax(0,1fr) 30px;font-size:12px}
    .fixture time{font-size:10px;text-align:center}.fixture-side,.fixture-end{gap:4px}.fixture-side img{width:17px;height:17px}
    .fixture-score{font-size:12px}.fixture-end:has(.form-badge) span[aria-hidden]{display:none}
  }
  @container(max-width:326px){
    .fixture-side{flex-direction:column;text-align:center!important}.fixture-side.home img{order:-1}
    .fixture-list button.fixture{font-size:11px;grid-template-columns:32px minmax(0,1fr) var(--score-width,43px) minmax(0,1fr) 23px}
  }
`;
