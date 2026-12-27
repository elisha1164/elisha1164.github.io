/* v2.0.0 - OSTLTJ 環境偵測、剪貼簿／外部開窗安全輔助、錯誤畫面與全域錯誤防線 */

import { calculateCurrentDay } from './date-utils.js';

export function getSystemInfo() {
  const ua = navigator.userAgent || '';
  let os = 'Unknown OS';
  if (/windows phone/i.test(ua)) os = 'Windows Phone';
  else if (/win/i.test(ua)) os = 'Windows';
  else if (/android/i.test(ua)) os = 'Android';
  else if (/iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) os = 'iOS';
  else if (/mac/i.test(ua)) os = 'Mac';

  let browser = 'Unknown Browser';
  if (/\bLine\//i.test(ua)) browser = 'LINE In-App';
  else if (/\b(FBAN|FBAV|FB_IAB)\b/i.test(ua)) browser = 'Facebook In-App';
  else if (/Instagram/i.test(ua)) browser = 'Instagram In-App';
  else if (/\b(Barcelona|Threads)\b/i.test(ua)) browser = 'Threads In-App';
  else if (/Edg/i.test(ua)) browser = 'Edge';
  else if (/Chrome/i.test(ua)) browser = 'Chrome';
  else if (/Safari/i.test(ua)) browser = 'Safari';
  else if (/Firefox/i.test(ua)) browser = 'Firefox';

  return { os, browser };
}

export function isStandaloneMode() {
  const mediaMatch = window.matchMedia && window.matchMedia('(display-mode: standalone)').matches;
  return Boolean(mediaMatch || window.navigator.standalone === true);
}

export function isSocialInAppBrowser() {
  const ua = navigator.userAgent || '';
  return /\b(FBAN|FBAV|FB_IAB|Instagram|Barcelona|Threads)\b/i.test(ua);
}

export async function copyAppUrl() {
  const url = window.location.href;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(url);
      alert('✅ 網址已成功複製！\n\n請切換到 Safari 或 Chrome 瀏覽器，貼上網址即可正常使用。');
      return true;
    }
  } catch {
    // 內建瀏覽器拒絕 Clipboard API 時降級使用舊法
  }

  const area = document.createElement('textarea');
  area.value = url;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  try {
    const ok = document.execCommand('copy');
    if (ok) {
      alert('✅ 網址已成功複製！\n\n請切換到 Safari 或 Chrome 瀏覽器，貼上網址即可正常使用。');
      return true;
    }
  } catch {
    // 忽略例外並提示手動複製
  } finally {
    area.remove();
  }
  alert('❌ 複製失敗，請手動點擊上方網址列進行複製。');
  return false;
}

export function openSafeExternal(url) {
  window.open(url, '_blank', 'noopener,noreferrer');
}

export function renderInlineError(statusEl, message) {
  statusEl.textContent = '';
  const span = document.createElement('span');
  span.className = 'status-error-inline';
  span.textContent = `⚠️ ${message}`;
  statusEl.appendChild(span);
  statusEl.classList.remove('hidden');
}

export function renderLoadError(statusEl, message, onRetry) {
  statusEl.textContent = '';
  const box = document.createElement('div');
  box.className = 'status-error-box';

  const msgEl = document.createElement('div');
  const inApp = isSocialInAppBrowser() || /\bLine\//i.test(navigator.userAgent || '');
  msgEl.textContent = inApp
    ? '⚠️ 偵測到您正使用社群 App 內建瀏覽器，可能阻擋資料載入。請點擊選單「使用預設瀏覽器開啟」，或複製網址貼至 Safari / Chrome。'
    : `❌ ${message}`;
  box.appendChild(msgEl);

  if (inApp) {
    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'status-retry-btn status-copy-btn';
    copyBtn.textContent = '一鍵複製網址';
    copyBtn.addEventListener('click', copyAppUrl);
    box.appendChild(copyBtn);
  }

  const retryBtn = document.createElement('button');
  retryBtn.type = 'button';
  retryBtn.className = 'status-retry-btn';
  retryBtn.textContent = '重新載入';
  retryBtn.addEventListener('click', () => {
    if (onRetry) onRetry();
    else window.location.reload();
  });
  box.appendChild(retryBtn);

  statusEl.appendChild(box);
  statusEl.classList.remove('hidden');
}

export function registerGlobalErrorHandlers(statusEl) {
  window.addEventListener('error', (event) => {
    if (event.target && event.target !== window) return;
    renderInlineError(statusEl, '畫面發生非預期狀況，請重新整理頁面再試。');
  });
  window.addEventListener('unhandledrejection', () => {
    renderInlineError(statusEl, '資料處理暫時中斷，請確認網路連線或重新整理頁面。');
  });
}

export function updateHeaderVisuals(dom, day, isRead, startDateStr, restDays) {
  const actualDay = calculateCurrentDay(startDateStr, restDays) || 358;
  const isFuture = day > actualDay;
  const stateCls = isRead ? 'status-read' : isFuture ? 'status-future' : 'status-unread';
  dom.titleHeaderBox.className = `title-header-box ${stateCls}`;
  dom.readProgressText.textContent = isRead ? '✅ 已完成閱讀' : isFuture ? '標記為已讀' : '⭕ 待閱讀...';
}

export function updateCheckboxUI(checkboxes) {
  const isMaxReached = Array.from(checkboxes).filter((c) => c.checked).length >= 2;
  checkboxes.forEach((cb) => {
    const label = cb.parentElement;
    if (!cb.checked && isMaxReached) {
      cb.disabled = true;
      label?.classList.add('rest-option-disabled');
    } else {
      cb.disabled = false;
      label?.classList.remove('rest-option-disabled');
    }
  });
}
