import {css, html} from 'lit';
import {t} from '../i18n.js';
import {livePhase} from './shared-event-i18n.js';

export function interruptionLabel(code, lang) {
  const key = {PST:'status.pst', CANC:'status.canc', SUSP:'status.susp'}[code];
  return key ? t(key,lang) : '';
}

export function liveIndicator(match, lang, className = '') {
  const phase = livePhase(match);
  const pause = phase === 'status.halftime' || phase === 'status.extra_time_halftime';
  const shootout = phase === 'status.shootout' || phase === 'status.shootout_start';
  const clock = String(match.clock ?? '').trim();
  const minute = clock && clock !== 'N/A' ? clock : '';
  const extra = phase.startsWith('status.extra_time');
  const title = t(phase,lang);
  const label = pause || shootout || !minute ? title
    : extra ? `${t('status.extra_time_short',lang)} · ${minute}` : minute;
  const wide = pause || shootout || extra || !minute;
  return html`<span class="slh-live ${pause ? 'paused' : ''} ${wide ? 'verbose' : ''} ${className}" title=${title}>
    <i aria-hidden="true"></i>${label}</span>`;
}

export const liveStyles = css`
  .slh-live {
    display:inline-flex;align-items:center;justify-content:center;gap:4px;
    font-weight:750;line-height:1.3;font-variant-numeric:tabular-nums;
    color:var(--cl-live,#ef4444);text-align:center;overflow-wrap:anywhere;
  }
  .slh-live i {width:5px;height:5px;flex:none;border-radius:50%;background:currentColor}
  .slh-live.paused {
    color:#854d0e;background:#fef3c7;text-transform:uppercase;
    padding:3px 6px;border-radius:999px;
  }
  .slh-live.paused i {
    width:3px;height:9px;box-sizing:content-box;border-inline:2px solid currentColor;
    border-radius:0;background:none;
  }
  @media (prefers-reduced-motion:no-preference) {
    .slh-live:not(.paused) i {animation:slh-pulse 1.4s ease-in-out infinite}
    @keyframes slh-pulse {50%{opacity:.35;transform:scale(.75)}}
  }
`;
