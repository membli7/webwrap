import { buildRecaps, scanHistory } from "./data.mjs";
import { archiveSettings, clearArchive, keepVisits, savedVisits, saveSettings } from "./archive.mjs";

const alarmName = "web-wrap-archive";
const overlap = 6 * 60 * 60 * 1000;
let queue = Promise.resolve();

function schedule(task) {
  const job = queue.then(task);
  queue = job.catch(() => {});
  return job;
}

async function setAlarm(enabled) {
  if (!enabled) await chrome.alarms.clear(alarmName);
  else if (!await chrome.alarms.get(alarmName)) {
    await chrome.alarms.create(alarmName, { periodInMinutes: 60 });
  }
}

async function sync(settings, now) {
  await setAlarm(settings.enabled);
  if (!settings.enabled) return false;
  const start = Math.max(settings.since, (settings.lastSync ?? settings.since) - overlap);
  const records = [];
  const partial = await scanHistory(chrome.history, start, now, visits => {
    for (const visit of visits) records.push(visit);
  });
  await keepVisits(records);
  if (!partial) await saveSettings({ ...settings, lastSync: now });
  return partial;
}

async function report() {
  const now = new Date();
  const settings = await archiveSettings();
  let partial = false;
  try {
    partial = await sync(settings, now.getTime());
  } catch {
    partial = true;
  }
  const archived = await savedVisits();
  const records = new Map(archived.map(visit => [visit.id, visit]));
  const start = new Date(now.getFullYear() - 1, 0, 1).getTime();
  try {
    const livePartial = await scanHistory(chrome.history, start, now.getTime(), visits => {
      for (const visit of visits) records.set(visit.id, visit);
    });
    partial ||= livePartial;
  } catch (error) {
    if (!archived.length) throw error;
    partial = true;
  }
  return {
    recaps: buildRecaps(now.getFullYear(), records.values()),
    archive: { enabled: settings.enabled, saved: archived.length },
    partial
  };
}

async function handle(type) {
  if (type === "archive-clear") {
    await clearArchive();
    await setAlarm(false);
  } else if (type === "archive-start" || type === "archive-pause") {
    const settings = await archiveSettings();
    const enabled = type === "archive-start";
    if (settings.enabled !== enabled) {
      if (!enabled) {
        try {
          await sync(settings, Date.now());
        } catch (error) {
          console.warn("Web Wrap stopped archiving after a failed update:", error.message);
        }
      }
      await saveSettings({
        enabled,
        since: enabled ? (settings.since === null ? 0 : Date.now()) : settings.since,
        lastSync: null
      });
    }
  }
  return report();
}

function backgroundSync() {
  schedule(async () => sync(await archiveSettings(), Date.now())).catch(error => {
    console.warn("Web Wrap couldn't update its archive:", error.message);
  });
}

chrome.runtime.onStartup.addListener(backgroundSync);
chrome.runtime.onInstalled.addListener(backgroundSync);
chrome.alarms.onAlarm.addListener(alarm => { if (alarm.name === alarmName) backgroundSync(); });

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || sender.url?.split(/[?#]/)[0] !== chrome.runtime.getURL("index.html")) return;
  if (!["report", "archive-start", "archive-pause", "archive-clear"].includes(message?.type)) return;
  schedule(() => handle(message.type)).then(respond, () => respond({ error: true }));
  return true;
});

chrome.action.onClicked.addListener(tab => {
  chrome.tabs.create({ url: chrome.runtime.getURL("index.html"), windowId: tab.windowId });
});
