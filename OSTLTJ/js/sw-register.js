/* v2.0.0 - Service Worker 更新偵測與生命週期管理（hadController 防首次安裝重整與手動更新提示條） */

export function initServiceWorkerUpdates({ bannerEl, reloadBtnEl, dismissBtnEl }) {
  if (!('serviceWorker' in navigator)) return;

  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloading = false;
  let waitingWorker = null;

  function showBanner(worker) {
    waitingWorker = worker;
    if (!bannerEl || !reloadBtnEl) {
      if (worker) worker.postMessage({ type: 'SKIP_WAITING' });
      return;
    }
    reloadBtnEl.disabled = false;
    bannerEl.classList.remove('hidden');
  }

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    reloading = true;
    window.location.reload();
  });

  reloadBtnEl?.addEventListener('click', () => {
    if (bannerEl) bannerEl.classList.add('hidden');
    if (waitingWorker) waitingWorker.postMessage({ type: 'SKIP_WAITING' });
  });

  dismissBtnEl?.addEventListener('click', () => {
    if (bannerEl) bannerEl.classList.add('hidden');
  });

  const regPromise = window.__ostltjSwRegPromise
    ? window.__ostltjSwRegPromise
    : navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => null);

  regPromise.then((reg) => {
    if (!reg) return;
    if (reg.waiting && navigator.serviceWorker.controller) {
      showBanner(reg.waiting);
    }
    reg.addEventListener('updatefound', () => {
      const installing = reg.installing;
      if (!installing) return;
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed' && navigator.serviceWorker.controller) {
          showBanner(installing);
        }
      });
    });
  }).catch(() => {});
}
