import { css } from "lit";

export const soccerCardShellStyles = css`
  :host {
    -webkit-tap-highlight-color: transparent;
  }

  button:focus-visible,
  [role="button"]:focus-visible,
  select:focus-visible,
  input:focus-visible,
  summary:focus-visible,
  a:focus-visible {
    outline: 2px solid var(--cl-accent, #0284c7);
    outline-offset: 2px;
  }
`;
