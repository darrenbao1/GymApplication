/* GymTracker caches only public offline assets, never workouts, pages or APIs. */
const STATIC_CACHE = "socialgym-static-v4";
const PUBLIC_ASSETS = [
  "/offline.html",
  "/icons/gt-blue.svg",
  "/icons/gt-blue-192.png",
  "/icons/gt-blue-512.png",
  "/icons/gt-blue-apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) => cache.addAll(PUBLIC_ASSETS)),
  );
  // A new worker waits for open app windows to close instead of reloading a workout.
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter(
            (key) =>
              key.startsWith("socialgym-static-") && key !== STATIC_CACHE,
          )
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request).catch(() => caches.match("/offline.html")),
    );
  } else if (PUBLIC_ASSETS.includes(url.pathname)) {
    event.respondWith(
      caches
        .match(event.request)
        .then((cached) => cached || fetch(event.request)),
    );
  }
});

async function claimNotification(timerId) {
  // A transaction, rather than a read-then-write, deduplicates concurrent events.
  const database = await new Promise((resolve, reject) => {
    const request = indexedDB.open("socialgym-notifications", 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore("shown", { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction("shown", "readwrite");
      const store = transaction.objectStore("shown");
      let claimed = false;
      const request = store.get(timerId);
      request.onsuccess = () => {
        if (request.result) return;
        claimed = true;
        store.put({ id: timerId, at: Date.now() });
        const cursor = store.openCursor();
        cursor.onsuccess = () => {
          const entry = cursor.result;
          if (!entry) return;
          if (entry.value.at < Date.now() - 7 * 86400000) entry.delete();
          entry.continue();
        };
      };
      transaction.oncomplete = () => resolve(claimed);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

self.addEventListener("push", (event) => {
  event.waitUntil(
    (async () => {
      let payload;
      try {
        payload = event.data?.json();
      } catch {
        return;
      }
      if (
        !payload ||
        !/^[A-Za-z0-9_-]{1,100}$/.test(payload.timerId) ||
        typeof payload.exerciseName !== "string" ||
        payload.exerciseName.length > 100 ||
        !Number.isInteger(payload.setIndex) ||
        payload.setIndex < 0 ||
        payload.setIndex > 29
      )
        return;
      const deadline = Date.parse(payload.endsAt);
      if (
        !Number.isFinite(deadline) ||
        deadline > Date.now() + 5000 ||
        Date.now() - deadline > 5 * 60000
      )
        return;
      // Recheck session, ownership and cancellation before showing a queued push.
      let response;
      try {
        response = await fetch(
          `/api/rest/${encodeURIComponent(payload.timerId)}`,
          { credentials: "include", cache: "no-store" },
        );
      } catch {
        return;
      }
      if (!response.ok) return;
      try {
        if ((await response.json()).active !== true) return;
      } catch {
        return;
      }
      try {
        if (!(await claimNotification(payload.timerId))) return;
      } catch {
        return;
      }
      await self.registration.showNotification("Rest done", {
        body: `${payload.exerciseName} · Set ${payload.setIndex + 1}`,
        icon: "/icons/gt-blue-192.png",
        tag: `rest:${payload.timerId}`,
        renotify: false,
        data: { timerId: payload.timerId },
      });
      const windows = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      for (const client of windows)
        client.postMessage({
          type: "REST_PUSH_SHOWN",
          timerId: payload.timerId,
        });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const timerId = event.notification.data?.timerId;
  if (typeof timerId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(timerId))
    return;
  const target = new URL(
    `/workout?rest=${encodeURIComponent(timerId)}`,
    self.location.origin,
  ).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      const matching = windows.filter(
        (window) => new URL(window.url).origin === self.location.origin,
      );
      const client =
        matching.find(
          (window) => new URL(window.url).pathname === "/workout",
        ) || matching[0];
      if (client) {
        let received = false;
        if (new URL(client.url).pathname === "/workout") {
          received = await new Promise((resolve) => {
            const channel = new MessageChannel();
            const timeout = setTimeout(() => {
              channel.port1.close();
              resolve(false);
            }, 1500);
            channel.port1.onmessage = (event) => {
              clearTimeout(timeout);
              channel.port1.close();
              resolve(event.data?.received === true);
            };
            client.postMessage({ type: "REST_NOTIFICATION_CLICK", timerId }, [
              channel.port2,
            ]);
          });
        }
        if (!received) await client.navigate(target);
        await client.focus();
      } else {
        await self.clients.openWindow(target);
      }
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (
    event.data?.type !== "CLOSE_REST_NOTIFICATION" ||
    typeof event.data.timerId !== "string"
  )
    return;
  event.waitUntil(
    self.registration
      .getNotifications({ tag: `rest:${event.data.timerId}` })
      .then((notifications) =>
        notifications.forEach((notification) => notification.close()),
      ),
  );
});
