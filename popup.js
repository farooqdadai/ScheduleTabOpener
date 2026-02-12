import {
  ACTION_LABELS,
  DAY_LABELS,
  DAY_ORDER_MON_FIRST,
  MODES,
  STORAGE_KEY,
  compareSchedulesForDisplay,
  createScheduleFromDraft,
  formatNextRun,
  formatRecurrence,
  formatStartDateTime,
  getNextRunAt,
  isoToLocalDateTimeParts,
  nowTimeInputValue,
  sanitizeStoredSchedules,
  todayDateInputValue,
} from "./schedule-utils.js";

const form = document.getElementById("schedule-form");
const formTitle = document.getElementById("form-title");
const nameInput = document.getElementById("name");
const urlInput = document.getElementById("url");
const modeSelect = document.getElementById("mode");
const intervalFields = document.getElementById("interval-fields");
const intervalMinutesInput = document.getElementById("interval-minutes");
const intervalStartDateInput = document.getElementById("interval-start-date");
const intervalStartTimeInput = document.getElementById("interval-start-time");
const useWindowCheckbox = document.getElementById("use-window");
const windowFields = document.getElementById("window-fields");
const windowStartTimeInput = document.getElementById("window-start-time");
const windowEndTimeInput = document.getElementById("window-end-time");
const dailyFields = document.getElementById("daily-fields");
const dayPicker = document.getElementById("day-picker");
const dailyTimeInput = document.getElementById("daily-time");
const dailyStartDateInput = document.getElementById("daily-start-date");
const actionSelect = document.getElementById("action");
const enabledCheckbox = document.getElementById("enabled");
const cancelButton = document.getElementById("cancel-button");
const submitButton = document.getElementById("submit-button");
const formError = document.getElementById("form-error");
const scheduleList = document.getElementById("schedule-list");
const emptyState = document.getElementById("empty-state");
const countPill = document.getElementById("count-pill");
const scheduleTemplate = document.getElementById("schedule-template");

let schedules = [];
let editingScheduleId = null;

renderDayPicker();
bindEvents();
void loadSchedules({ migrate: true });

function bindEvents() {
  form.addEventListener("submit", onSubmitForm);
  cancelButton.addEventListener("click", resetForm);
  modeSelect.addEventListener("change", () => updateModeControls());
  useWindowCheckbox.addEventListener("change", () => updateWindowControls());

  scheduleList.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }

    const item = target.closest(".schedule-item");
    if (!item) {
      return;
    }

    const scheduleId = item.dataset.id;
    if (!scheduleId) {
      return;
    }

    if (target.classList.contains("item-edit")) {
      startEdit(scheduleId);
      return;
    }

    if (target.classList.contains("item-delete")) {
      void deleteSchedule(scheduleId);
    }
  });

  scheduleList.addEventListener("change", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement) || !target.classList.contains("item-enabled")) {
      return;
    }

    const item = target.closest(".schedule-item");
    if (!item || !item.dataset.id) {
      return;
    }

    void toggleSchedule(item.dataset.id, target.checked);
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local" || !Object.prototype.hasOwnProperty.call(changes, STORAGE_KEY)) {
      return;
    }

    schedules = sanitizeStoredSchedules(changes[STORAGE_KEY].newValue);
    renderSchedules();

    if (editingScheduleId && !schedules.some((schedule) => schedule.id === editingScheduleId)) {
      resetForm();
    }
  });
}

function renderDayPicker() {
  dayPicker.replaceChildren();
  for (const day of DAY_ORDER_MON_FIRST) {
    const label = document.createElement("label");
    label.className = "day-chip";

    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = String(day);
    input.checked = true;

    const text = document.createElement("span");
    text.textContent = DAY_LABELS[day];

    label.append(input, text);
    dayPicker.appendChild(label);
  }
}

function getSelectedDays() {
  return [...dayPicker.querySelectorAll("input:checked")]
    .map((input) => Number.parseInt(input.value, 10))
    .filter((day) => Number.isInteger(day) && day >= 0 && day <= 6)
    .sort((a, b) => a - b);
}

function setSelectedDays(days) {
  const selected = new Set(Array.isArray(days) ? days : []);
  dayPicker.querySelectorAll("input").forEach((input) => {
    input.checked = selected.has(Number.parseInt(input.value, 10));
  });
}

function clearFormError() {
  formError.hidden = true;
  formError.textContent = "";
}

function showFormError(message) {
  formError.hidden = false;
  formError.textContent = message;
}

function updateWindowControls() {
  const visible = useWindowCheckbox.checked && modeSelect.value === MODES.INTERVAL;
  windowFields.hidden = !visible;
  windowStartTimeInput.disabled = !visible;
  windowEndTimeInput.disabled = !visible;
}

function updateModeControls() {
  const isIntervalMode = modeSelect.value === MODES.INTERVAL;
  intervalFields.hidden = !isIntervalMode;
  dailyFields.hidden = isIntervalMode;
  intervalMinutesInput.disabled = !isIntervalMode;
  intervalStartDateInput.disabled = !isIntervalMode;
  intervalStartTimeInput.disabled = !isIntervalMode;
  useWindowCheckbox.disabled = !isIntervalMode;
  dailyTimeInput.disabled = isIntervalMode;
  dailyStartDateInput.disabled = isIntervalMode;
  dayPicker.querySelectorAll("input").forEach((input) => {
    input.disabled = isIntervalMode;
  });
  updateWindowControls();
}

function getScheduleById(scheduleId) {
  return schedules.find((schedule) => schedule.id === scheduleId) || null;
}

function buildDraftFromForm() {
  return {
    name: nameInput.value,
    url: urlInput.value,
    mode: modeSelect.value,
    intervalMinutes: intervalMinutesInput.value,
    intervalStartDate: intervalStartDateInput.value,
    intervalStartTime: intervalStartTimeInput.value,
    useTimeWindow: useWindowCheckbox.checked,
    windowStartTime: windowStartTimeInput.value,
    windowEndTime: windowEndTimeInput.value,
    daysOfWeek: getSelectedDays(),
    dailyTime: dailyTimeInput.value,
    dailyStartDate: dailyStartDateInput.value,
    action: actionSelect.value,
    enabled: enabledCheckbox.checked,
  };
}

function buildDraftFromSchedule(schedule, enabledOverride = schedule.enabled) {
  const startParts = isoToLocalDateTimeParts(schedule.intervalStartAt);
  return {
    name: schedule.name,
    url: schedule.url,
    mode: schedule.mode,
    intervalMinutes: schedule.intervalMinutes,
    intervalStartDate: startParts.date,
    intervalStartTime: startParts.time,
    useTimeWindow: schedule.useTimeWindow,
    windowStartTime: schedule.windowStartTime || "",
    windowEndTime: schedule.windowEndTime || "",
    daysOfWeek: schedule.daysOfWeek,
    dailyTime: schedule.dailyTime,
    dailyStartDate: schedule.dailyStartDate,
    action: schedule.action,
    enabled: enabledOverride,
  };
}

function renderSchedules() {
  const ordered = [...schedules].sort(compareSchedulesForDisplay);
  countPill.textContent = String(ordered.length);
  emptyState.hidden = ordered.length > 0;

  scheduleList.replaceChildren();
  for (const schedule of ordered) {
    const node = scheduleTemplate.content.firstElementChild.cloneNode(true);
    node.dataset.id = schedule.id;

    const itemName = node.querySelector(".item-name");
    const itemUrl = node.querySelector(".item-url");
    const itemRecurrence = node.querySelector(".item-recurrence");
    const itemStart = node.querySelector(".item-start");
    const itemNext = node.querySelector(".item-next");
    const itemEnabled = node.querySelector(".item-enabled");

    itemName.textContent = schedule.name;
    itemUrl.textContent = schedule.url;
    itemRecurrence.textContent = `${formatRecurrence(schedule)} | ${ACTION_LABELS[schedule.action]}`;
    itemStart.textContent = formatStartDateTime(schedule);
    itemNext.textContent = schedule.enabled
      ? `Next run: ${formatNextRun(getNextRunAt(schedule))}`
      : "Disabled";
    itemEnabled.checked = schedule.enabled;

    scheduleList.appendChild(node);
  }
}

function resetForm() {
  editingScheduleId = null;
  formTitle.textContent = "New Schedule";
  submitButton.textContent = "Add schedule";
  cancelButton.hidden = true;
  clearFormError();

  const now = new Date();
  nameInput.value = "";
  urlInput.value = "";
  modeSelect.value = MODES.INTERVAL;
  intervalMinutesInput.value = "10";
  intervalStartDateInput.value = todayDateInputValue(now);
  intervalStartTimeInput.value = nowTimeInputValue(now);
  useWindowCheckbox.checked = false;
  windowStartTimeInput.value = "09:00";
  windowEndTimeInput.value = "18:00";
  dailyTimeInput.value = "09:00";
  dailyStartDateInput.value = todayDateInputValue(now);
  actionSelect.value = "open_new";
  enabledCheckbox.checked = true;
  setSelectedDays([0, 1, 2, 3, 4, 5, 6]);
  updateModeControls();
}

function startEdit(scheduleId) {
  const schedule = getScheduleById(scheduleId);
  if (!schedule) {
    return;
  }

  editingScheduleId = scheduleId;
  formTitle.textContent = "Edit Schedule";
  submitButton.textContent = "Save changes";
  cancelButton.hidden = false;
  clearFormError();

  const startParts = isoToLocalDateTimeParts(schedule.intervalStartAt);
  nameInput.value = schedule.name;
  urlInput.value = schedule.url;
  modeSelect.value = schedule.mode;
  intervalMinutesInput.value = String(schedule.intervalMinutes);
  intervalStartDateInput.value = startParts.date;
  intervalStartTimeInput.value = startParts.time;
  useWindowCheckbox.checked = Boolean(schedule.useTimeWindow);
  windowStartTimeInput.value = schedule.windowStartTime || "09:00";
  windowEndTimeInput.value = schedule.windowEndTime || "18:00";
  dailyTimeInput.value = schedule.dailyTime || "09:00";
  dailyStartDateInput.value = schedule.dailyStartDate || todayDateInputValue();
  setSelectedDays(schedule.daysOfWeek);
  actionSelect.value = schedule.action;
  enabledCheckbox.checked = schedule.enabled;
  updateModeControls();
}

async function persistSchedules() {
  const normalizedSchedules = sanitizeStoredSchedules(schedules);
  schedules = normalizedSchedules;
  await chrome.storage.local.set({ [STORAGE_KEY]: normalizedSchedules });
  renderSchedules();
}

async function loadSchedules(options = {}) {
  const migrate = options.migrate !== false;
  const result = await chrome.storage.local.get(STORAGE_KEY);
  const rawSchedules = result[STORAGE_KEY];
  const normalizedSchedules = sanitizeStoredSchedules(rawSchedules);

  if (migrate) {
    const raw = Array.isArray(rawSchedules) ? rawSchedules : [];
    if (JSON.stringify(raw) !== JSON.stringify(normalizedSchedules)) {
      await chrome.storage.local.set({ [STORAGE_KEY]: normalizedSchedules });
    }
  }

  schedules = normalizedSchedules;
  renderSchedules();
  resetForm();
}

async function onSubmitForm(event) {
  event.preventDefault();
  clearFormError();

  const existingSchedule = editingScheduleId ? getScheduleById(editingScheduleId) : null;
  const draft = buildDraftFromForm();

  let normalizedSchedule;
  try {
    normalizedSchedule = createScheduleFromDraft(draft, existingSchedule);
  } catch (error) {
    showFormError(error instanceof Error ? error.message : "Unable to save schedule.");
    return;
  }

  if (existingSchedule) {
    schedules = schedules.map((schedule) => (schedule.id === existingSchedule.id ? normalizedSchedule : schedule));
  } else {
    schedules = [...schedules, normalizedSchedule];
  }

  try {
    await persistSchedules();
    resetForm();
  } catch (error) {
    showFormError(error instanceof Error ? error.message : "Unable to save schedule.");
  }
}

async function deleteSchedule(scheduleId) {
  const schedule = getScheduleById(scheduleId);
  if (!schedule) {
    return;
  }

  const shouldDelete = window.confirm(`Delete "${schedule.name}"?`);
  if (!shouldDelete) {
    return;
  }

  schedules = schedules.filter((entry) => entry.id !== scheduleId);
  if (editingScheduleId === scheduleId) {
    resetForm();
  }

  await persistSchedules();
}

async function toggleSchedule(scheduleId, enabled) {
  const schedule = getScheduleById(scheduleId);
  if (!schedule) {
    return;
  }

  const updatedSchedule = createScheduleFromDraft(
    buildDraftFromSchedule(schedule, enabled),
    schedule
  );

  schedules = schedules.map((entry) => (entry.id === scheduleId ? updatedSchedule : entry));
  await persistSchedules();
}
