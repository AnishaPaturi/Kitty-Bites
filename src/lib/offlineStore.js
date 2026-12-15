// Account-scoped IndexedDB offline storage & pending mutation outbox.
// Strictly isolates caches per accountKey so switching accounts never leaks data.

const DB_PREFIX = 'kitty-bites-v2-';
const DB_VERSION = 1;

function hasIndexedDb() {
  return typeof indexedDB !== 'undefined';
}

function openAccountDb(accountKey) {
  return new Promise((resolve, reject) => {
    if (!hasIndexedDb()) {
      resolve(null);
      return;
    }
    const req = indexedDB.open(`${DB_PREFIX}${accountKey}`, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      if (!db.objectStoreNames.contains('outbox')) db.createObjectStore('outbox', { keyPath: 'mutationId' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// In-memory / localStorage fallback for preview or test environments
const memStore = new Map();

export async function readOfflineSnapshot(accountKey) {
  const db = await openAccountDb(accountKey).catch(() => null);
  if (!db) {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(`${DB_PREFIX}snap-${accountKey}`);
      return raw ? JSON.parse(raw) : null;
    }
    return memStore.get(`snap:${accountKey}`) || null;
  }
  return new Promise((resolve) => {
    const tx = db.transaction('kv', 'readonly');
    const req = tx.objectStore('kv').get('snapshot');
    req.onsuccess = () => {
      db.close();
      resolve(req.result || null);
    };
    req.onerror = () => {
      db.close();
      resolve(null);
    };
  });
}

export async function writeOfflineSnapshot(accountKey, snapshot) {
  const db = await openAccountDb(accountKey).catch(() => null);
  if (!db) {
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(`${DB_PREFIX}snap-${accountKey}`, JSON.stringify(snapshot));
      } catch {
        // ignore quota errors in fallback
      }
    } else {
      memStore.set(`snap:${accountKey}`, snapshot);
    }
    return;
  }
  return new Promise((resolve) => {
    const tx = db.transaction('kv', 'readwrite');
    tx.objectStore('kv').put(snapshot, 'snapshot');
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      resolve();
    };
  });
}

export async function getOutboxMutations(accountKey) {
  const db = await openAccountDb(accountKey).catch(() => null);
  if (!db) {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(`${DB_PREFIX}outbox-${accountKey}`);
      return raw ? JSON.parse(raw) : [];
    }
    return memStore.get(`outbox:${accountKey}`) || [];
  }
  return new Promise((resolve) => {
    const tx = db.transaction('outbox', 'readonly');
    const req = tx.objectStore('outbox').getAll();
    req.onsuccess = () => {
      db.close();
      const list = req.result || [];
      list.sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
      resolve(list);
    };
    req.onerror = () => {
      db.close();
      resolve([]);
    };
  });
}

export async function enqueueOutboxMutation(accountKey, mutation) {
  const db = await openAccountDb(accountKey).catch(() => null);
  const item = {
    mutationId: mutation.mutationId || crypto.randomUUID(),
    createdAt: mutation.createdAt || new Date().toISOString(),
    status: 'pending',
    retries: 0,
    ...mutation
  };

  if (!db) {
    const existing = await getOutboxMutations(accountKey);
    const next = [...existing.filter((m) => m.mutationId !== item.mutationId), item];
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(`${DB_PREFIX}outbox-${accountKey}`, JSON.stringify(next));
    } else {
      memStore.set(`outbox:${accountKey}`, next);
    }
    return item;
  }

  return new Promise((resolve) => {
    const tx = db.transaction('outbox', 'readwrite');
    tx.objectStore('outbox').put(item);
    tx.oncomplete = () => {
      db.close();
      resolve(item);
    };
    tx.onerror = () => {
      db.close();
      resolve(item);
    };
  });
}

export async function removeOutboxMutation(accountKey, mutationId) {
  const db = await openAccountDb(accountKey).catch(() => null);
  if (!db) {
    const existing = await getOutboxMutations(accountKey);
    const next = existing.filter((m) => m.mutationId !== mutationId);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(`${DB_PREFIX}outbox-${accountKey}`, JSON.stringify(next));
    } else {
      memStore.set(`outbox:${accountKey}`, next);
    }
    return;
  }
  return new Promise((resolve) => {
    const tx = db.transaction('outbox', 'readwrite');
    tx.objectStore('outbox').delete(mutationId);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      resolve();
    };
  });
}

/**
 * Clear cached data for an account (used on logout or explicit data clear)
 * so no personal diary or preference data leaks across accounts.
 */
export async function purgeAccountOfflineCache(accountKey) {
  memStore.delete(`snap:${accountKey}`);
  memStore.delete(`outbox:${accountKey}`);
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(`${DB_PREFIX}snap-${accountKey}`);
    localStorage.removeItem(`${DB_PREFIX}outbox-${accountKey}`);
  }
  if (hasIndexedDb()) {
    await new Promise((resolve) => {
      const req = indexedDB.deleteDatabase(`${DB_PREFIX}${accountKey}`);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
    });
  }
}
