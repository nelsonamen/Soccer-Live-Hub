import { html, css } from 'lit';

export const weatherBadgeStyles = css`
  .weather-badge {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 6px 10px;
    border-radius: 6px;
    background: rgba(0, 0, 0, 0.1);
    font-size: 12px;
    color: var(--primary-text-color);
  }
  .weather-icon {
    font-size: 18px;
  }
  .weather-temp {
    font-weight: 600;
  }
  .weather-wind {
    font-size: 11px;
    opacity: 0.7;
  }
`;

export function renderWeatherBadge(weather) {
  if (!Number.isFinite(weather?.temp) || !['C', 'F'].includes(weather.unit)) return null;
  return html`<div class="weather-badge"><span class="weather-temp">${weather.temp}°${weather.unit}</span></div>`;
}
