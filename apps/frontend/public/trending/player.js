(function () {
  "use strict";
  var box, frame, fit;
  var PLAYABLE = /^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?|shorts\/)|youtu\.be\/|dailymotion\.com\/video\/|vimeo\.com\/\d)/;

  // what the link asks the player to play or search; null leaves the link alone
  function wanted(a) {
    var href = a.getAttribute("href") || "";
    if (href.indexOf("/tube?") === 0) return href.slice(href.indexOf("?"));
    if (PLAYABLE.test(href)) return "?" + new URLSearchParams({ u: href, t: a.textContent.trim() });
    return null;
  }

  function close() {
    if (!box) return;
    clearInterval(fit);
    box.remove();
    box = null;
    document.body.style.paddingBottom = "";
  }

  function build() {
    if (!document.getElementById("pop-style")) {
      var style = document.createElement("style");
      style.id = "pop-style";
      style.textContent =
        ".pop{position:fixed;z-index:50;right:12px;bottom:12px;width:min(400px,calc(100vw - 24px));background:#000;border:1px solid #ec4899;border-radius:14px;overflow:hidden;box-shadow:0 10px 40px rgba(0,0,0,.6)}" +
        ".pop button{display:block;margin-left:auto;border:0;background:none;color:#fafafa;font:inherit;font-size:12px;padding:6px 12px;cursor:pointer}" +
        ".pop iframe{display:block;width:100%;height:min(420px,70vh);border:0;background:#000}";
      document.head.appendChild(style);
    }
    box = document.createElement("div");
    box.className = "pop";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", "True Tube player");
    var shut = document.createElement("button");
    shut.type = "button";
    shut.textContent = "Close ✕";
    shut.onclick = close;
    frame = document.createElement("iframe");
    frame.title = "True Tube player";
    frame.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
    frame.allowFullscreen = true;
    box.append(shut, frame);
    document.body.appendChild(box);
    // the box is as tall as the player inside it, which grows when its list or search results open
    fit = setInterval(function () {
      var player = frame.contentDocument && frame.contentDocument.querySelector("[data-mini]");
      var tall = player ? Math.ceil(player.getBoundingClientRect().height) : 0;
      if (tall > 100) frame.style.height = "min(" + tall + "px, 70vh)";
      // room to scroll the end of the page clear of the player
      document.body.style.paddingBottom = box.offsetHeight + 24 + "px";
    }, 300);
  }

  document.addEventListener("click", function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest && e.target.closest("a.clip, a.watch");
    var query = a && wanted(a);
    if (!query) return;
    e.preventDefault();
    if (!box) build();
    // Truegle's own Tube player, on its own page, from this same site
    frame.src = "/embed/player" + query;
  });
})();
