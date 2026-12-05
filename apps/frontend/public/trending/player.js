(function () {
  "use strict";
  var box, frame, label, next, tube, queue = [], at = 0;

  function embed(url) {
    var m = url.match(/^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/)|youtu\.be\/)([\w-]{11})/);
    if (m) return { yt: m[1], src: "https://www.youtube-nocookie.com/embed/" + m[1] + "?autoplay=1&playsinline=1&rel=0" };
    m = url.match(/^https:\/\/(?:www\.)?dailymotion\.com\/video\/(\w+)/);
    if (m) return { src: "https://www.dailymotion.com/embed/video/" + m[1] + "?autoplay=1" };
    m = url.match(/^https:\/\/(?:www\.)?vimeo\.com\/(\d+)/);
    if (m) return { src: "https://player.vimeo.com/video/" + m[1] + "?autoplay=1" };
    return null;
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  }

  function close() {
    if (!box) return;
    box.remove();
    box = null;
    document.body.style.paddingBottom = "";
  }

  function build() {
    if (!document.getElementById("pop-style")) {
      var style = el("style");
      style.id = "pop-style";
      style.textContent =
        ".pop{position:fixed;z-index:50;right:12px;bottom:12px;width:min(400px,calc(100vw - 24px));background:#13131f;border:1px solid #ec4899;border-radius:14px;overflow:hidden;box-shadow:0 10px 40px rgba(0,0,0,.6)}" +
        ".pop .bar{display:flex;align-items:center;gap:8px;padding:6px 8px 6px 12px;font-size:12px;line-height:1.3;color:#fafafa}" +
        ".pop .name{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
        ".pop button,.pop .bar a{flex:none;border:0;border-radius:999px;padding:5px 10px;background:rgba(255,255,255,.08);color:#fafafa;font:inherit;text-decoration:none;cursor:pointer}" +
        ".pop iframe{display:block;width:100%;aspect-ratio:16/9;border:0;background:#000}";
      document.head.appendChild(style);
    }
    box = el("div", "pop");
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", "Video player");
    var bar = el("div", "bar");
    label = el("span", "name");
    next = el("button", "", "Next");
    next.type = "button";
    next.onclick = function () { at = (at + 1) % queue.length; show(); };
    tube = el("a", "", "True Tube");
    tube.target = "_blank";
    tube.rel = "noopener";
    var shut = el("button", "", "\u2715");
    shut.type = "button";
    shut.setAttribute("aria-label", "Close the player");
    shut.onclick = close;
    bar.append(label, next, tube, shut);
    frame = el("iframe");
    frame.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
    frame.allowFullscreen = true;
    frame.referrerPolicy = "strict-origin-when-cross-origin";
    box.append(bar, frame);
    document.body.appendChild(box);
  }

  // an all-YouTube queue is handed to YouTube, which plays it through and has its own next button
  function oneList() {
    return queue.length > 1 && queue.every(function (c) { return c.yt; });
  }

  function show() {
    var clip = queue[at];
    var src = clip.src;
    if (oneList()) src += "&playlist=" + queue.slice(1).map(function (c) { return c.yt; }).join(",");
    frame.src = src;
    frame.title = clip.title;
    label.textContent = oneList() ? "Playing " + queue.length + " videos" : clip.title;
    next.hidden = queue.length < 2 || oneList();
    // room to scroll the end of the page clear of the player
    document.body.style.paddingBottom = box.offsetHeight + 24 + "px";
  }

  document.addEventListener("click", function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest && e.target.closest("a.clip, a.watch");
    if (!a) return;
    var href = a.getAttribute("href") || "";
    var urls = [href], titles = [a.textContent];
    if (href.indexOf("/tube?u=") === 0) {
      var q = new URLSearchParams(href.slice(href.indexOf("?")));
      urls = q.getAll("u");
      titles = q.getAll("t");
    }
    var list = [];
    urls.forEach(function (u, i) {
      var c = embed(u);
      if (c) { c.title = titles[i] || "Video"; list.push(c); }
    });
    if (!list.length) return;
    e.preventDefault();
    queue = list;
    at = 0;
    if (!box) build();
    tube.href = href;
    show();
  });
})();
