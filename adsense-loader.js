(function () {
  "use strict";
  var config = window.AIR_SNATCHER_ADSENSE || {};
  var publisherId = String(config.publisherId || "").trim();
  var slots = config.slots || {};
  if (config.consentReady !== true) return;
  if (!/^ca-pub-\d+$/.test(publisherId)) return;

  var placements = Array.prototype.slice.call(document.querySelectorAll("[data-ad-slot-key]"));
  var ready = placements.filter(function (placement) {
    var slotId = String(slots[placement.getAttribute("data-ad-slot-key")] || "").trim();
    return /^\d+$/.test(slotId);
  });
  if (!ready.length) return;

  var script = document.createElement("script");
  script.async = true;
  script.crossOrigin = "anonymous";
  script.src = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" + encodeURIComponent(publisherId);
  script.onload = function () {
    ready.forEach(function (placement) {
      var slotId = String(slots[placement.getAttribute("data-ad-slot-key")] || "").trim();
      var label = document.createElement("div");
      label.className = "ad-label";
      label.textContent = "Advertisement";
      var ad = document.createElement("ins");
      ad.className = "adsbygoogle";
      ad.style.display = "block";
      ad.style.minHeight = "90px";
      ad.setAttribute("data-ad-client", publisherId);
      ad.setAttribute("data-ad-slot", slotId);
      ad.setAttribute("data-ad-format", "auto");
      ad.setAttribute("data-full-width-responsive", "true");
      placement.appendChild(label);
      placement.appendChild(ad);
      placement.hidden = false;
      try { (window.adsbygoogle = window.adsbygoogle || []).push({}); }
      catch (error) { placement.hidden = true; }
    });
  };
  document.head.appendChild(script);
})();
