/* v2.0.0 - 零依賴原生新手導覽聚光燈（取代 driver.js CDN，支援手機版安全定位與鍵盤關閉） */

function createEl(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function positionPopover(popover, highlight, targetEl) {
  const margin = 16;
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  if (!targetEl) {
    highlight.classList.add('hidden');
    popover.style.left = `${Math.max(margin, (vw - popover.offsetWidth) / 2)}px`;
    popover.style.top = `${Math.max(margin, (vh - popover.offsetHeight) / 2)}px`;
    return;
  }

  const rect = targetEl.getBoundingClientRect();
  const pad = 6;
  highlight.classList.remove('hidden');
  highlight.style.left = `${Math.max(4, rect.left - pad)}px`;
  highlight.style.top = `${Math.max(4, rect.top - pad)}px`;
  highlight.style.width = `${Math.min(vw - 8, rect.width + pad * 2)}px`;
  highlight.style.height = `${Math.max(32, rect.height + pad * 2)}px`;

  const popW = popover.offsetWidth || 320;
  const popH = popover.offsetHeight || 180;
  const left = Math.max(margin, Math.min(vw - popW - margin, rect.left + rect.width / 2 - popW / 2));
  const spaceBelow = vh - rect.bottom - margin;
  const top = spaceBelow >= popH + 12
    ? rect.bottom + 12
    : Math.max(margin, Math.min(vh - popH - margin, rect.top - popH - 12));

  popover.style.left = `${left}px`;
  popover.style.top = `${top}px`;
}

function createTourElements() {
  const backdrop = createEl('div', 'tour-backdrop');
  const highlight = createEl('div', 'tour-highlight hidden');
  const popover = createEl('div', 'tour-popover');
  popover.setAttribute('role', 'dialog');
  popover.setAttribute('aria-modal', 'true');

  const header = createEl('div', 'tour-header');
  const titleEl = createEl('h4', 'tour-title');
  const closeBtn = createEl('button', 'tour-close', '✕');
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', '關閉導覽');
  header.append(titleEl, closeBtn);

  const bodyEl = createEl('p', 'tour-body');
  const footer = createEl('div', 'tour-footer');
  const progressEl = createEl('span', 'tour-progress');
  const nav = createEl('div', 'tour-nav');
  const prevBtn = createEl('button', 'tour-btn', '上一步');
  prevBtn.type = 'button';
  const nextBtn = createEl('button', 'tour-btn tour-btn-primary', '下一步');
  nextBtn.type = 'button';
  nav.append(prevBtn, nextBtn);
  footer.append(progressEl, nav);
  popover.append(header, bodyEl, footer);

  return { backdrop, highlight, popover, titleEl, closeBtn, bodyEl, progressEl, prevBtn, nextBtn };
}

export function startGuidedTour(steps, onFinish) {
  if (!Array.isArray(steps) || steps.length === 0) return;

  let index = 0;
  const ui = createTourElements();
  document.body.append(ui.backdrop, ui.highlight, ui.popover);

  function cleanup() {
    window.removeEventListener('resize', renderCurrent);
    document.removeEventListener('keydown', onKeyDown);
    ui.backdrop.remove();
    ui.highlight.remove();
    ui.popover.remove();
    if (onFinish) onFinish();
  }

  function renderCurrent() {
    const step = steps[index];
    const targetEl = step.selector ? document.querySelector(step.selector) : null;
    ui.titleEl.textContent = step.title;
    ui.bodyEl.textContent = step.description;
    ui.progressEl.textContent = `${index + 1} / ${steps.length}`;
    ui.prevBtn.disabled = index === 0;
    ui.nextBtn.textContent = index === steps.length - 1 ? '完成' : '下一步';

    if (targetEl) {
      ui.backdrop.classList.add('hidden');
      targetEl.scrollIntoView({ block: 'center', behavior: 'auto' });
    } else {
      ui.backdrop.classList.remove('hidden');
    }
    positionPopover(ui.popover, ui.highlight, targetEl);
  }

  function onKeyDown(e) {
    if (e.key === 'Escape') cleanup();
  }

  ui.closeBtn.addEventListener('click', cleanup);
  ui.prevBtn.addEventListener('click', () => {
    if (index > 0) {
      index--;
      renderCurrent();
    }
  });
  ui.nextBtn.addEventListener('click', () => {
    if (index < steps.length - 1) {
      index++;
      renderCurrent();
    } else {
      cleanup();
    }
  });
  window.addEventListener('resize', renderCurrent);
  document.addEventListener('keydown', onKeyDown);
  renderCurrent();
}
