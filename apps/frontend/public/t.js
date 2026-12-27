/* Optimo Prim3 visit counter, self-hosted and trimmed to the least it needs. Disclosed at /privacy.
   The collector keeps only daily totals per page, source name and country: no IP, no identifier.
   Sends nothing when Do Not Track or Global Privacy Control is on. */
(function () {
  var tag = document.currentScript;
  var site = tag && tag.getAttribute("data-site");
  if (!site || navigator.doNotTrack === "1" || window.doNotTrack === "1" || navigator.globalPrivacyControl) return;
  try {
    var key = "optimo_" + site;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
  } catch (e) {}
  var page = new URL(location.href);
  /* Only the referring site, never the page on it (which can hold a search). */
  var from = "";
  try {
    var ref = new URL(document.referrer);
    from = ref.protocol + "//" + ref.host;
  } catch (e) {}
  /* A campaign tag only when it names a known search engine or AI assistant. */
  var tagged = (page.searchParams.get("utm_source") || "").toLowerCase();
  var known = ["chatgpt.com", "chatgpt", "openai", "perplexity", "perplexity.ai", "gemini", "copilot", "claude", "google", "bing", "duckduckgo"];
  var body = JSON.stringify({
    site: site,
    /* Shared-thread and video ids stay here: the section is enough to count. */
    p: page.pathname.replace(/^\/(s|v)\/.*/, "/$1"),
    r: from,
    s: known.indexOf(tagged) === -1 ? "" : tagged,
  });
  fetch("https://optimo-prim3.o87enterprises.workers.dev/api/collect", {
    method: "POST", body: body, keepalive: true, mode: "no-cors",
    credentials: "omit", referrerPolicy: "no-referrer",
  }).catch(function () {});
})();
