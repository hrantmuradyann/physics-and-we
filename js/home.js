/* ============================================================================
   home.js — the photo gallery on the home page (three frames that change
   their pictures, and the big view of one photo when it is clicked).

   YOU DO NOT NEED TO READ THIS FILE TO EDIT THE WEBSITE.
   The words on the home page are in  data/home.json .
   ========================================================================== */
(function (global) {
  "use strict";

  var activeGallery = null;  // the running photo rotation, so we never start two at once

  /* -------------------------------------------------------------------------
     The "Students & We" gallery next to "How everyday tech works": three
     photo frames, each cycling through its own list of pictures once every
     10 seconds, crossfading between them.

     Which photos belong to which frame lives in data/home.json, under
     showcase.gallery.groups — see the "_readmeGallery" note there.
  -------------------------------------------------------------------------- */
  function startGalleryRotation(container, data) {
    var groups = data && data.showcase && data.showcase.gallery && data.showcase.gallery.groups;
    if (!Array.isArray(groups)) return null;

    var items = container.querySelectorAll(".showcase__gallery-item");
    var stops = [];

    // One flat list of EVERY photo in the whole gallery, in the order the
    // frames appear on the page. This is what the lightbox pages through —
    // it's what lets you open any frame and keep scrolling straight into
    // the next frame's photos instead of getting stuck inside just one.
    var flatImages = [];
    var flatAlts = [];

    Array.prototype.forEach.call(items, function (item) {
      var group = groups[Number(item.getAttribute("data-gallery-group"))];
      var images = group && Array.isArray(group.images) ? group.images.filter(Boolean) : [];
      if (!images.length) return; // no photos configured for this frame yet

      var imgA = item.querySelector(".showcase__gallery-img--a");
      var imgB = item.querySelector(".showcase__gallery-img--b");
      var frame = item.querySelector(".showcase__gallery-frame");
      if (!imgA || !imgB) return;

      var alt = global.Content ? global.Content.inLang(group.alt, global.Site && global.Site.lang) : "";
      imgA.src = images[0];
      imgA.alt = alt;
      imgB.alt = alt;

      // The caption above this frame, same source as the alt text
      var labelEl = item.querySelector(".showcase__gallery-label");
      if (labelEl) {
        labelEl.textContent = global.Content
          ? global.Content.inLang(group.label, global.Site && global.Site.lang)
          : "";
      }

      // This frame's photos start right after whatever's already in the
      // flat list — so "offset + i" always points at the photo this frame
      // is showing right now, wherever that lands in the combined list.
      var offset = flatImages.length;
      images.forEach(function (src) { flatImages.push(src); flatAlts.push(alt); });

      var i = 0;

      if (frame) {
        frame.classList.add("showcase__gallery-frame--clickable");
        frame.addEventListener("click", function () {
          openLightbox(flatImages, flatAlts, offset + i);
        });
      }

      if (images.length < 2) return; // only one photo here — nothing to rotate to

      var timer = setInterval(function () {
        i = (i + 1) % images.length;

        // Bring the next photo in on the top layer, fading it over the
        // bottom layer (which still shows the current photo)...
        imgB.src = images[i];
        imgB.classList.remove("is-visible");
        void imgB.offsetWidth; // reflow, so the fade-in plays every time
        imgB.classList.add("is-visible");

        // ...then, once the fade has finished, copy the new photo onto the
        // bottom layer and hide the top layer again — same picture underneath,
        // so nothing visibly changes — ready to fade in the photo after next.
        global.setTimeout(function () {
          imgA.src = images[i];
          imgB.classList.remove("is-visible");
        }, 1150); // a touch longer than the 1.1s CSS transition

      }, 10000); // 10 seconds per photo

      stops.push(function () { clearInterval(timer); });
    });

    if (!stops.length) return null;
    return function stopAll() { stops.forEach(function (fn) { fn(); }); };
  }

  /* -------------------------------------------------------------------------
     Fullscreen photo viewer. Click any gallery photo to open it full-size,
     then use the arrow buttons, the ← / → keys, or a swipe on touch
     screens to page through every photo in the gallery — not just the
     frame you clicked. Built once and reused (not rebuilt) every time the
     home page is revisited, so we don't pile up duplicate elements or
     duplicate click listeners.
  -------------------------------------------------------------------------- */
  var lightboxEl = null;
  var lightboxImages = [];
  var lightboxAlts = [];
  var lightboxIndex = 0;

  function buildLightbox() {
    if (lightboxEl) return lightboxEl;

    var el = document.createElement("div");
    el.className = "gallery-lightbox";
    el.setAttribute("aria-hidden", "true");
    el.innerHTML =
      '<button type="button" class="gallery-lightbox__close" aria-label="Close">&times;</button>' +
      '<button type="button" class="gallery-lightbox__nav gallery-lightbox__nav--prev" aria-label="Previous photo">&#8249;</button>' +
      '<div class="gallery-lightbox__stage"><img class="gallery-lightbox__img" alt=""></div>' +
      '<button type="button" class="gallery-lightbox__nav gallery-lightbox__nav--next" aria-label="Next photo">&#8250;</button>';
    document.body.appendChild(el);

    el.querySelector(".gallery-lightbox__close").addEventListener("click", closeLightbox);
    el.querySelector(".gallery-lightbox__nav--prev").addEventListener("click", function () {
      showLightboxPhoto(lightboxIndex - 1);
    });
    el.querySelector(".gallery-lightbox__nav--next").addEventListener("click", function () {
      showLightboxPhoto(lightboxIndex + 1);
    });

    // Clicking the dark backdrop (not the photo itself) closes it too
    el.addEventListener("click", function (event) {
      if (event.target === el) closeLightbox();
    });

    // Swipe left/right to move between photos on touch devices
    var touchStartX = null;
    el.addEventListener("touchstart", function (event) {
      touchStartX = event.touches[0].clientX;
    }, { passive: true });
    el.addEventListener("touchend", function (event) {
      if (touchStartX === null) return;
      var dx = event.changedTouches[0].clientX - touchStartX;
      touchStartX = null;
      if (Math.abs(dx) < 40) return; // too small to count as a deliberate swipe
      showLightboxPhoto(lightboxIndex + (dx < 0 ? 1 : -1));
    }, { passive: true });

    lightboxEl = el;
    return el;
  }

  function showLightboxPhoto(index) {
    var count = lightboxImages.length;
    lightboxIndex = ((index % count) + count) % count; // wrap around at both ends
    var img = lightboxEl.querySelector(".gallery-lightbox__img");
    img.src = lightboxImages[lightboxIndex];
    img.alt = lightboxAlts[lightboxIndex] || "";
  }

  function onLightboxKeydown(event) {
    if (event.key === "Escape") closeLightbox();
    else if (event.key === "ArrowRight") showLightboxPhoto(lightboxIndex + 1);
    else if (event.key === "ArrowLeft") showLightboxPhoto(lightboxIndex - 1);
  }

  function openLightbox(images, alts, startIndex) {
    if (!images.length) return;
    buildLightbox();
    lightboxImages = images;
    lightboxAlts = alts;
    showLightboxPhoto(startIndex);
    lightboxEl.classList.add("is-open");
    lightboxEl.setAttribute("aria-hidden", "false");
    document.body.classList.add("gallery-lightbox-open"); // stop the page behind it scrolling
    document.addEventListener("keydown", onLightboxKeydown);
  }

  function closeLightbox() {
    if (!lightboxEl) return;
    lightboxEl.classList.remove("is-open");
    lightboxEl.setAttribute("aria-hidden", "true");
    document.body.classList.remove("gallery-lightbox-open");
    document.removeEventListener("keydown", onLightboxKeydown);
  }

  /* TEMPORARY (2026-12-30): the 1-15 buttons under the hero picture swap it
     while the owner compares the candidates (1 = the fibres, 2-15 made by
     docs/hero-candidates.py, 12 by docs/hero-snowflake.py). The choice is kept in localStorage so it
     survives a reload. Remove with the buttons once one is chosen. */
  var HERO_PICTURES = {
    "1": "images/hero-fibre.svg", "2": "images/hero-2.svg", "3": "images/hero-3.svg",
    "4": "images/hero-4.svg", "5": "images/hero-5.svg", "6": "images/hero-6.svg",
    "7": "images/hero-7.svg", "8": "images/hero-8.svg", "9": "images/hero-9.svg",
    "10": "images/hero-10.svg", "11": "images/hero-11.svg", "12": "images/hero-12.svg",
    "13": "images/hero-13.svg", "14": "images/hero-14.svg", "15": "images/hero-15.svg"
  };

  /* Picture 14 (a magnet cooling): its arrows turn to look at the mouse,
     like compass needles near a magnet. An <img> cannot see the mouse, so
     this picture is put into the page itself as an <svg>. Each arrow
     eases towards the pointer, the far ones a little later, so the turn
     spreads out from the mouse like a ripple; when the mouse leaves the
     hero they ease back to where they settled. */
  var stopMagnet = null;   // stops the arrows following, if picture 14 is shown

  function startMagnet(svg, area) {
    var arrows = [];
    Array.prototype.forEach.call(svg.querySelectorAll(".magnet-arrow"), function (el) {
      var rest = Number(el.getAttribute("data-angle"));
      arrows.push({
        el: el,
        x: Number(el.getAttribute("data-x")),
        y: Number(el.getAttribute("data-y")),
        rest: rest,
        angle: rest
      });
    });
    var still = global.matchMedia && global.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var startedAt = Date.now();
    var INTRO = 3600;          // ms: the arrows' own turn on load, left alone
    var inControl = false;
    var pointer = null;        // the mouse in the picture's units, or null
    var frame = null;
    var lastTime = 0;

    function takeControl() {
      inControl = true;
      arrows.forEach(function (a) {
        a.el.style.animation = "none";
        a.el.style.transform = "rotate(" + a.angle + "deg)";
      });
    }

    // the shortest turn from one angle to another, -180..180 degrees
    function turnBetween(from, to) {
      var d = (to - from) % 360;
      if (d > 180) d -= 360;
      if (d < -180) d += 360;
      return d;
    }

    function tick(time) {
      var dt = lastTime ? Math.min(0.05, (time - lastTime) / 1000) : 0.016;
      lastTime = time;
      var moving = false;
      arrows.forEach(function (a) {
        var target = a.rest;
        var lag = 0.12;
        if (pointer) {
          var dx = pointer.x - a.x;
          var dy = pointer.y - a.y;
          target = Math.atan2(dy, dx) * 180 / Math.PI;
          lag = 0.1 + Math.sqrt(dx * dx + dy * dy) / 1400;   // far arrows follow later
        }
        var d = turnBetween(a.angle, target);
        if (Math.abs(d) < 0.05) return;
        moving = true;
        a.angle += still ? d : d * (1 - Math.exp(-dt / lag));
        a.el.style.transform = "rotate(" + a.angle.toFixed(2) + "deg)";
      });
      frame = moving ? global.requestAnimationFrame(tick) : null;
      if (!frame) lastTime = 0;
    }

    function wake() {
      if (!frame) frame = global.requestAnimationFrame(tick);
    }

    function onMove(event) {
      if (!inControl) {
        if (Date.now() - startedAt < INTRO) return;
        takeControl();
      }
      var matrix = svg.getScreenCTM();
      if (!matrix) return;
      var point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
      pointer = { x: point.x, y: point.y };
      wake();
    }

    function onLeave() {
      pointer = null;
      if (inControl) wake();
    }

    area.addEventListener("pointermove", onMove);
    area.addEventListener("pointerleave", onLeave);
    return function stop() {
      area.removeEventListener("pointermove", onMove);
      area.removeEventListener("pointerleave", onLeave);
      if (frame) global.cancelAnimationFrame(frame);
      frame = null;
    };
  }

  function setupHeroPick(container) {
    var img = container.querySelector(".hero__fibre");
    var hero = container.querySelector(".hero");
    var buttons = container.querySelectorAll("[data-hero-pick]");
    if (!img || !hero || !buttons.length) return;
    var inline = null;         // picture 14's <svg>, while it is shown
    var asked = 0;             // which show() call a download belongs to

    function removeInline() {
      if (stopMagnet) { stopMagnet(); stopMagnet = null; }
      if (inline && inline.parentNode) inline.parentNode.removeChild(inline);
      inline = null;
      img.hidden = false;
    }

    function show(number) {
      if (!HERO_PICTURES[number]) number = "1";
      asked += 1;
      var mine = asked;
      removeInline();
      if (number === "14") {
        fetch(HERO_PICTURES[number])
          .then(function (response) { return response.text(); })
          .then(function (text) {
            if (mine !== asked) return;          // another picture was chosen meanwhile
            var doc = new DOMParser().parseFromString(text, "image/svg+xml");
            var svg = document.importNode(doc.documentElement, true);
            svg.setAttribute("class", "hero__fibre");
            svg.setAttribute("aria-hidden", "true");
            img.hidden = true;
            img.parentNode.insertBefore(svg, img.nextSibling);
            inline = svg;
            stopMagnet = startMagnet(svg, hero);
          })
          .catch(function () { img.src = HERO_PICTURES[number]; });
      } else {
        img.src = HERO_PICTURES[number];
      }
      Array.prototype.forEach.call(buttons, function (button) {
        var on = button.getAttribute("data-hero-pick") === number;
        button.setAttribute("aria-pressed", on ? "true" : "false");
      });
      try { localStorage.setItem("hero-pick", number); } catch (e) { /* private mode */ }
    }

    var saved = null;
    try { saved = localStorage.getItem("hero-pick"); } catch (e) { /* private mode */ }
    if (saved && saved !== "1") show(saved);

    Array.prototype.forEach.call(buttons, function (button) {
      button.addEventListener("click", function () {
        show(button.getAttribute("data-hero-pick"));
      });
    });
  }

  global.addEventListener("section:ready", function (event) {
    if (event.detail.route !== "home") return;

    setupHeroPick(event.detail.container);

    if (activeGallery) { activeGallery(); activeGallery = null; }
    activeGallery = startGalleryRotation(event.detail.container, event.detail.data);
  });
})(window);
