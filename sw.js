// Minimaler Service Worker: nötig, damit Notifications auf Android funktionieren.
// Kein Caching.

self.addEventListener("install", () => self.skipWaiting())
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()))

// Klick auf eine Notification holt Rampodoro in den Vordergrund
self.addEventListener("notificationclick", (event) => {
    event.notification.close()
    event.waitUntil((async () => {
        const windows = await self.clients.matchAll({type: "window", includeUncontrolled: true})
        if (windows.length > 0) return windows[0].focus()
        return self.clients.openWindow("./")
    })())
})
