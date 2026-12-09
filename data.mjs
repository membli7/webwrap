const dayMs = 86_400_000;
const limit = 10_000;

function hostname(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.hostname.replace(/^www\./, "");
    }
  } catch {
    // History can contain addresses without a hostname.
  }
  return "";
}

function bucket() {
  return {
    total: 0, domains: new Map(), days: new Map(),
    months: Array(12).fill(0), hours: Array(24).fill(0),
    earliest: Infinity, latest: -Infinity
  };
}

function addVisit(stats, host, date, count = 1) {
  const time = date.getTime();
  const day = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / dayMs;
  stats.total += count;
  stats.domains.set(host, (stats.domains.get(host) ?? 0) + count);
  stats.days.set(day, (stats.days.get(day) ?? 0) + count);
  stats.months[date.getMonth()] += count;
  stats.hours[date.getHours()] += count;
  stats.earliest = Math.min(stats.earliest, time);
  stats.latest = Math.max(stats.latest, time);
}

function summarize(stats) {
  let previousDay = -Infinity;
  let run = 0;
  let streak = 0;
  for (const day of Array.from(stats.days.keys()).sort((a, b) => a - b)) {
    run = day === previousDay + 1 ? run + 1 : 1;
    streak = Math.max(streak, run);
    previousDay = day;
  }
  const sites = Array.from(stats.domains).sort(([a, x], [b, y]) => y - x || a.localeCompare(b));
  return {
    total: stats.total, sites, streak, activeDays: stats.days.size,
    months: stats.months, peakHour: stats.hours.indexOf(Math.max(...stats.hours)),
    earliest: stats.total ? stats.earliest : null, latest: stats.total ? stats.latest : null
  };
}

export function emptyRecap() {
  return summarize(bucket());
}

async function findUrls(history, start, end, urls) {
  const pages = await history.search({
    text: "", startTime: start, endTime: end, maxResults: limit
  });
  if (pages.length === limit && end - start > 2) {
    const middle = Math.floor((start + end) / 2);
    const left = await findUrls(history, start, middle, urls);
    const right = await findUrls(history, middle - 1, end, urls);
    return left || right;
  }
  for (const page of pages) {
    const host = hostname(page.url);
    if (host) urls.set(page.url, host);
  }
  return pages.length === limit;
}

export async function scanHistory(history, start, end, accept) {
  const urls = new Map();
  const capped = await findUrls(history, start, end + 1, urls);
  const entries = Array.from(urls);
  let failed = 0;
  let next = 0;
  async function consume() {
    while (next < entries.length) {
      const [url, host] = entries[next++];
      let visits;
      try {
        visits = await history.getVisits({ url });
      } catch {
        failed++;
        continue;
      }
      await accept(visits.flatMap(({ visitId, visitTime }) =>
        typeof visitId === "string" && Number.isFinite(visitTime) && visitTime >= start && visitTime <= end
          ? [{ id: visitId + ":" + visitTime, time: visitTime, host }]
          : []));
    }
  }
  await Promise.all(Array.from({ length: Math.min(24, entries.length) }, consume));
  if (failed && failed === entries.length) throw new Error("Browser history could not be read.");
  return capped || failed > 0;
}

export function buildRecaps(year, records) {
  const stats = new Map([[year, bucket()], [year - 1, bucket()]]);
  for (const { time, host } of records) {
    const date = new Date(time);
    const visitYear = date.getFullYear();
    if (!stats.has(visitYear)) stats.set(visitYear, bucket());
    addVisit(stats.get(visitYear), host, date);
  }
  return Array.from(stats, ([key, data]) => [key, summarize(data)]);
}
export function sampleRecap(year) {
  const stats = bucket();
  let seed = year;
  function sample() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const favorites = ["youtube.com", "github.com", "wikipedia.org", "reddit.com", "figma.com"];
  const extra = ["openstreetmap.org", "archive.org", "developer.mozilla.org", "stackoverflow.com", "npmjs.com",
    "letterboxd.com", "bandcamp.com", "itch.io", "nasa.gov", "khanacademy.org", "unsplash.com", "codepen.io", "w3.org",
    "noaa.gov", "gutenberg.org", "duckduckgo.com", "npr.org", "coursera.org", "bbc.com", "publicdomainreview.org"];
  const monthly = [1.1, .8, 1.32, .72, .95, 1.22, .58, .74, 1.17, 1.45, 1.05, .81];
  const favoriteCounts = [18, 15, 10, 8, 6];
  for (let date = new Date(year, 0, 1, 12); date.getFullYear() === year; date.setDate(date.getDate() + 1)) {
    if (sample() < .24) continue;
    favorites.forEach((host, index) => {
      const count = Math.floor(favoriteCounts[index] * monthly[date.getMonth()] * (.45 + sample()));
      const hour = sample() < .55 ? 21 : Math.floor(8 + sample() * 16);
      addVisit(stats, host, new Date(year, date.getMonth(), date.getDate(), hour), count);
    });
    for (let visit = 0; visit < 10; visit++) {
      addVisit(stats, extra[Math.floor(sample() * extra.length)], date);
    }
  }
  return summarize(stats);
}



