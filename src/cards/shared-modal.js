import {css, html, render} from 'lit';
import {t} from '../i18n.js';
import {liveStyles} from './shared-match-status.js';

const styles = css`
  dialog.slh-modal {
    --pad:clamp(10px,3vw,18px);
    box-sizing:border-box;width:min(580px,100vw - 24px);max-width:none;
    max-height:calc(100vh - 28px);max-height:calc(100dvh - 28px);
    margin:auto;padding:0;overflow:hidden;overscroll-behavior:contain;
    border:1px solid var(--cl-glass-border,#94a3b87a);border-top:3px solid var(--cl-accent,#0284c7);
    border-radius:18px;box-shadow:0 12px 36px #0004;
    background-color:var(--slh-base);
    background-image:linear-gradient(var(--cl-bg),var(--cl-bg));
    color:var(--cl-text,var(--primary-text-color,#182537));
    font:14px/1.35 var(--primary-font-family,sans-serif);text-align:start;overflow-wrap:anywhere;
  }
  dialog.slh-modal[open] {display:flex;flex-direction:column}
  dialog.slh-modal[open]::backdrop {background:rgb(0 0 0 / 60%)}
  dialog.slh-modal[open][data-covered]::backdrop {background:transparent}
  @supports (backdrop-filter:blur(3px)) or (-webkit-backdrop-filter:blur(3px)) {
    dialog.slh-modal[open]:not([data-covered]):not([data-no-blur])::backdrop {
      -webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);
    }
  }
  .slh-modal>.slh-heading {
    display:flex;align-items:center;gap:10px;padding:10px var(--pad);
    border-bottom:1px solid var(--cl-divider,#8884);
  }
  .slh-heading img {width:38px;height:38px;object-fit:contain}
  .slh-heading h3 {margin:0;font:inherit;font-weight:750;font-size:17px}
  .slh-heading small {color:var(--cl-text-2);font-size:12px}
  .slh-modal .slh-heading button {
    flex:none;margin-inline-start:auto;width:40px;height:40px;border-radius:50%;
    font:24px/1 sans-serif;color:inherit;background:#8881;border:0;cursor:pointer;
  }
  .slh-modal .slh-heading button:hover {background:#8883}
  .slh-heading button:focus-visible {outline:2px solid var(--cl-accent,#0284c7)}
  .slh-modal>.slh-content {
    overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;padding:var(--pad);
  }
  .slh-calendar>.slh-content {padding:0}
`;

// Native dialogs provide focus containment and inert background controls, even
// inside HA shadow roots. Share one scroll lock and dim only the top sheet.
const stack = [];
let globalStyle;
let reduceBlur = false;

// Software rendering can repaint the entire dashboard during a scroll.
// Sample only the first scroll of a sheet. Ignore isolated missed frames.
function checkScrollSpeed(dialog) {
  let last, slow = 0, frames = 0;
  function sample(now) {
    if (document.hidden || dialog !== stack.at(-1)) return;
    if (last !== undefined && now - last > 28) slow++;
    last = now;
    if (frames++ < 8) requestAnimationFrame(sample);
    else if (slow >= 5) {
      reduceBlur = true;
      for (const sheet of stack) sheet.setAttribute('data-no-blur','');
    }
  }
  requestAnimationFrame(sample);
}

export function createModal(name, dismiss, parent = document.body) {
  const dialog = document.createElement('dialog');
  dialog.className = 'slh-modal ' + name;
  if (reduceBlur || matchMedia('(prefers-reduced-transparency: reduce), (update: slow)').matches) {
    dialog.setAttribute('data-no-blur','');
  } else {
    dialog.addEventListener('scroll', () => checkScrollSpeed(dialog), {capture:true, once:true});
  }
  dialog.onclose = dismiss;
  dialog.oncancel = event => { event.preventDefault(); dismiss(); };
  dialog.onclick = event => { if (event.target === dialog) dismiss(); };
  const blockBackdrop = event => { if (event.target === dialog) event.preventDefault(); };
  dialog.addEventListener('wheel', blockBackdrop, {passive:false});
  dialog.addEventListener('touchmove', blockBackdrop, {passive:false});
  parent.appendChild(dialog);
  return dialog;
}

export function closeModal(dialog) {
  if (!dialog) return;
  dialog.onclose = null;
  dialog.close();
  dialog.remove();
  const index = stack.indexOf(dialog);
  if (index < 0) return;
  stack.splice(index, 1);
  if (stack.length) stack.at(-1).removeAttribute('data-covered');
  else globalStyle.remove();
}

function applyTheme(dialog, host) {
  const appearance = host.dataset.appearance;
  const dark = appearance === 'dark' || (appearance !== 'light' && host.hass?.themes?.darkMode);
  // Composite translucent HA/custom backgrounds on an opaque surface.
  dialog.style.setProperty('--slh-base', dark ? '#0f172a' : '#fff');
  const theme = getComputedStyle(host);
  const hub = host.closest('soccer-live-hub') || host.getRootNode().host?.closest('soccer-live-hub');
  for (const key of ['bg','text','text-2','divider','glass-border','accent','accent-2','accent-rgb','win','loss','live','card-2','surface']) {
    const name = '--cl-' + key;
    const value = host.style.getPropertyValue(name) || hub?.style.getPropertyValue(name) || theme.getPropertyValue(name);
    dialog.style.setProperty(name, value);
  }
}

export function renderModal(dialog, host, {title, subtitle, logo, lang, content, cssText, panel = ''}) {
  if (!dialog.open || dialog._theme !== host.hass?.themes) {
    applyTheme(dialog, host);
    dialog._theme = host.hass?.themes;
  }
  if (dialog.getAttribute('aria-label') !== title) dialog.setAttribute('aria-label', title);
  render(html`
    ${dialog.getRootNode() === document ? '' : html`<style>${styles.cssText}</style>`}
    ${cssText ? html`<style>${cssText}</style>` : ''}
    <header class="slh-heading">
      ${logo ? html`<img src=${logo} alt="">` : ''}
      <div><h3 class="popup-title">${title}</h3>${subtitle ? html`<small>${subtitle}</small>` : ''}</div>
      <button type="button" class="dismiss popup-dismiss" autofocus aria-label=${t('generic.close',lang)}
        @click=${dialog.onclose}>×</button>
    </header>
    <section class="slh-content ${panel}">${content}</section>
  `,dialog);
  if (dialog.open) return;
  if (!stack.length) {
    if (!globalStyle) {
      globalStyle = document.createElement('style');
      globalStyle.textContent = 'html,body{overflow:hidden!important}' + styles.cssText + liveStyles.cssText;
    }
    document.head.appendChild(globalStyle);
  }
  stack.at(-1)?.setAttribute('data-covered','');
  stack.push(dialog);
  dialog.showModal();
}
