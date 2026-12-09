import { emptyRecap, sampleRecap } from "./data.mjs";
import { renderIcons } from "./icons.mjs";
import { exportCard } from "./card.mjs";

const byId = id => document.getElementById(id);
const extension = Boolean(globalThis.chrome?.runtime?.id);
const today = new Date();
const currentYear = today.getFullYear();
const years = [currentYear, currentYear - 1];
const picker = byId("year");
const dialog = byId("story");
const formatNumber = new Intl.NumberFormat();
const formatDate = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });
const formatHour = new Intl.DateTimeFormat(undefined, { hour: "numeric" });
const formatMonth = new Intl.DateTimeFormat(undefined, { month: "long" });
const formatShortMonth = new Intl.DateTimeFormat(undefined, { month: "narrow" });
const calendarDate = month => new Date(Number(picker.value), month, 1);
const number = value => formatNumber.format(value);
const hourLabel = hour => formatHour.format(new Date(2024, 0, 1, hour));
const visitLabel = count => number(count) + (count === 1 ? " visit" : " visits");

let demo = !extension || new URLSearchParams(location.search).has("demo");
let recaps = new Map();
let archive = { enabled: false, saved: 0 };
let partial = false;
let loading = false;
let loadFailed = false;
let loadRequest;
let selectedMonth = null;
let slide = 0;
let slides = [];
let toastTimer;
const sampleYears = new Map();
const yearValue = () => Number(picker.value);
function data(year = yearValue()) {
  if (demo) {
    if (!sampleYears.has(year)) sampleYears.set(year, sampleRecap(year));
    return sampleYears.get(year);
  }
  return recaps.get(year) ?? emptyRecap();
}
const setText = (id, text) => { byId(id).textContent = text; };

renderIcons();
for (const year of years) picker.add(new Option(year, year));

function renderSites(recap) {
  const list = byId("sites");
  list.replaceChildren();
  byId("sites-empty").hidden = recap.sites.length > 0;
  setText("sites-empty", loading && !demo ? "Reading browser history…" : "No site visits in this recap.");
  recap.sites.slice(0, 5).forEach(([host, count], index) => {
    const item = document.createElement("li");
    item.className = "site";
    const rank = document.createElement("span");
    rank.className = "rank";
    rank.textContent = String(index + 1).padStart(2, "0");
    rank.setAttribute("aria-hidden", "true");
    const name = document.createElement("div");
    name.className = "site-name";
    name.textContent = host;
    const meter = document.createElement("meter");
    meter.min = 0;
    meter.max = recap.sites[0][1];
    meter.value = count;
    meter.setAttribute("aria-hidden", "true");
    name.append(meter);
    const total = document.createElement("span");
    total.className = "site-count";
    total.textContent = visitLabel(count);
    item.append(rank, name, total);
    list.append(item);
  });
}

function renderChart(recap) {
  const chart = byId("chart");
  const compare = byId("compare").checked;
  const previousYear = yearValue() - 1;
  const previous = data(previousYear);
  const max = Math.max(1, ...recap.months, ...(compare ? previous.months : []));
  chart.replaceChildren();
  byId("chart-legend").hidden = !compare;
  byId("chart-legend").replaceChildren();
  if (compare) {
    const currentLabel = document.createElement("span");
    currentLabel.textContent = yearValue();
    const previousLabel = document.createElement("span");
    previousLabel.textContent = previous.total ? previousYear + " · " +
      formatDate.formatRange(previous.earliest, previous.latest) : previousYear + " · no visits found";
    byId("chart-legend").append(currentLabel, previousLabel);
  }

  function difference(current, earlier) {
    const delta = current - earlier;
    if (delta === 0) return "same count";
    return number(Math.abs(delta)) + (Math.abs(delta) === 1 ? " visit" : " visits") + (delta > 0 ? " more" : " fewer");
  }

  function hasCoverage(period, month) {
    if (!period.total) return false;
    return month >= new Date(period.earliest).getMonth() && month <= new Date(period.latest).getMonth();
  }

  function detail(index) {
    const date = calendarDate(index);
    const count = recap.months[index];
    const priorMonth = index === 0 ? 11 : index - 1;
    const baseline = index === 0 ? previous : recap;
    let label = formatMonth.format(date) + " " + yearValue() + " · " + visitLabel(count);
    if (compare) {
      if (hasCoverage(previous, index)) {
        label += " · " + visitLabel(previous.months[index]) + " in " + previousYear;
        if (hasCoverage(recap, index)) label += " (" + difference(count, previous.months[index]) + ")";
      } else {
        label += " · no comparison for " + previousYear;
      }
    } else if (hasCoverage(recap, index) && hasCoverage(baseline, priorMonth)) {
      label += " · " + difference(count, baseline.months[priorMonth]) + " than " + formatMonth.format(calendarDate(priorMonth));
    }
    return label;
  }

  function updateMonth() {
    for (const [index, button] of Array.from(chart.children).entries()) {
      button.setAttribute("aria-pressed", String(selectedMonth === index));
    }
    setText("chart-caption", selectedMonth === null
      ? "Select a month to compare recorded visits."
      : detail(selectedMonth));
  }

  function makeBar(count, extraClass = "") {
    const bar = document.createElement("span");
    bar.className = "bar " + extraClass;
    bar.style.height = count ? Math.max(2, count / max * 100) + "%" : "0";
    return bar;
  }

  recap.months.forEach((count, index) => {
    const button = document.createElement("button");
    const track = document.createElement("span");
    const label = document.createElement("span");
    button.type = "button";
    button.title = detail(index);
    button.setAttribute("aria-label", button.title);
    track.className = "bar-track";
    track.append(makeBar(count));
    if (compare) track.append(makeBar(previous.months[index], "prior"));
    label.textContent = formatShortMonth.format(calendarDate(index));
    button.append(track, label);
    button.addEventListener("click", () => { selectedMonth = index; updateMonth(); });
    chart.append(button);
  });
  updateMonth();
}
function render() {
  const recap = data();
  const busy = loading && !demo;
  const hasData = recap.total > 0;
  setText("edition", yearValue() + " YEAR IN REVIEW");
  setText("source-label", demo ? "Sample data" : archive.enabled ? "Archive on" : "Archive settings");
  setText("mode-toggle", demo ? "Use my history" : "View sample data");
  byId("mode-toggle").hidden = !extension;
  setText("range", demo ? "Example browsing activity for " + yearValue() :
    busy ? "Reading your available browser history…" :
    loadFailed ? "Browser history is unavailable." :
    hasData ? "Visits found · " + formatDate.formatRange(recap.earliest, recap.latest) + " " + yearValue() :
    "No saved web visits found for " + yearValue() + ".");
  setText("total", busy || (!demo && loadFailed) ? "—" : number(recap.total));
  setText("domains", busy || (!demo && loadFailed) ? "—" : number(recap.sites.length));
  setText("streak", hasData ? recap.streak + (recap.streak === 1 ? " day" : " days") : "—");
  setText("peak", hasData ? hourLabel(recap.peakHour) : "—");
  byId("story-open").disabled = !hasData;
  byId("export").disabled = !hasData;
  const notice = demo || busy ? "" :
    loadFailed ? "Web Wrap couldn't read your browser history." :
    partial ? "Some history entries could not be read. The totals may be incomplete." :
    !hasData ? "Choose another year or view sample data to explore a recap." : "";
  byId("notice").hidden = !notice;
  byId("retry").hidden = !loadFailed || demo;
  setText("notice-text", notice);
  renderSites(recap);
  renderChart(recap);
}

async function loadHistory(type = "report") {
  if (!extension || loadRequest) return;
  loading = true;
  loadFailed = false;
  render();
  updateArchiveControls();
  loadRequest = chrome.runtime.sendMessage({ type });
  try {
    const result = await loadRequest;
    if (!result || result.error) throw new Error("Browser history is unavailable.");
    recaps = new Map(result.recaps);
    ({ partial, archive } = result);
    const activeYear = yearValue();
    const options = Array.from(recaps.keys()).sort((a, b) => b - a);
    picker.replaceChildren(...options.map(year => new Option(year, year)));
    if (options.includes(activeYear)) picker.value = String(activeYear);
  } catch {
    loadFailed = true;
    if (type !== "report") toast("Couldn't complete the archive change. Please try again.");
  } finally {
    loadRequest = null;
    loading = false;
    render();
    updateArchiveControls();
  }
}

function updateArchiveControls() {
  byId("archive-controls").hidden = demo;
  if (demo) return;
  setText("archive-status", loading ? "Updating the recap…" :
    (archive.enabled ? "Archive is on. " : "Archive is off. ") + number(archive.saved) + " saved " +
    (archive.saved === 1 ? "visit." : "visits."));
  setText("archive-toggle", archive.enabled ? "Pause archive" : archive.saved ? "Resume archive" : "Enable archive");
  byId("archive-toggle").disabled = loading;
  byId("archive-clear").disabled = loading;
  byId("archive-clear").hidden = !archive.enabled && !archive.saved;
}

picker.addEventListener("change", () => { selectedMonth = null; render(); });
byId("compare").addEventListener("change", () => renderChart(data()));
byId("mode-toggle").addEventListener("click", () => {
  demo = !demo;
  selectedMonth = null;
  if (!demo && !recaps.size) loadHistory();
  else render();
});
byId("retry").addEventListener("click", () => loadHistory());
byId("source").addEventListener("click", () => {
  setText("data-copy", demo
    ? "This recap uses fictional browsing data. Open the extension from your browser toolbar to see a recap of your own history."
    : "Chrome typically keeps about 90 days of browsing history. Enable the local archive to save those available visits and build up a full year over time. Web Wrap saves hostnames and visit times on this device. Saved visits stay here until you clear the archive.");
  byId("archive-confirm").hidden = true;
  updateArchiveControls();
  byId("data-dialog").showModal();
});
byId("archive-toggle").addEventListener("click", () => {
  byId("archive-confirm").hidden = true;
  loadHistory(archive.enabled ? "archive-pause" : "archive-start");
});
byId("archive-clear").addEventListener("click", () => {
  byId("archive-confirm").hidden = false;
  byId("clear-cancel").focus();
});
byId("clear-cancel").addEventListener("click", () => {
  byId("archive-confirm").hidden = true;
  byId("archive-clear").focus();
});
byId("clear-confirm").addEventListener("click", () => {
  byId("archive-confirm").hidden = true;
  byId("data-dialog").querySelector("form button").focus();
  loadHistory("archive-clear");
});

function showSlide() {
  const [label, title, copy] = slides[slide];
  dialog.dataset.slide = String(slide);
  setText("slide-label", (demo ? "SAMPLE RECAP" : String(yearValue()) + " RECAP") + " · " + label);
  setText("slide-title", title);
  setText("slide-copy", copy);
  byId("previous").disabled = slide === 0;
  if (byId("previous").disabled && document.activeElement === byId("previous")) byId("next").focus();
  byId("next").firstChild.nodeValue = slide === slides.length - 1 ? "Finish " : "Next ";
  byId("progress").replaceChildren(...slides.map((_, index) => {
    const segment = document.createElement("span");
    segment.classList.toggle("seen", index <= slide);
    return segment;
  }));
}

byId("story-open").addEventListener("click", () => {
  const recap = data();
  const [host, count] = recap.sites[0];
  slides = [
    ["PAGE VISITS", number(recap.total), "That’s how many pages you opened across " + number(recap.sites.length) + " sites."],
    ["TOP SITE", host, "You opened pages here " + number(count) + (count === 1 ? " time." : " times.")],
    ["LONGEST STREAK", recap.streak + (recap.streak === 1 ? " day" : " days"), "Your longest run of consecutive days with a visit."],
    ["PEAK HOUR", hourLabel(recap.peakHour), "You opened more pages during this hour than any other, in your local time."]
  ];
  slide = 0;
  showSlide();
  dialog.showModal();
  byId("next").focus();
});
function advance() {
  if (slide === slides.length - 1) dialog.close();
  else { slide++; showSlide(); }
}
function goBack() {
  if (slide > 0) { slide--; showSlide(); }
}
byId("next").addEventListener("click", advance);
byId("previous").addEventListener("click", goBack);
byId("story-close").addEventListener("click", () => dialog.close());
dialog.addEventListener("keydown", event => {
  if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
    event.preventDefault();
    if (event.key === "ArrowRight") advance();
    else goBack();
  }
});

function toast(message) {
  const box = byId("toast");
  clearTimeout(toastTimer);
  box.hidden = false;
  box.textContent = message;
  toastTimer = setTimeout(() => { box.hidden = true; }, 3500);
}
byId("export").addEventListener("click", async () => {
  const recap = data();
  try {
    await exportCard({
      year: yearValue(), demo,
      metrics: [[number(recap.total), "PAGE VISITS"], [number(recap.sites.length), "UNIQUE SITES"],
        [recap.streak + (recap.streak === 1 ? " day" : " days"), "LONGEST STREAK"], [hourLabel(recap.peakHour), "PEAK HOUR"]],
      range: formatDate.formatRange(recap.earliest, recap.latest)
    });
    toast("Recap card downloaded.");
  } catch {
    toast("Couldn't save the card. Please try again.");
  }
});

function updateNav() {
  const active = location.hash === "#activity" ? "#activity" : "#top";
  for (const link of document.querySelectorAll("nav a")) {
    if (link.hash === active) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  }
}
window.addEventListener("hashchange", updateNav);
updateNav();
if (demo) render();
else loadHistory();


