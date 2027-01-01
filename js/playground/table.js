/* ============================================================================
   THE PLAYGROUND'S TABLE AS DATA: kept, sent as a link, undone and redone.

   A plain script with no page and no drawing in it, loaded before page.js,
   which uses it (and tests/playground/table.test.js does too). One global,
   PlaygroundTable:

     createHistory(most)   the Undo and Redo lists
     create(page)          reads and writes tables; `page` is what page.js
                           knows of the parts: { engine, controls, isNote(kind),
                           pageFor(kind), maxParts, noteLength }
       .check(saved)       { setupId, table } from outside (localStorage, a
                           link), made safe: the same with only known things
                           in it, or null if it is no table
       .write(table, setupId, boxOf)   the table as a link's text
       .read(text)         { setupId, table } from a link's text, or null

   A LINK'S TEXT is "1." (the format's version) and then, in base64 with
   letters an address can hold (base64url), this JSON:
     [setup's id or 0, [part, part, …]]
     part = [kind, x, y, angle, settings, page, box]   mm and degrees
   Settings and page values are only those that differ from the part's
   defaults, by name; the box ([x, y, angle]) only if it does not stand
   where a new part's box would; empty ends of a part are left off. So a new
   part or setting works in a link without a change here. Ids are not in it:
   the parts get new ones.

   EVERYTHING READ HERE IS UNTRUSTED. A link can be made by anyone. Only
   names we know are looked up, never the names in the data; numbers must be
   finite; places on the table; and the engine must take every setting and
   trace the table. A note's text is only text: it is painted on a canvas
   and put in a text box, never used as HTML.
   ========================================================================== */
(function (root) {
  "use strict";

  var VERSION = "1";
  var DEG = Math.PI / 180;
  // More than 40 notes full of the longest letters need; anything longer
  // is not one of our links and is not even decoded.
  var MOST_LETTERS = 40000;

  // ----- Undo and Redo -----

  // Each list holds tables as page.js keeps them. `add`: a placing was
  // made, the table before it goes on the Undo list. `changed`: a setting
  // was changed, which is no step to undo, but there is nothing to redo
  // any more. `undo` and `redo` take the table as it is now and give the
  // one to go to, or null.
  function createHistory(most) {
    var before = [];
    var after = [];
    return {
      add: function (state) {
        before.push(state);
        if (before.length > most) before.shift();
        after = [];
      },
      changed: function () { after = []; },
      undo: function (now) {
        if (!before.length) return null;
        after.push(now);
        return before.pop();
      },
      redo: function (now) {
        if (!after.length) return null;
        before.push(now);
        return after.pop();
      },
      canUndo: function () { return before.length > 0; },
      canRedo: function () { return after.length > 0; }
    };
  }

  // ----- Letters an address can hold -----

  function encode(text) {
    var letters = "";
    new root.TextEncoder().encode(text).forEach(function (byte) { letters += String.fromCharCode(byte); });
    return root.btoa(letters).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  // Throws on letters that are no base64 or no UTF-8 (a link cut short).
  function decode(text) {
    var letters = root.atob(text.replace(/-/g, "+").replace(/_/g, "/"));
    var bytes = new Uint8Array(letters.length);
    for (var i = 0; i < letters.length; i++) bytes[i] = letters.charCodeAt(i);
    return new root.TextDecoder("utf-8", { fatal: true }).decode(bytes);
  }

  function isNumber(value) {
    return typeof value === "number" && isFinite(value);
  }

  // A value of the data's own, never one every object has (constructor, …).
  function own(object, key) {
    return object && typeof object === "object" && Object.prototype.hasOwnProperty.call(object, key) ? object[key] : undefined;
  }

  function create(page) {
    var E = page.engine;

    // ----- Making a table safe -----

    // May a page value (the camera's exposure, a note's size) be this? Of
    // its default's type, and what the card's control could have set.
    function allowed(kind, key, value, usual) {
      if (typeof value !== typeof usual) return false;
      var control = (page.controls[kind] || []).filter(function (one) { return one.page && one.key === key; })[0];
      if (!control) return true;
      if (control.values) return control.values.indexOf(value) !== -1;
      if (control.type === "range") return isNumber(value) && value >= control.min && value <= control.max;
      return true;
    }

    // The ready setups' notes have their words in data/playground.json.
    function isSetupNote(name) {
      return E.setups.LIST.some(function (setup) {
        return (setup.notes || []).some(function (note) { return note.id === name; });
      });
    }

    function checkPlace(place, margin) {
      var bounds = E.setups.LIGHT_BOUNDS;
      var x = own(place, "x");
      var y = own(place, "y");
      var angle = own(place, "angle");
      if (!isNumber(x) || !isNumber(y) || !isNumber(angle)) return null;
      if (x < bounds.xMin - margin || x > bounds.xMax + margin || y < bounds.yMin - margin || y > bounds.yMax + margin) return null;
      return { x: x, y: y, angle: angle };
    }

    function checkPart(one) {
      var id = own(one, "id");
      var kind = own(one, "kind");
      var place = checkPlace(one, 0);
      if (typeof id !== "string" || !id || typeof kind !== "string" || !place) return null;
      if (!page.isNote(kind) && E.parts.KINDS.indexOf(kind) === -1) return null;
      // Settings the part does not have (an older visit's) are left out; one
      // of the wrong type is refused here (the engine takes "0.1" for 0.1),
      // one out of its range by the engine (check).
      var settings = Object.assign({}, E.parts.DEFAULTS[kind] || {});
      var wrong = Object.keys(settings).some(function (key) {
        var value = own(own(one, "settings"), key);
        if (value === undefined) return false;
        if (typeof value !== typeof settings[key] || (typeof value === "number" && !isNumber(value))) return true;
        settings[key] = value;
        return false;
      });
      if (wrong) return null;
      var kept = page.pageFor(kind);
      Object.keys(kept).forEach(function (key) {
        var value = own(own(one, "page"), key);
        if (allowed(kind, key, value, kept[key])) kept[key] = value;
      });
      if (page.isNote(kind)) {
        kept.text = kept.text.slice(0, page.noteLength);
        if (!isSetupNote(kept.words)) kept.words = "";
      }
      // A box's place that is none: page.js puts the box beside its part.
      // It may hang over the table's edge a little.
      var box = checkPlace(own(one, "box"), 1) || undefined;
      return { id: id, kind: kind, x: place.x, y: place.y, angle: place.angle, settings: settings, page: kept, box: box };
    }

    function check(saved) {
      var list = own(saved, "table");
      if (!Array.isArray(list) || list.length > page.maxParts) return null;
      var table = list.map(checkPart);
      if (table.indexOf(null) !== -1) return null;
      var ids = table.map(function (part) { return part.id; });
      if (ids.some(function (id, i) { return ids.indexOf(id) !== i; })) return null;
      try {
        E.trace.run({
          parts: table.filter(function (part) { return !page.isNote(part.kind); }).map(function (part) {
            return { id: part.id, kind: part.kind, x: part.x, y: part.y, angle: part.angle, settings: part.settings };
          }),
          bounds: E.setups.LIGHT_BOUNDS
        });
      } catch (error) {
        return null;
      }
      var setup = E.setups.byId(own(saved, "setupId"));
      return { setupId: setup ? setup.id : null, table: table };
    }

    // ----- A table as a link's text -----

    // mm to a millionth (a nanometre, far less than a wavelength) and
    // degrees to ten millionths. Settings are not rounded: some must be
    // exactly one of the engine's.
    function placeOut(place) {
      return [Number((place.x * 1000).toFixed(6)), Number((place.y * 1000).toFixed(6)), Number((place.angle / DEG).toFixed(7))];
    }

    function placeIn(list) {
      return Array.isArray(list) ? { x: list[0] / 1000, y: list[1] / 1000, angle: list[2] * DEG } : undefined;
    }

    // The values that are not the usual ones; 0 if there are none.
    function unusual(values, usual) {
      var found = {};
      Object.keys(usual).forEach(function (key) {
        if (values[key] === undefined || values[key] === usual[key]) return;
        found[key] = values[key];
      });
      return Object.keys(found).length ? found : 0;
    }

    function write(table, setupId, boxOf) {
      var parts = table.map(function (part) {
        var box = part.box ? placeOut(part.box) : 0;
        var usualBox = box && boxOf ? boxOf(part) : null;
        if (usualBox && JSON.stringify(placeOut(usualBox)) === JSON.stringify(box)) box = 0;
        var out = [part.kind].concat(placeOut(part), [
          unusual(part.settings || {}, E.parts.DEFAULTS[part.kind] || {}),
          unusual(part.page || {}, page.pageFor(part.kind)),
          box
        ]);
        while (out[out.length - 1] === 0 && out.length > 4) out.pop();
        return out;
      });
      return VERSION + "." + encode(JSON.stringify([setupId || 0, parts]));
    }

    function read(text) {
      if (typeof text !== "string" || text.length > MOST_LETTERS) return null;
      if (text.slice(0, 2) !== VERSION + ".") return null;
      var data;
      try {
        data = JSON.parse(decode(text.slice(2)));
      } catch (error) {
        return null;
      }
      if (!Array.isArray(data) || !Array.isArray(data[1]) || data[1].length > page.maxParts) return null;
      var table = data[1].map(function (one, i) {
        if (!Array.isArray(one) || !isNumber(one[1]) || !isNumber(one[2]) || !isNumber(one[3])) return null;
        return Object.assign({ id: "part" + (i + 1), kind: one[0], settings: one[4], page: one[5], box: placeIn(one[6]) }, placeIn(one.slice(1, 4)));
      });
      return check({ setupId: data[0], table: table });
    }

    return { check: check, write: write, read: read };
  }

  root.PlaygroundTable = Object.freeze({ MOST_LETTERS: MOST_LETTERS, createHistory: createHistory, create: create });
})(this);
