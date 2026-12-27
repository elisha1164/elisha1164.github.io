/* v2.0.0 - OSTLTJ 彈窗、放假日校準、雙層重置與設定精靈邏輯（自 app.js 拆分） */

import {
  STORAGE_KEYS,
  safeGetItem,
  safeSetItem,
  safeRemoveItem,
  safeSetJson,
  clearAppStorage
} from './storage.js';
import {
  formatLocalDate,
  parseLocalDate,
  getTodayLocalDateStr,
  formatChineseDate,
  calculateCurrentDay,
  reverseCalculateStartDate,
  getDateForReadingDay
} from './date-utils.js';
import { updateCheckboxUI } from './ui.js';

export function createModalController({
  dom,
  state,
  totalDays,
  changeDay,
  handleExport,
  getEarliestUnreadDay,
  launchTour
}) {
  function updateEstimatedCompletion() {
    const oldStart = dom.startDateInput.value || safeGetItem(STORAGE_KEYS.START_DATE, '');
    const tempRest = Array.from(dom.restDaysCheckboxes)
      .filter((cb) => cb.checked)
      .map((cb) => parseInt(cb.value, 10));
    if (!oldStart) {
      dom.estimatedCompletionText.textContent = '請先設定開始日期';
      dom.calibrationNotice.classList.add('hidden');
      return;
    }
    const targetDay = calculateCurrentDay(oldStart, state.restDays) || 1;
    const newStartDate = reverseCalculateStartDate(targetDay, tempRest);
    const newStartStr = newStartDate ? formatLocalDate(newStartDate) : oldStart;
    const endDate = getDateForReadingDay(newStartStr, totalDays, tempRest);
    dom.estimatedCompletionText.textContent = endDate
      ? `讀經計畫預計完成日期：${formatChineseDate(endDate)}`
      : '日期計算錯誤';

    const parsedNew = parseLocalDate(newStartStr);
    if (newStartStr !== oldStart && parsedNew) {
      dom.calibrationNotice.textContent = `為了不打亂已完成的讀經進度，系統將自動重新校準「開始日期」至 ${formatChineseDate(parsedNew)}。`;
      dom.calibrationNotice.classList.remove('hidden');
    } else {
      dom.calibrationNotice.classList.add('hidden');
    }
    state.pendingNewStartDateStr = newStartStr;
  }

  function updateWizardEstimate() {
    const startStr = dom.wizardStartDate.value;
    if (!startStr) {
      dom.wizardEstimatedCompletionText.textContent = '請先設定開始日期';
      return;
    }
    const tempRest = Array.from(dom.wizardRestCheckboxes)
      .filter((cb) => cb.checked)
      .map((cb) => parseInt(cb.value, 10));
    const endDate = getDateForReadingDay(startStr, totalDays, tempRest);
    dom.wizardEstimatedCompletionText.textContent = endDate
      ? `讀經計畫預計完成日期：${formatChineseDate(endDate)}`
      : '日期計算錯誤';
  }

  function openSetupWizard() {
    dom.wizardStartDate.value = getTodayLocalDateStr();
    dom.setupWizardModal.classList.remove('hidden');
    dom.wizardStepWelcome.classList.remove('hidden');
    dom.wizardStep1.classList.add('hidden');
    dom.wizardStep2.classList.add('hidden');
    dom.wizardStep3.classList.add('hidden');
  }

  function completeWizard(restDaysArr) {
    const startDate = dom.wizardStartDate.value;
    if (!startDate) {
      alert('請選擇開始日期！');
      return;
    }
    safeSetItem(STORAGE_KEYS.START_DATE, startDate);
    safeSetJson(STORAGE_KEYS.REST_DAYS, restDaysArr);
    state.restDays = restDaysArr;
    dom.startDateInput.value = startDate;
    dom.setupWizardModal.classList.add('hidden');
    changeDay(1);
    launchTour();
  }

  function bindFootnoteAndRestDays() {
    dom.footnoteCloseBtn.addEventListener('click', () => dom.footnoteModal.classList.add('hidden'));
    dom.footnoteModal.addEventListener('click', (e) => {
      if (e.target === dom.footnoteModal) dom.footnoteModal.classList.add('hidden');
    });
    dom.scriptureText.addEventListener('click', (e) => {
      const trigger = e.target.closest('.footnote-trigger');
      if (!trigger) return;
      dom.footnoteContent.textContent = trigger.dataset.footnote || '';
      dom.footnoteModal.classList.remove('hidden');
    });

    dom.restDaysBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      dom.settingsMenu.classList.add('hidden');
      dom.restDaysCheckboxes.forEach((cb) => {
        cb.checked = state.restDays.includes(parseInt(cb.value, 10));
      });
      updateCheckboxUI(dom.restDaysCheckboxes);
      updateEstimatedCompletion();
      dom.restDaysModal.classList.remove('hidden');
    });
    dom.restDaysCheckboxes.forEach((cb) => {
      cb.addEventListener('change', () => {
        updateCheckboxUI(dom.restDaysCheckboxes);
        updateEstimatedCompletion();
      });
    });
    dom.cancelRestDaysBtn.addEventListener('click', () => dom.restDaysModal.classList.add('hidden'));
    dom.applyRestDaysBtn.addEventListener('click', () => {
      state.restDays = Array.from(dom.restDaysCheckboxes)
        .filter((cb) => cb.checked)
        .map((cb) => parseInt(cb.value, 10));
      safeSetJson(STORAGE_KEYS.REST_DAYS, state.restDays);
      dom.restDaysModal.classList.add('hidden');
      if (state.pendingNewStartDateStr) {
        safeSetItem(STORAGE_KEYS.START_DATE, state.pendingNewStartDateStr);
        dom.startDateInput.value = state.pendingNewStartDateStr;
        state.pendingNewStartDateStr = null;
      }
      const startStr = safeGetItem(STORAGE_KEYS.START_DATE, '');
      const targetDay = startStr ? calculateCurrentDay(startStr, state.restDays) : state.currentDay;
      changeDay(targetDay || state.currentDay);
      alert('🏖️ 放假日設定已套用！系統計算進度時將自動跳過這些日子。');
    });
  }

  function bindResetCongratsAndBreath() {
    dom.resetMenuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      dom.settingsMenu.classList.add('hidden');
      dom.resetConfirmModal.classList.remove('hidden');
    });
    dom.cancelResetBtn.addEventListener('click', () => dom.resetConfirmModal.classList.add('hidden'));
    dom.confirmResetBtn.addEventListener('click', () => {
      dom.resetConfirmModal.classList.add('hidden');
      dom.notesKeepConfirmModal.classList.remove('hidden');
    });
    dom.exportAndResetBtn.addEventListener('click', () => {
      handleExport();
      setTimeout(() => {
        dom.resetConfirmModal.classList.add('hidden');
        dom.notesKeepConfirmModal.classList.remove('hidden');
      }, 400);
    });
    dom.cancelNotesKeepBtn.addEventListener('click', () => dom.notesKeepConfirmModal.classList.add('hidden'));
    dom.resetKeepNotesBtn.addEventListener('click', () => { clearAppStorage(true); window.location.reload(); });
    dom.resetClearAllBtn.addEventListener('click', () => { clearAppStorage(false); window.location.reload(); });

    dom.congratsCloseBtn.addEventListener('click', () => dom.congratsModal.classList.add('hidden'));
    dom.congratsResetBtn.addEventListener('click', () => {
      dom.congratsModal.classList.add('hidden');
      state.readProgress = {};
      safeSetJson(STORAGE_KEYS.READ_PROGRESS, state.readProgress);
      safeRemoveItem(STORAGE_KEYS.CONGRATS_SHOWN);
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      const tomorrowStr = formatLocalDate(tomorrow);
      dom.startDateInput.value = tomorrowStr;
      safeSetItem(STORAGE_KEYS.START_DATE, tomorrowStr);
      changeDay(1);
      alert('🔄 進度已成功重置！開始日期已為您自動設為「明天」，準備迎接新的一輪！');
    });

    dom.takeBreathBtn.addEventListener('click', () => dom.takeBreathModal.classList.remove('hidden'));
    dom.takeBreathCancelBtn.addEventListener('click', () => dom.takeBreathModal.classList.add('hidden'));
    dom.takeBreathConfirmBtn.addEventListener('click', () => {
      const { earliest } = getEarliestUnreadDay();
      const nextStart = reverseCalculateStartDate(earliest, state.restDays);
      if (nextStart) {
        safeSetItem(STORAGE_KEYS.START_DATE, formatLocalDate(nextStart));
        window.location.reload();
      }
    });
  }

  function bindWizardEvents() {
    dom.wizardStartDate.addEventListener('change', updateWizardEstimate);
    dom.wizardNewPlanBtn.addEventListener('click', () => {
      dom.wizardStepWelcome.classList.add('hidden');
      dom.wizardStep1.classList.remove('hidden');
    });
    dom.wizardImportBtn.addEventListener('click', () => dom.importFileInput.click());
    dom.wizardNextBtn.addEventListener('click', () => {
      if (!dom.wizardStartDate.value) { alert('請選擇開始日期！'); return; }
      dom.wizardStep1.classList.add('hidden');
      dom.wizardStep2.classList.remove('hidden');
    });
    dom.wizardPaceEverydayBtn.addEventListener('click', () => completeWizard([]));
    dom.wizardPaceRestBtn.addEventListener('click', () => {
      dom.wizardStep2.classList.add('hidden');
      dom.wizardStep3.classList.remove('hidden');
      updateCheckboxUI(dom.wizardRestCheckboxes);
      updateWizardEstimate();
    });
    dom.wizardBackBtn.addEventListener('click', () => {
      dom.wizardStep3.classList.add('hidden');
      dom.wizardStep2.classList.remove('hidden');
    });
    dom.wizardRestCheckboxes.forEach((cb) => {
      cb.addEventListener('change', () => {
        updateCheckboxUI(dom.wizardRestCheckboxes);
        updateWizardEstimate();
      });
    });
    dom.wizardFinishBtn.addEventListener('click', () => {
      const picked = Array.from(dom.wizardRestCheckboxes)
        .filter((cb) => cb.checked)
        .map((cb) => parseInt(cb.value, 10));
      completeWizard(picked);
    });
  }

  function bindAll() {
    bindFootnoteAndRestDays();
    bindResetCongratsAndBreath();
    bindWizardEvents();
  }

  return { openSetupWizard, bindAll };
}
