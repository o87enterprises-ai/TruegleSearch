/* Self-hosted copy of https://optimo-prim3.o87enterprises.workers.dev/t.js (fetched 2026-12-04).
   Served from our own origin so the site's CSP can keep script-src 'self' instead of letting a
   third-party host run code on the page. The ONLY change is the collect endpoint below, which was
   derived from the script's own origin and must now be written out. Re-copy to pick up upstream edits. */
/* Optimo Prim3 visit counter. No cookies, no personal data: one count per browser session,
   with the page path, where the visitor came from, and (server-side) their country. */
(function () {
  var tag = document.currentScript;
  var site = tag && tag.getAttribute("data-site");
  if (!site || navigator.doNotTrack === "1") return;
  try {
    var key = "optimo_" + site;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
  } catch (e) {}
  var page = new URL(location.href);
  var body = JSON.stringify({
    site: site,
    p: page.pathname,
    r: document.referrer,
    s: page.searchParams.get("utm_source") || page.searchParams.get("ref") || "",
  });
  var url = "https://optimo-prim3.o87enterprises.workers.dev/api/collect";
  if (navigator.sendBeacon && navigator.sendBeacon(url, body)) return;
  fetch(url, { method: "POST", body: body, keepalive: true, mode: "no-cors" }).catch(function () {});
})();
