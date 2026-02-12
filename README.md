# Scheduled Tab Opener (Chrome Extension, MV3)

Scheduled Tab Opener is a Manifest V3 extension that opens a URL automatically on schedule..

It supports:

- Opening a new tab, or reusing/reloading an existing tab
- Bringing triggered tabs to the front
- Full schedule CRUD from the popup
- A modern black-and-white popup UI

## Scheduling Modes

### 1) Every X minutes

Inputs:

- Interval minutes (for example: `5`, `10`, `30`, `60`)
- Optional start date/time (default: current local date/time)
- Optional `Only within time window` with start/end times

Behavior:

- Runs repeatedly every X minutes
- If a time window is enabled, runs only when the trigger time is inside the window

### 2) On selected days at a specific time

Inputs:

- Day-of-week selector (`Mon` to `Sun`)
- Time (for example: `4:35 PM`)
- Optional start date (default: today)

Behavior:

- Runs once per selected day at the selected time
- If today is selected and that time already passed, it schedules the next valid selected day

## Load in Chrome

1. Open `chrome://extensions`.
2. Enable **Developer mode**.
3. Click **Load unpacked**.
4. Select this project folder.

## Project Structure

- `manifest.json`: MV3 manifest and extension permissions
- `background.js`: alarm reconciliation and tab execution engine
- `schedule-utils.js`: validation, migration, schedule normalization, and next-run calculations
- `popup.html`, `popup.css`, `popup.js`: popup UI and CRUD logic

## Notes

- Data is stored in `chrome.storage.local`
- Alarms are rebuilt on install/startup and when schedules change
- URLs are restricted to `http://` and `https://`
