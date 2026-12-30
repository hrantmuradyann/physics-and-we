/* ============================================================================
   THE OPTICS PLAYGROUND PAGE  (sections/playground.html, ?view=playground)

   A plain script, loaded on every page like the others. It does nothing
   heavy when the router builds the page in the background
   ("section:ready"): only when the playground comes on screen
   ("view:shown") does it download js/playground/ui/scene.js, and with it
   three.js (vendor/three), once, and draw the table.

   - The eye button (data-playground-eye) switches between the top view
     and the angled one. The chosen view lives outside the build, so a
     language switch keeps it. The button names the view it goes to (for
     screen readers), and the hint under the table fits the view shown.
   - Each build (a language switch makes a new one) first destroys the last
     table, which frees its WebGL context.
   - The drawer's tiles (data-playground-part, data-id = the part's id)
     show a picture of each part, made once from its 3D model
     (makePictures) and kept for later builds. A click on a tile, or on a
     part on the table, chooses it: a card on the board shows its name and
     words (copied from the tile; its × lets it go), the tile is marked aria-pressed and
     the part is ringed on the table. The choice survives rebuilds.
   - If the 3D cannot start (no WebGL, or the files did not load), the
     page says so (data-playground-status="failed").
   ========================================================================== */

(function (global) {
  "use strict";

  var ROUTE = "playground";
  var SCENE_URL = "/js/playground/ui/scene.js";

  var chosenView = "angled";        // survives rebuilds
  var shown = false;                // the playground is the page on screen
  var build = null;                 // { container, scene, starting, buttons, onClick }
  var sceneModule = null;           // a promise of the module, made once
  var chosenPart = null;            // the part shown in the inspector; survives rebuilds
  var pictures = null;              // { id: data URL }, made once
  var PICTURE_SIZE = 160;

  function reducedMotion() {
    return !!(global.matchMedia && global.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  function each(root, selector, action) {
    Array.prototype.forEach.call(root.querySelectorAll(selector), action);
  }

  function status(container, which) {
    each(container, "[data-playground-status]", function (element) {
      element.hidden = element.getAttribute("data-playground-status") !== which;
    });
  }

  function markButtons(container) {
    var other = chosenView === "top" ? "angled" : "top";
    each(container, "[data-playground-eye]", function (button) {
      button.setAttribute("data-view", chosenView);
    });
    each(container, "[data-playground-eye-name]", function (name) {
      name.hidden = name.getAttribute("data-playground-eye-name") !== other;
      if (!name.hidden && name.parentNode) name.parentNode.setAttribute("title", name.textContent);
    });
    each(container, "[data-playground-hint]", function (hint) {
      hint.hidden = hint.getAttribute("data-playground-hint") !== chosenView;
    });
  }

  function tileFor(container, id) {
    var found = null;
    each(container, "[data-playground-part]", function (tile) {
      if (tile.getAttribute("data-id") === id) found = tile;
    });
    return found;
  }

  function showPictures(container) {
    if (!pictures) return;
    each(container, "[data-playground-part]", function (tile) {
      var picture = tile.querySelector("[data-playground-picture]");
      var url = pictures[tile.getAttribute("data-id")];
      if (!picture || !url) return;
      picture.src = url;
      picture.hidden = false;
    });
  }

  // Fill the board's card from the chosen tile (or hide it).
  function showChosen(current) {
    var container = current.container;
    var tile = chosenPart ? tileFor(container, chosenPart) : null;
    if (!tile) chosenPart = null;
    each(container, "[data-playground-part]", function (other) {
      other.setAttribute("aria-pressed", other === tile ? "true" : "false");
    });
    each(container, "[data-playground-inspect]", function (box) { box.hidden = !tile; });
    if (tile) {
      var name = tile.querySelector(".playground-part__name");
      var text = tile.querySelector("[data-playground-part-text]");
      each(container, "[data-playground-inspect-name]", function (el) { el.textContent = name ? name.textContent : ""; });
      each(container, "[data-playground-inspect-text]", function (el) { el.textContent = text ? text.textContent : ""; });
    }
    if (current.scene) current.scene.select(chosenPart);
  }

  function choose(current, id) {
    chosenPart = chosenPart === id ? null : id;     // a second click puts it back
    showChosen(current);
  }

  function loadModule() {
    if (!sceneModule) {
      sceneModule = import(SCENE_URL).catch(function (error) {
        sceneModule = null;           // the next visit tries again
        throw error;
      });
    }
    return sceneModule;
  }

  function startScene(current) {
    if (current.scene || current.starting) return;
    var host = current.container.querySelector("[data-playground-canvas]");
    if (!host) return;                // the layout did not load: nothing to draw into
    current.starting = true;
    status(current.container, "loading");
    loadModule().then(function (module) {
      current.starting = false;
      if (build !== current) return;  // rebuilt while loading: the new build starts its own
      var alt = current.container.querySelector("[data-playground-alt]");
      current.scene = module.createScene({
        host: host,
        view: chosenView,
        reducedMotion: reducedMotion(),
        label: alt ? alt.textContent : "",
        onPick: function (id) {
          if (build === current && id) choose(current, id);
        }
      });
      status(current.container, "none");
      if (!pictures) {
        var ids = [];
        each(current.container, "[data-playground-part]", function (tile) {
          ids.push(tile.getAttribute("data-id"));
        });
        try {
          pictures = module.makePictures(ids, PICTURE_SIZE);
        } catch (error) {
          if (global.console) global.console.error(error);   // the names stay
        }
      }
      showPictures(current.container);
      showChosen(current);
    }).catch(function (error) {
      current.starting = false;
      if (build === current) status(current.container, "failed");
      if (global.console) global.console.error(error);
    });
  }

  // The board is pinned below the site's header as the page scrolls: the
  // header's height (two or three rows, by language and width) is handed to
  // css/playground.css as --playground-top.
  function pinBelowHeader(container) {
    var header = document.getElementById("site-header");
    var height = header ? header.getBoundingClientRect().height : 0;
    var sticky = header && global.getComputedStyle && global.getComputedStyle(header).position === "sticky";
    container.style.setProperty("--playground-top", (sticky ? height : 0) + "px");
  }

  function onResize() {
    if (build) pinBelowHeader(build.container);
  }
  global.addEventListener("resize", onResize);

  function teardown() {
    if (!build) return;
    if (build.scene) build.scene.destroy();
    build.container.removeEventListener("click", build.onClick);
    build = null;
  }

  global.addEventListener("section:ready", function (event) {
    if (!event.detail || event.detail.route !== ROUTE) return;
    teardown();
    var current = { container: event.detail.container, scene: null, starting: false };
    current.onClick = function (click) {
      var tile = click.target.closest ? click.target.closest("[data-playground-part]") : null;
      if (tile) {
        choose(current, tile.getAttribute("data-id"));
        return;
      }
      if (click.target.closest && click.target.closest("[data-playground-inspect-close]")) {
        chosenPart = null;
        showChosen(current);
        return;
      }
      var button = click.target.closest ? click.target.closest("[data-playground-eye]") : null;
      if (!button) return;
      chosenView = chosenView === "top" ? "angled" : "top";
      markButtons(current.container);
      if (current.scene) current.scene.setView(chosenView);
    };
    current.container.addEventListener("click", current.onClick);
    build = current;
    markButtons(current.container);
    showPictures(current.container);
    showChosen(current);
    if (shown) {
      pinBelowHeader(current.container);
      startScene(current);
    }   // a language switch while the page is on screen
  });

  global.addEventListener("view:shown", function (event) {
    if (!event.detail) return;
    shown = event.detail.route === ROUTE;
    if (shown && build) {
      pinBelowHeader(build.container);
      startScene(build);
    }
  });
})(this);
