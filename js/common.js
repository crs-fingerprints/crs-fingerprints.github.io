/* CRS Fingerprints v3: shared helpers for index.html. Nothing here computes anything about weights. */
(function () {
  "use strict";
  // Paper links go to arXiv (abstract page; figure/table links open arXiv's copy at that page).
  var ARXIV = "https://arxiv.org/abs/2608.14929", PDF = "https://arxiv.org/pdf/2608.14929";
  var PAGES = { "Table 1": 1, "Table 2": 4, "Table 3": 8, "Table 4": 8, "Table 5": 8, "Table 6": 9, "Table 22": 20, "Table 23": 21, "Table 25": 22, "Table 26": 23,
    "Table 9": 15, "Table 16": 18, "Table 21": 20, "Fig. 1": 2, "Fig. 2": 6, "Fig. 6": 21, "Fig. 7": 21, "Sec. 3.2": 4, "Sec. 4.3": 9, "Eq. 8": 6,
    "App. B.3": 15, "App. D.5": 18, "App. D.7": 20, "App. D.8": 20, "App. F": 22, "Limitations": 10 };
  var VERDICT = { "related": "Related", "shared-init": "Shared initialization", "unrelated": "Not related", "inconclusive": "Inconclusive" };
  var CLIP = 2.5;

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function sup(n) { var t = { "-": "\u207B", 0: "\u2070", 1: "\u00B9", 2: "\u00B2", 3: "\u00B3", 4: "\u2074", 5: "\u2075", 6: "\u2076", 7: "\u2077", 8: "\u2078", 9: "\u2079" }; return String(n).split("").map(function (c) { return t[c]; }).join(""); }
  function fmt(x) {
    if (x == null || isNaN(x)) return "n/a";
    var a = Math.abs(x);
    if (a === 0) return "0";
    if (a >= 0.01) { var t = a >= 0.1 ? x.toFixed(3) : x.toFixed(4); return (t === "1.000" && a < 1) ? x.toFixed(4) : t; }
    var e = Math.floor(Math.log10(a)), m = x / Math.pow(10, e);
    return (m < 0 ? "\u2212" : "") + Math.abs(m).toFixed(1) + "\u00D710" + sup(e);
  }
  function refLink(label, text) { var p = PAGES[label]; return p ? '<a href="' + PDF + "#page=" + p + '" title="Open the paper on arXiv at ' + esc(label) + '" rel="noopener">' + esc(text || label) + "</a>" : esc(text || label); }
  function key(a, b) { return [a, b].sort().join("__"); }
  // Measured scores first (paper's primary exact score, then other exact, then older sketch rows);
  // the site's own sketch estimates only when nothing was measured.
  // A coordinate-matched probe result (equal width, App. B.3) outranks the plain identity-map score of the same pair.
  function rank(e) { return (e.scorer === "site-sketch-estimate" ? 16 : 0) + (e.scorer === "site-exact-matched" ? -1 : 0) + (e.primary ? 0 : 4) + (e.score_type === "exact" ? 0 : 2) + (/^CRS as/.test(e.scorer) ? 1 : 0); }
  function best(list) { return list.slice().sort(function (p, q) { return rank(p) - rank(q); })[0]; }
  function other(e, id) { return e.a === id ? e.b : e.a; }
  function compareHref(a, b) { return "index.html#compare?a=" + encodeURIComponent(a) + "&b=" + encodeURIComponent(b); }

  // rows: arrays of signed values (null = no dot). Dot area is proportional to |value|, clipped at 2.5 shared std.
  function dotMatrix(rows, opt) {
    opt = opt || {};
    var cell = opt.cell || 9, padL = opt.axis === false ? 0 : 20, n = rows.length, k = 40;
    var W = padL + k * cell, H = n * cell, rmax = cell / 2 - 0.35;
    var o = ['<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(opt.label || "Fingerprint") + '">'];
    if (padL) for (var b = 0; b < n; b += 8) o.push('<text class="dm-axis" x="' + (padL - 5) + '" y="' + (b * cell + cell * 0.8) + '" text-anchor="end">' + b + "</text>");
    for (var i = 0; i < n; i++) {
      var row = rows[i]; if (!row) continue;
      for (var j = 0; j < k; j++) {
        var v = row[j]; if (v == null || v === 0) continue;
        var r = rmax * Math.sqrt(Math.min(Math.abs(v), CLIP) / CLIP);
        if (r < 0.3) continue;
        o.push('<circle cx="' + (padL + j * cell + cell / 2).toFixed(1) + '" cy="' + (i * cell + cell / 2).toFixed(1) + '" r="' + r.toFixed(2) + '" fill="' + (v > 0 ? "var(--pos)" : "var(--neg)") + '"/>');
      }
    }
    return o.join("") + "</svg>";
  }
  function legend(shared) {
    var dots = [0.4, 1.2, 2.5].map(function (v, i) { var r = 4.6 * Math.sqrt(v / CLIP); return '<circle cx="' + (6 + i * 13) + '" cy="6" r="' + r.toFixed(2) + '" fill="var(--ink-3)"/>'; }).join("");
    return '<div class="legend">' +
      '<span><svg width="38" height="12" aria-hidden="true">' + dots + "</svg>dot size = strength of the signal</span>" +
      '<span><svg width="10" height="10" aria-hidden="true"><circle cx="5" cy="5" r="4.5" fill="var(--pos)"/></svg>positive</span>' +
      '<span><svg width="10" height="10" aria-hidden="true"><circle cx="5" cy="5" r="4.5" fill="var(--neg)"/></svg>negative</span>' +
      (shared ? "<span>shared view: a dot is kept only where both models agree on the sign, at the smaller of the two sizes</span>" : "") + "</div>";
  }

  function load() {
    // no-cache: revalidate with the server so a rebuilt catalog is picked up (a 304 when unchanged)
    return fetch("data/catalog.json", { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .catch(function () { return new Promise(function (res, rej) { var s = document.createElement("script"); s.src = "data/catalog.js"; s.onload = function () { res(window.__CRS__); }; s.onerror = rej; document.head.appendChild(s); }); })
      .then(function (D) {
        var X = { D: D, M: {}, F: {}, PAIRS: {}, BY: {} };
        D.models.forEach(function (m) { X.M[m.id] = m; X.BY[m.id] = []; });
        D.families.forEach(function (f) { X.F[f.id] = f; });
        D.edges.forEach(function (e) { var k = key(e.a, e.b); (X.PAIRS[k] = X.PAIRS[k] || []).push(e); X.BY[e.a].push(e); if (e.b !== e.a) X.BY[e.b].push(e); });
        X.nm = function (m) { if (typeof m === "string") m = X.M[m]; if (!m) return "?"; if (m.repo) { var s = m.repo.split("/").pop(); if (s.length <= 30) return s; } return m.id; };
        return X;
      });
  }

  window.CRS = { PDF: PDF, ARXIV: ARXIV, PAGES: PAGES, VERDICT: VERDICT, esc: esc, fmt: fmt, refLink: refLink, key: key, best: best, other: other,
    compareHref: compareHref, dotMatrix: dotMatrix, legend: legend, load: load };
})();
