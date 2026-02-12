export const STORAGE_KEY = "schedules";
export const ALARM_PREFIX = "scheduled-tab-opener:";

export const ACTIONS = Object.freeze({
  OPEN_NEW: "open_new",
  REUSE_RELOAD: "reuse_reload",
});

export const ACTION_LABELS = Object.freeze({
  [ACTIONS.OPEN_NEW]: "Open new tab",
  [ACTIONS.REUSE_RELOAD]: "Reuse/reload existing tab",
});

export const MODES = Object.freeze({
  INTERVAL: "interval",
  DAILY: "daily_days_time",
});

export const MODE_LABELS = Object.freeze({
  [MODES.INTERVAL]: "Every X minutes",
  [MODES.DAILY]: "Selected days at time",
});

export const DAY_LABELS = Object.freeze([
  "Sun",
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
]);

export const DAY_ORDER_MON_FIRST = Object.freeze([1, 2, 3, 4, 5, 6, 0]);
export const ALL_DAYS = Object.freeze([0, 1, 2, 3, 4, 5, 6]);

const TIME_PATTERN = /^([01]?\d|2[0-3]):([0-5]\d)$/;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const HTTP_PROTOCOLS = new Set(["http:", "https:"]);
const ONE_MINUTE_MS = 60_000;
const ONE_DAY_MS = 24 * 60 * 60 * 1_000;

function pad2(value) {
  return String(value).padStart(2, "0");
}

function parseIsoTimestamp(value) {
  if (typeof value !== "string") {
    return null;
  }
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
}

function parseDateInput(dateValue) {
  if (typeof dateValue !== "string") {
    return null;
  }

  const match = DATE_PATTERN.exec(dateValue.trim());
  if (!match) {
    return null;
  }

  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const parsed = new Date(year, month - 1, day, 0, 0, 0, 0);
  if (
    parsed.getFullYear() !== year
    || parsed.getMonth() !== month - 1
    || parsed.getDate() !== day
  ) {
    return null;
  }

  return parsed;
}

function formatDateInput(dateValue) {
  return `${dateValue.getFullYear()}-${pad2(dateValue.getMonth() + 1)}-${pad2(dateValue.getDate())}`;
}

function formatTimeInput(dateValue) {
  return `${pad2(dateValue.getHours())}:${pad2(dateValue.getMinutes())}`;
}

function parseTimeParts(timeValue) {
  const normalized = normalizeTime(timeValue);
  if (!normalized) {
    return null;
  }
  const [hourText, minuteText] = normalized.split(":");
  const hour = Number.parseInt(hourText, 10);
  const minute = Number.parseInt(minuteText, 10);
  return { hour, minute };
}

function timeToMinuteOfDay(timeValue) {
  const parts = parseTimeParts(timeValue);
  if (!parts) {
    return null;
  }
  return (parts.hour * 60) + parts.minute;
}

function localDateStartTimestamp(dateValue) {
  return new Date(
    dateValue.getFullYear(),
    dateValue.getMonth(),
    dateValue.getDate(),
    0,
    0,
    0,
    0
  ).getTime();
}

function combineDateAndTime(dateInputValue, timeInputValue) {
  const dateValue = parseDateInput(dateInputValue);
  const parts = parseTimeParts(timeInputValue);
  if (!dateValue || !parts) {
    return null;
  }

  return new Date(
    dateValue.getFullYear(),
    dateValue.getMonth(),
    dateValue.getDate(),
    parts.hour,
    parts.minute,
    0,
    0
  ).getTime();
}

function normalizeBoolean(value, defaultValue = false) {
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "string") {
    if (value.toLowerCase() === "true") {
      return true;
    }
    if (value.toLowerCase() === "false") {
      return false;
    }
  }
  return defaultValue;
}

function normalizeName(nameValue, fallbackUrl) {
  if (typeof nameValue === "string" && nameValue.trim()) {
    return nameValue.trim();
  }
  try {
    return new URL(fallbackUrl).hostname;
  } catch {
    return "Untitled schedule";
  }
}

function normalizeIsoTimestamp(value, fallback) {
  const parsed = parseIsoTimestamp(value);
  if (parsed === null) {
    return fallback;
  }
  return new Date(parsed).toISOString();
}

function localDateInputFromIso(isoValue, fallbackDate = new Date()) {
  const parsed = parseIsoTimestamp(isoValue);
  if (parsed === null) {
    return formatDateInput(fallbackDate);
  }
  return formatDateInput(new Date(parsed));
}

function localTimeInputFromIso(isoValue, fallbackDate = new Date()) {
  const parsed = parseIsoTimestamp(isoValue);
  if (parsed === null) {
    return formatTimeInput(fallbackDate);
  }
  return formatTimeInput(new Date(parsed));
}

function normalizeWindowTimes(useTimeWindow, startTime, endTime, options = {}) {
  const strict = Boolean(options.strict);
  if (!useTimeWindow) {
    return {
      useTimeWindow: false,
      windowStartTime: null,
      windowEndTime: null,
    };
  }

  const windowStartTime = normalizeTime(startTime, { strict });
  const windowEndTime = normalizeTime(endTime, { strict });
  if (!windowStartTime || !windowEndTime) {
    if (strict) {
      throw new Error("Both window start and window end are required.");
    }
    return {
      useTimeWindow: false,
      windowStartTime: null,
      windowEndTime: null,
    };
  }

  if (windowStartTime === windowEndTime) {
    if (strict) {
      throw new Error("Window start and end cannot be the same.");
    }
    return {
      useTimeWindow: false,
      windowStartTime: null,
      windowEndTime: null,
    };
  }

  return {
    useTimeWindow: true,
    windowStartTime,
    windowEndTime,
  };
}

function minuteToStartOfDayTimestamp(timestamp) {
  const dateValue = new Date(timestamp);
  return new Date(
    dateValue.getFullYear(),
    dateValue.getMonth(),
    dateValue.getDate(),
    0,
    0,
    0,
    0
  ).getTime();
}

function isTimestampInWindow(timestamp, startMinute, endMinute) {
  if (startMinute === endMinute) {
    return false;
  }

  const dateValue = new Date(timestamp);
  const minuteOfDay = (dateValue.getHours() * 60) + dateValue.getMinutes();
  if (startMinute < endMinute) {
    return minuteOfDay >= startMinute && minuteOfDay < endMinute;
  }

  return minuteOfDay >= startMinute || minuteOfDay < endMinute;
}

function nextWindowOpenAtOrAfter(timestamp, startMinute, endMinute) {
  if (startMinute === endMinute) {
    return null;
  }

  const dayStart = minuteToStartOfDayTimestamp(timestamp);
  const dateValue = new Date(timestamp);
  const minuteOfDay = (dateValue.getHours() * 60) + dateValue.getMinutes();

  if (startMinute < endMinute) {
    if (minuteOfDay < startMinute) {
      return dayStart + (startMinute * ONE_MINUTE_MS);
    }
    if (minuteOfDay >= endMinute) {
      return dayStart + ONE_DAY_MS + (startMinute * ONE_MINUTE_MS);
    }
    return timestamp;
  }

  if (minuteOfDay >= startMinute || minuteOfDay < endMinute) {
    return timestamp;
  }

  return dayStart + (startMinute * ONE_MINUTE_MS);
}

function normalizeLegacyDays(daysValue) {
  if (!Array.isArray(daysValue)) {
    return [];
  }
  return [...new Set(
    daysValue
      .map((day) => Number.parseInt(day, 10))
      .filter((day) => Number.isInteger(day) && day >= 0 && day <= 6)
  )].sort((a, b) => a - b);
}

function deriveLegacyIntervalMinutes(rawSchedule) {
  const rawAmount = Number.parseInt(rawSchedule?.amount, 10);
  const amount = Number.isInteger(rawAmount) && rawAmount > 0 ? rawAmount : 1;
  const unit = typeof rawSchedule?.unit === "string" ? rawSchedule.unit : "minutes";

  if (unit === "hours") {
    return amount * 60;
  }
  if (unit === "days") {
    return amount * 24 * 60;
  }
  return amount;
}

function migrateLegacySchedule(rawSchedule) {
  const url = normalizeUrl(rawSchedule?.url);
  if (!url) {
    return null;
  }

  const now = new Date();
  const todayInput = formatDateInput(now);
  const createdAtFallback = new Date().toISOString();
  const createdAt = normalizeIsoTimestamp(rawSchedule?.createdAt, createdAtFallback);
  const createdDateInput = formatDateInput(new Date(createdAt));
  const legacyFrequency = typeof rawSchedule?.frequency === "string" ? rawSchedule.frequency : "";
  const legacyStartDate = normalizeDateInput(rawSchedule?.startDate) || createdDateInput;
  const legacyStartTime = normalizeTime(rawSchedule?.startTime) || normalizeTime(rawSchedule?.time) || formatTimeInput(now);
  const id = typeof rawSchedule.id === "string" && rawSchedule.id.trim() ? rawSchedule.id.trim() : generateId();
  const action = normalizeAction(rawSchedule?.action);
  const enabled = normalizeBoolean(rawSchedule?.enabled, true);

  const daysFromLegacy = normalizeLegacyDays(rawSchedule?.daysOfWeek);
  if (legacyFrequency === "every") {
    const intervalStartAt = combineDateAndTime(legacyStartDate, legacyStartTime);
    if (!intervalStartAt) {
      return null;
    }

    return {
      id,
      name: normalizeName(rawSchedule?.name, url),
      url,
      mode: MODES.INTERVAL,
      intervalMinutes: deriveLegacyIntervalMinutes(rawSchedule),
      intervalStartAt: new Date(intervalStartAt).toISOString(),
      useTimeWindow: false,
      windowStartTime: null,
      windowEndTime: null,
      daysOfWeek: [...ALL_DAYS],
      dailyTime: "09:00",
      dailyStartDate: todayInput,
      action,
      enabled,
      createdAt,
      updatedAt: normalizeIsoTimestamp(rawSchedule?.updatedAt, createdAt),
    };
  }

  const dailyDays = daysFromLegacy.length > 0
    ? daysFromLegacy
    : (legacyFrequency === "weekday" ? [1, 2, 3, 4, 5] : [...ALL_DAYS]);

  return {
    id,
    name: normalizeName(rawSchedule?.name, url),
    url,
    mode: MODES.DAILY,
    intervalMinutes: 15,
    intervalStartAt: new Date().toISOString(),
    useTimeWindow: false,
    windowStartTime: null,
    windowEndTime: null,
    daysOfWeek: dailyDays,
    dailyTime: legacyStartTime,
    dailyStartDate: legacyStartDate,
    action,
    enabled,
    createdAt,
    updatedAt: normalizeIsoTimestamp(rawSchedule?.updatedAt, createdAt),
  };
}

export function alarmNameForSchedule(scheduleId) {
  return `${ALARM_PREFIX}${scheduleId}`;
}

export function scheduleIdFromAlarmName(alarmName) {
  if (typeof alarmName !== "string" || !alarmName.startsWith(ALARM_PREFIX)) {
    return null;
  }
  const scheduleId = alarmName.slice(ALARM_PREFIX.length).trim();
  return scheduleId || null;
}

export function generateId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `schedule-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function normalizeAction(action) {
  return action === ACTIONS.REUSE_RELOAD ? ACTIONS.REUSE_RELOAD : ACTIONS.OPEN_NEW;
}

export function normalizeMode(modeValue, options = {}) {
  const strict = Boolean(options.strict);
  const mode = typeof modeValue === "string" ? modeValue.trim() : "";
  if (mode === MODES.INTERVAL || mode === MODES.DAILY) {
    return mode;
  }

  if (strict) {
    throw new Error("Schedule mode is not valid.");
  }
  return MODES.INTERVAL;
}

export function normalizeIntervalMinutes(value, options = {}) {
  const strict = Boolean(options.strict);
  const fallback = Number.isInteger(options.defaultValue) && options.defaultValue > 0
    ? options.defaultValue
    : 5;

  const parsed = Number.parseInt(value, 10);
  if (Number.isInteger(parsed) && parsed > 0) {
    return parsed;
  }

  if (strict) {
    throw new Error("Interval minutes must be a positive integer.");
  }
  return fallback;
}

export function normalizeDaysOfWeek(daysValue, options = {}) {
  const strict = Boolean(options.strict);
  const fallback = Array.isArray(options.defaultValue) && options.defaultValue.length > 0
    ? options.defaultValue
    : [...ALL_DAYS];
  const rawDays = Array.isArray(daysValue) ? daysValue : [];

  const normalized = [...new Set(
    rawDays
      .map((day) => Number.parseInt(day, 10))
      .filter((day) => Number.isInteger(day) && day >= 0 && day <= 6)
  )].sort((a, b) => a - b);

  if (normalized.length > 0) {
    return normalized;
  }

  if (strict) {
    throw new Error("Select at least one day.");
  }

  return [...fallback];
}

export function normalizeTime(timeValue, options = {}) {
  const strict = Boolean(options.strict);
  if (typeof timeValue !== "string") {
    if (strict) {
      throw new Error("Time is required.");
    }
    return null;
  }

  const match = TIME_PATTERN.exec(timeValue.trim());
  if (!match) {
    if (strict) {
      throw new Error("Time must be in HH:MM format.");
    }
    return null;
  }

  const hour = Number.parseInt(match[1], 10);
  const minute = Number.parseInt(match[2], 10);
  return `${pad2(hour)}:${pad2(minute)}`;
}

export function normalizeDateInput(dateValue, options = {}) {
  const strict = Boolean(options.strict);
  const parsed = parseDateInput(dateValue);
  if (parsed) {
    return formatDateInput(parsed);
  }

  if (strict) {
    throw new Error("Date is not valid.");
  }
  return null;
}

export function normalizeUrl(urlValue, options = {}) {
  const strict = Boolean(options.strict);
  if (typeof urlValue !== "string") {
    if (strict) {
      throw new Error("URL is required.");
    }
    return null;
  }

  const trimmed = urlValue.trim();
  if (!trimmed) {
    if (strict) {
      throw new Error("URL is required.");
    }
    return null;
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    if (strict) {
      throw new Error("URL is not valid.");
    }
    return null;
  }

  if (!HTTP_PROTOCOLS.has(parsed.protocol)) {
    if (strict) {
      throw new Error("Only http:// and https:// URLs are supported.");
    }
    return null;
  }

  return parsed.toString();
}

export function canonicalizeUrlForMatch(urlValue) {
  const normalized = normalizeUrl(urlValue);
  if (!normalized) {
    return null;
  }

  const parsed = new URL(normalized);
  parsed.hash = "";
  return parsed.toString();
}

export function todayDateInputValue(referenceDate = new Date()) {
  return formatDateInput(referenceDate);
}

export function nowTimeInputValue(referenceDate = new Date()) {
  return formatTimeInput(referenceDate);
}

export function isoToLocalDateTimeParts(isoValue, fallbackDate = new Date()) {
  return {
    date: localDateInputFromIso(isoValue, fallbackDate),
    time: localTimeInputFromIso(isoValue, fallbackDate),
  };
}

export function createScheduleFromDraft(draft, existingSchedule = null) {
  const now = new Date();
  const nowDateInput = formatDateInput(now);
  const nowTimeInput = formatTimeInput(now);
  const nowIso = now.toISOString();

  const mode = normalizeMode(draft?.mode, { strict: true });
  const url = normalizeUrl(draft?.url, { strict: true });
  const action = normalizeAction(draft?.action);
  const enabled = normalizeBoolean(draft?.enabled, true);

  let intervalMinutes = 15;
  let intervalStartAt = nowIso;
  let useTimeWindow = false;
  let windowStartTime = null;
  let windowEndTime = null;
  let daysOfWeek = [...ALL_DAYS];
  let dailyTime = "09:00";
  let dailyStartDate = nowDateInput;

  if (mode === MODES.INTERVAL) {
    intervalMinutes = normalizeIntervalMinutes(draft?.intervalMinutes, { strict: true });

    const resolvedStartDate = normalizeDateInput(draft?.intervalStartDate) || nowDateInput;
    const resolvedStartTime = normalizeTime(draft?.intervalStartTime) || nowTimeInput;
    const startAtTimestamp = combineDateAndTime(resolvedStartDate, resolvedStartTime);
    if (!startAtTimestamp) {
      throw new Error("Interval start date/time is not valid.");
    }

    intervalStartAt = new Date(startAtTimestamp).toISOString();
    const normalizedWindow = normalizeWindowTimes(
      normalizeBoolean(draft?.useTimeWindow, false),
      draft?.windowStartTime,
      draft?.windowEndTime,
      { strict: true }
    );
    useTimeWindow = normalizedWindow.useTimeWindow;
    windowStartTime = normalizedWindow.windowStartTime;
    windowEndTime = normalizedWindow.windowEndTime;
  } else {
    daysOfWeek = normalizeDaysOfWeek(draft?.daysOfWeek, { strict: true });
    dailyTime = normalizeTime(draft?.dailyTime, { strict: true });
    dailyStartDate = normalizeDateInput(draft?.dailyStartDate) || nowDateInput;
  }

  return {
    id: existingSchedule?.id || generateId(),
    name: normalizeName(draft?.name, url),
    url,
    mode,
    intervalMinutes,
    intervalStartAt,
    useTimeWindow,
    windowStartTime,
    windowEndTime,
    daysOfWeek,
    dailyTime,
    dailyStartDate,
    action,
    enabled,
    createdAt: existingSchedule?.createdAt || nowIso,
    updatedAt: nowIso,
  };
}

function sanitizeStoredSchedule(rawSchedule) {
  if (!rawSchedule || typeof rawSchedule !== "object") {
    return null;
  }

  const createdAtFallback = new Date().toISOString();
  const createdAt = normalizeIsoTimestamp(rawSchedule.createdAt, createdAtFallback);
  const url = normalizeUrl(rawSchedule.url);
  if (!url) {
    return null;
  }

  const id = typeof rawSchedule.id === "string" && rawSchedule.id.trim() ? rawSchedule.id.trim() : generateId();
  const mode = normalizeMode(rawSchedule.mode);

  if (!Object.prototype.hasOwnProperty.call(rawSchedule, "mode")) {
    return migrateLegacySchedule(rawSchedule);
  }

  const action = normalizeAction(rawSchedule.action);
  const enabled = normalizeBoolean(rawSchedule.enabled, true);
  const name = normalizeName(rawSchedule.name, url);
  const updatedAt = normalizeIsoTimestamp(rawSchedule.updatedAt, createdAt);

  if (mode === MODES.INTERVAL) {
    const intervalMinutes = normalizeIntervalMinutes(rawSchedule.intervalMinutes, { defaultValue: 15 });
    const intervalStartTimestamp = parseIsoTimestamp(rawSchedule.intervalStartAt);
    const intervalStartAt = intervalStartTimestamp !== null
      ? new Date(intervalStartTimestamp).toISOString()
      : new Date().toISOString();

    const normalizedWindow = normalizeWindowTimes(
      normalizeBoolean(rawSchedule.useTimeWindow, false),
      rawSchedule.windowStartTime,
      rawSchedule.windowEndTime,
      { strict: false }
    );

    return {
      id,
      name,
      url,
      mode: MODES.INTERVAL,
      intervalMinutes,
      intervalStartAt,
      useTimeWindow: normalizedWindow.useTimeWindow,
      windowStartTime: normalizedWindow.windowStartTime,
      windowEndTime: normalizedWindow.windowEndTime,
      daysOfWeek: [...ALL_DAYS],
      dailyTime: "09:00",
      dailyStartDate: todayDateInputValue(),
      action,
      enabled,
      createdAt,
      updatedAt,
    };
  }

  const dailyTime = normalizeTime(rawSchedule.dailyTime);
  if (!dailyTime) {
    return null;
  }

  const dailyStartDate = normalizeDateInput(rawSchedule.dailyStartDate) || todayDateInputValue();
  const daysOfWeek = normalizeDaysOfWeek(rawSchedule.daysOfWeek, { defaultValue: [...ALL_DAYS] });

  return {
    id,
    name,
    url,
    mode: MODES.DAILY,
    intervalMinutes: 15,
    intervalStartAt: new Date().toISOString(),
    useTimeWindow: false,
    windowStartTime: null,
    windowEndTime: null,
    daysOfWeek,
    dailyTime,
    dailyStartDate,
    action,
    enabled,
    createdAt,
    updatedAt,
  };
}

export function sanitizeStoredSchedules(rawSchedules) {
  if (!Array.isArray(rawSchedules)) {
    return [];
  }

  const seenIds = new Set();
  const sanitized = [];
  for (const rawSchedule of rawSchedules) {
    const schedule = sanitizeStoredSchedule(rawSchedule);
    if (!schedule) {
      continue;
    }

    if (seenIds.has(schedule.id)) {
      schedule.id = generateId();
    }
    seenIds.add(schedule.id);
    sanitized.push(schedule);
  }

  return sanitized;
}

function getNextRunForInterval(schedule, fromTimestamp) {
  const intervalMinutes = normalizeIntervalMinutes(schedule?.intervalMinutes, { defaultValue: 15 });
  const intervalMs = intervalMinutes * ONE_MINUTE_MS;
  const startAt = parseIsoTimestamp(schedule?.intervalStartAt);
  if (startAt === null || intervalMs < ONE_MINUTE_MS) {
    return null;
  }

  const threshold = fromTimestamp + 500;
  let candidate = startAt > threshold
    ? startAt
    : startAt + ((Math.floor((threshold - startAt) / intervalMs) + 1) * intervalMs);

  if (!normalizeBoolean(schedule?.useTimeWindow, false)) {
    return candidate;
  }

  const windowStartMinute = timeToMinuteOfDay(schedule?.windowStartTime);
  const windowEndMinute = timeToMinuteOfDay(schedule?.windowEndTime);
  if (windowStartMinute === null || windowEndMinute === null || windowStartMinute === windowEndMinute) {
    return candidate;
  }

  for (let attempt = 0; attempt < 2000; attempt += 1) {
    if (isTimestampInWindow(candidate, windowStartMinute, windowEndMinute)) {
      return candidate;
    }

    const nextWindowOpen = nextWindowOpenAtOrAfter(candidate, windowStartMinute, windowEndMinute);
    if (nextWindowOpen === null) {
      return null;
    }

    let nextCandidate = candidate + intervalMs;
    if (nextWindowOpen > nextCandidate) {
      const stepsFromStart = Math.max(0, Math.ceil((nextWindowOpen - startAt) / intervalMs));
      nextCandidate = startAt + (stepsFromStart * intervalMs);
      if (nextCandidate < nextWindowOpen) {
        nextCandidate += intervalMs;
      }
    }

    candidate = nextCandidate;
  }

  return null;
}

function getNextRunForDaily(schedule, fromTimestamp) {
  const dailyTime = normalizeTime(schedule?.dailyTime);
  if (!dailyTime) {
    return null;
  }

  const daysOfWeek = normalizeDaysOfWeek(schedule?.daysOfWeek, { defaultValue: [...ALL_DAYS] });
  if (daysOfWeek.length === 0) {
    return null;
  }

  const startDateInput = normalizeDateInput(schedule?.dailyStartDate) || todayDateInputValue();
  const startDate = parseDateInput(startDateInput);
  const timeParts = parseTimeParts(dailyTime);
  if (!startDate || !timeParts) {
    return null;
  }

  const threshold = fromTimestamp + 500;
  const minDateTimestamp = localDateStartTimestamp(startDate);
  const searchBase = new Date(Math.max(threshold, minDateTimestamp));

  for (let dayOffset = 0; dayOffset < 400; dayOffset += 1) {
    const candidate = new Date(searchBase);
    candidate.setDate(searchBase.getDate() + dayOffset);
    candidate.setHours(timeParts.hour, timeParts.minute, 0, 0);

    if (candidate.getTime() < minDateTimestamp) {
      continue;
    }
    if (!daysOfWeek.includes(candidate.getDay())) {
      continue;
    }
    if (candidate.getTime() <= threshold) {
      continue;
    }
    return candidate.getTime();
  }

  return null;
}

export function getNextRunAt(schedule, fromTimestamp = Date.now()) {
  const mode = normalizeMode(schedule?.mode);
  if (mode === MODES.DAILY) {
    return getNextRunForDaily(schedule, fromTimestamp);
  }
  return getNextRunForInterval(schedule, fromTimestamp);
}

function formatTimeForDisplay(timeValue) {
  const parts = parseTimeParts(timeValue);
  if (!parts) {
    return "Invalid time";
  }
  const dateValue = new Date();
  dateValue.setHours(parts.hour, parts.minute, 0, 0);
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).format(dateValue);
}

function formatDaysForDisplay(daysValue) {
  const normalized = normalizeDaysOfWeek(daysValue, { defaultValue: [...ALL_DAYS] });
  if (normalized.length === 7) {
    return "Mon-Sun";
  }

  const ordered = DAY_ORDER_MON_FIRST.filter((day) => normalized.includes(day));
  return ordered.map((day) => DAY_LABELS[day]).join(" ");
}

export function formatRecurrence(schedule) {
  const mode = normalizeMode(schedule?.mode);
  if (mode === MODES.DAILY) {
    return `${formatDaysForDisplay(schedule.daysOfWeek)} at ${formatTimeForDisplay(schedule.dailyTime)}`;
  }

  const intervalMinutes = normalizeIntervalMinutes(schedule?.intervalMinutes, { defaultValue: 15 });
  let text = `Every ${intervalMinutes} minute${intervalMinutes === 1 ? "" : "s"}`;
  if (normalizeBoolean(schedule?.useTimeWindow, false) && schedule?.windowStartTime && schedule?.windowEndTime) {
    text += ` | Window ${schedule.windowStartTime}-${schedule.windowEndTime}`;
  }
  return text;
}

export function formatStartDateTime(schedule) {
  const mode = normalizeMode(schedule?.mode);
  if (mode === MODES.DAILY) {
    const parsedDate = parseDateInput(schedule?.dailyStartDate);
    if (!parsedDate) {
      return "From: Today";
    }
    return `From: ${new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(parsedDate)}`;
  }

  const startAt = parseIsoTimestamp(schedule?.intervalStartAt);
  if (startAt === null) {
    return "Starts: Now";
  }

  return `Starts: ${new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(startAt))}`;
}

export function formatNextRun(nextRunAt) {
  if (!nextRunAt) {
    return "Not scheduled";
  }

  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(nextRunAt));
}

export function compareSchedulesForDisplay(scheduleA, scheduleB) {
  if (scheduleA.enabled !== scheduleB.enabled) {
    return scheduleA.enabled ? -1 : 1;
  }

  const nextA = getNextRunAt(scheduleA) ?? Number.MAX_SAFE_INTEGER;
  const nextB = getNextRunAt(scheduleB) ?? Number.MAX_SAFE_INTEGER;
  if (nextA !== nextB) {
    return nextA - nextB;
  }

  return scheduleA.name.localeCompare(scheduleB.name);
}
