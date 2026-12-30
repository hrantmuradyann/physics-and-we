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
        label: alt ? alt.textContent : ""
      });
      status(current.container, "none");
    }).catch(function (error) {
      current.starting = false;
      if (build === current) status(current.container, "failed");
      if (global.console) global.console.error(error);
    });
  }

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
      var button = click.target.closest ? click.target.closest("[data-playground-eye]") : null;
      if (!button) return;
      chosenView = chosenView === "top" ? "angled" : "top";
      markButtons(current.container);
      if (current.scene) current.scene.setView(chosenView);
    };
    current.container.addEventListener("click", current.onClick);
    build = current;
    markButtons(current.container);
    if (shown) startScene(current);   // a language switch while the page is on screen
  });

  global.addEventListener("view:shown", function (event) {
    if (!event.detail) return;
    shown = event.detail.route === ROUTE;
    if (shown && build) startScene(build);
  });
})(this);
