const defaults = { enabled: false, since: null, lastSync: null };

const database = new Promise((resolve, reject) => {
  const request = indexedDB.open("web-wrap", 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore("visits", { keyPath: "id" });
    request.result.createObjectStore("settings");
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

async function read(store, key) {
  const db = await database;
  return new Promise((resolve, reject) => {
    const objectStore = db.transaction(store).objectStore(store);
    const request = key === undefined ? objectStore.getAll() : objectStore.get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function write(stores, update) {
  const db = await database;
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(stores, "readwrite");
    transaction.oncomplete = resolve;
    transaction.onabort = () => reject(transaction.error);
    update(name => transaction.objectStore(name));
  });
}

export async function archiveSettings() {
  return await read("settings", "archive") ?? defaults;
}

export function saveSettings(settings) {
  return write(["settings"], store => store("settings").put(settings, "archive"));
}

export function savedVisits() {
  return read("visits");
}

export function keepVisits(records) {
  if (records.length) {
    return write(["visits"], store => {
      const visits = store("visits");
      for (const record of records) visits.put(record);
    });
  }
}

export function clearArchive() {
  return write(["visits", "settings"], store => {
    store("visits").clear();
    store("settings").delete("archive");
  });
}
