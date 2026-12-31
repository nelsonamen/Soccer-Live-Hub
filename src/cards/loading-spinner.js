import { html, css } from 'lit';

export const spinnerStyles = css`
  .spinner-container {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;
    min-height: 100px;
  }

  .spinner {
    display: inline-block;
    width: 20px;
    height: 20px;
    border: 2px solid var(--cl-chip-border, rgba(255, 255, 255, 0.3));
    border-radius: 50%;
    border-top-color: var(--cl-accent, var(--primary-color, #2196F3));
    animation: spinner-rotate 1s linear infinite;
  }

  @keyframes spinner-rotate {
    to { transform: rotate(360deg); }
  }

  .spinner-text {
    margin-left: 12px;
    font-size: 12px;
    color: var(--cl-text-2, var(--secondary-text-color));
  }
`;

export const renderLoading = (message = 'Loading...') => html`
  <div class="spinner-container">
    <div class="spinner"></div>
    <span class="spinner-text">${message}</span>
  </div>
`;
