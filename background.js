import {
  ALARM_PREFIX,
  ACTIONS,
  STORAGE_KEY,
  alarmNameForSchedule,
  canonicalizeUrlForMatch,
  getNextRunAt,
  sanitizeStoredSchedules,
  scheduleIdFromAlarmName,
} from "./schedule-utils.js";

const RUN_DEDUPE_WINDOW_MS = 30_000;

let isReconciling = false;
let reconcileQueued = false;
const recentRuns = new Map();

function areScheduleArraysEqual(rawSchedules, normalizedSchedules) {
  const raw = Array.isArray(rawSchedules) ? rawSchedules : [];
  return JSON.stringify(raw) === JSON.stringify(normalizedSchedules);
}

async function readSchedules(options = {}) {
  const shouldMigrate = options.migrate !== false;
  const storageResult = await chrome.storage.local.get(STORAGE_KEY);
  const rawSchedules = storageResult[STORAGE_KEY];
  const schedules = sanitizeStoredSchedules(rawSchedules);

  if (shouldMigrate && !areScheduleArraysEqual(rawSchedules, schedules)) {
    await chrome.storage.local.set({ [STORAGE_KEY]: schedules });
  }

  return schedules;
}

async function scheduleNextAlarm(schedule, fromTimestamp = Date.now()) {
  const alarmName = alarmNameForSchedule(schedule.id);

  if (!schedule.enabled) {
    await chrome.alarms.clear(alarmName);
    return;
  }

  const nextRunAt = getNextRunAt(schedule, fromTimestamp);
  if (!nextRunAt) {
    await chrome.alarms.clear(alarmName);
    return;
  }

  chrome.alarms.create(alarmName, { when: nextRunAt });
}

async function reconcileAlarms() {
  const schedules = await readSchedules({ migrate: true });
  const expectedAlarmNames = new Set();

  for (const schedule of schedules) {
    const alarmName = alarmNameForSchedule(schedule.id);
    if (!schedule.enabled) {
      await chrome.alarms.clear(alarmName);
      continue;
    }

    expectedAlarmNames.add(alarmName);
    await scheduleNextAlarm(schedule);
  }

  const allAlarms = await chrome.alarms.getAll();
  for (const alarm of allAlarms) {
    if (!alarm.name.startsWith(ALARM_PREFIX)) {
      continue;
    }
    if (expectedAlarmNames.has(alarm.name)) {
      continue;
    }
    await chrome.alarms.clear(alarm.name);
  }
}

async function requestReconcile() {
  reconcileQueued = true;
  if (isReconciling) {
    return;
  }

  isReconciling = true;
  while (reconcileQueued) {
    reconcileQueued = false;
    try {
      await reconcileAlarms();
    } catch (error) {
      console.error("Failed to reconcile alarms", error);
    }
  }
  isReconciling = false;
}

async function findReusableTab(targetUrl) {
  const targetCanonicalUrl = canonicalizeUrlForMatch(targetUrl);
  if (!targetCanonicalUrl) {
    return null;
  }

  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (!tab || typeof tab.id !== "number" || typeof tab.url !== "string") {
      continue;
    }
    if (canonicalizeUrlForMatch(tab.url) === targetCanonicalUrl) {
      return tab;
    }
  }

  return null;
}

async function runSchedule(schedule) {
  if (schedule.action === ACTIONS.REUSE_RELOAD) {
    const reusableTab = await findReusableTab(schedule.url);
    if (reusableTab && typeof reusableTab.id === "number") {
      if (reusableTab.url !== schedule.url) {
        await chrome.tabs.update(reusableTab.id, {
          url: schedule.url,
          active: true,
        });
        return;
      }

      await chrome.tabs.update(reusableTab.id, { active: true });

      try {
        await chrome.tabs.reload(reusableTab.id);
      } catch {
        await chrome.tabs.update(reusableTab.id, { url: schedule.url });
      }
      return;
    }
  }

  await chrome.tabs.create({
    url: schedule.url,
    active: true,
  });
}

function isDuplicateRun(scheduleId) {
  const lastRunAt = recentRuns.get(scheduleId);
  const now = Date.now();
  recentRuns.set(scheduleId, now);

  if (typeof lastRunAt !== "number") {
    return false;
  }
  return now - lastRunAt < RUN_DEDUPE_WINDOW_MS;
}

function pruneRecentRuns() {
  const cutoff = Date.now() - RUN_DEDUPE_WINDOW_MS;
  for (const [scheduleId, timestamp] of recentRuns.entries()) {
    if (timestamp < cutoff) {
      recentRuns.delete(scheduleId);
    }
  }
}

async function handleScheduleAlarm(scheduleId) {
  const schedules = await readSchedules({ migrate: false });
  const schedule = schedules.find((entry) => entry.id === scheduleId);

  if (!schedule || !schedule.enabled) {
    await chrome.alarms.clear(alarmNameForSchedule(scheduleId));
    return;
  }

  if (!isDuplicateRun(scheduleId)) {
    try {
      await runSchedule(schedule);
    } catch (error) {
      console.error("Failed to execute schedule", scheduleId, error);
    }
  }

  await scheduleNextAlarm(schedule, Date.now() + 1_000);
  pruneRecentRuns();
}

chrome.runtime.onInstalled.addListener(() => {
  void requestReconcile();
});

chrome.runtime.onStartup.addListener(() => {
  void requestReconcile();
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local" || !Object.prototype.hasOwnProperty.call(changes, STORAGE_KEY)) {
    return;
  }
  void requestReconcile();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  const scheduleId = scheduleIdFromAlarmName(alarm?.name);
  if (!scheduleId) {
    return;
  }
  void handleScheduleAlarm(scheduleId);
});

void requestReconcile();
