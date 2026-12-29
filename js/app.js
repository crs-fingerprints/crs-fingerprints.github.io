/* CRS Fingerprints v3: main page. Reads data/catalog.json via common.js. Computes nothing about weights:
   every score shown is either measured (from the paper's result files) or a precomputed sketch estimate. */
(function () {
  "use strict";
  var C = window.CRS, esc = C.esc, fmt = C.fmt, key = C.key, best = C.best, other = C.other, VERDICT = C.VERDICT;
  var X, M, PAIRS, BY, nm, MODELS;
  var DEFAULT = ["mistral-7b", "solar-10.7b"], DEFAULT_WEB = "llama2-7b";
  var EST = "site-sketch-estimate";
  function isEst(e) { return e.scorer === EST; }
  function isSite(e) { return e.scorer === "site-exact" || e.scorer === "site-exact-matched"; }
  function isMatched(e) { return e.scorer === "site-exact-matched"; }
  function relKind(v) { return v === "related" || v === "shared-init"; }

  /* ---------------------------------------------------------- fingerprints */
  function shared(ra, rb) {
    return ra.map(function (row, i) {
      var r2 = rb[i]; if (!row || !r2) return null;
      return row.map(function (a, j) { var b = r2[j]; return (a !== 0 && b !== 0 && (a > 0) === (b > 0)) ? (a > 0 ? 1 : -1) * Math.min(Math.abs(a), Math.abs(b)) : null; });
    });
  }
  // Same depth: rows align by index. Different depth: through a stored block map (measured or estimated).
  // Sketch coordinates only correspond between models of the same width d (the hash depends on d).
  function align(A, B) {
    if (A.d !== B.d) return null;
    var sa = A.sketch_sample.rows, sb = B.sketch_sample.rows;
    if (sa.length === sb.length) return { a: sa, b: sb };
    var withMap = (PAIRS[key(A.id, B.id)] || []).filter(function (e) { return e.block_map; }).sort(function (p, q) { return isEst(p) - isEst(q); })[0];
    if (!withMap) return null;
    var ref = M[withMap.a], sus = M[withMap.b], map = withMap.block_map;
    var refRows = ref.sketch_sample.rows, susRows = sus.sketch_sample.rows;
    var mapped = refRows.map(function (_, j) { var i = map.indexOf(j); return i < 0 ? null : susRows[i]; });
    return A.id === ref.id ? { a: refRows, b: mapped } : { a: mapped, b: refRows };
  }
  function fig(rows, title, label) {
    return '<figure class="dm">' + C.dotMatrix(rows, { label: label, cell: 8 }) + "<figcaption><b>" + esc(title) + "</b></figcaption></figure>";
  }

  /* --------------------------------------------------------------- compare */
  function caveat(e) {
    if (isEst(e)) return "Sketch estimate from the two published fingerprints, outside the paper.";
    if (isMatched(e)) return "Computed for this site with the coordinate-matching step (" + C.refLink("App. B.3") + ") applied although both models have the same width: compared coordinate for coordinate, the pair scores " + esc(fmt(e.identity_score)) + ", because the residual coordinates were reordered. Not reported in the paper.";
    if (isSite(e)) return "Exact CRS score computed for this site with the paper\u2019s method" + (e.map === "identity" ? "" : " and width map (App. F)") + "; not reported in the paper.";
    var src = String(e.source || "");
    if (/^training-leaves-traces\/paper\//.test(src)) return "Value from the paper\u2019s text.";
    if (e.note && /Earlier run/.test(e.note)) return "From an earlier run; not reported in the paper.";
    if (/^CRS as/.test(e.scorer)) return "Scored on a copy with shuffled hidden units, which CRS ignores (" + C.refLink("Table 6") + ").";
    var t = src.match(/Table \d+/);
    return t ? "Reported in the paper, " + C.refLink(t[0]) + "." : "";
  }
  function context(e) {
    var n = e.n_null, t = fmt(e.null_max);
    if (isSite(e)) {
      if (e.verdict === "related") return "Above the strongest of " + n + " scores from independently trained models reshaped like this pair (\u03C4\u00A0=\u00A0" + t + ").";
      if (e.verdict === "inconclusive") return "Far above the independent models (\u03C4\u00A0=\u00A0" + t + "), but below 0.05, weaker than any relative confirmed in the paper (0.072). Too weak to call either way without more evidence.";
      return "Within the range of " + n + " scores from independently trained models reshaped like this pair (\u03C4\u00A0=\u00A0" + t + ").";
    }
    if (isEst(e)) {
      var d = M[e.a].d;
      if (e.verdict === "inconclusive") return "Above every independently trained model of width " + d + " in our data (\u03C4\u00A0=\u00A0" + t + "), but below 0.05, weaker than any relative confirmed in the paper (0.072). It needs an exact score before anything can be said.";
      return (e.verdict === "related" ? "Above" : "Not above") + " the threshold \u03C4 = " + t + ": the strongest of " + n + " independently trained models of width " + d + ", and the sketch\u2019s own noise.";
    }
    var base = e.detected === true ? "Above the strongest of " + n + " independently trained models compared with " + nm(e.a) + " (\u03C4\u00A0=\u00A0" + t + ")." :
      e.detected === false ? "Within the range of " + n + " independently trained models compared with " + nm(e.a) + " (\u03C4\u00A0=\u00A0" + t + ")." :
      "No independent-model baseline was run for this pair; the label follows release metadata.";
    if (e.verdict === "shared-init") base += " The two started from the same initial weights and were trained separately, which counts as related.";
    return base;
  }
  function whyMissing(A, B) {
    if (archOf(A) !== archOf(B)) return { title: "Not comparable.", text: nm(A) + " is " + (ARCH_NAME[archOf(A)] || A.family) + " and " + nm(B) + " is " + (ARCH_NAME[archOf(B)] || B.family) + ". CRS compares checkpoints of compatible residual architectures (the paper\u2019s Table 1), so this pair has no CRS score." };
    if (!A.sketch_sample || !B.sketch_sample) {
      var missing = [A, B].filter(function (m) { return !m.sketch_sample; }).map(nm);
      return { title: "Fingerprint pending.", text: missing.join(" and ") + (missing.length > 1 ? " have" : " has") + " not been fingerprinted yet; the pair is scored once " + (missing.length > 1 ? "they are" : "it is") + "." };
    }
    if (A.d !== B.d) return { title: "Width map pending.", text: "The two models have different residual widths (d = " + A.d + " vs " + B.d + "). Their score needs the paper\u2019s width map (App. F), which runs on the full weights; it is queued for the next run." };
    return { title: "No baseline yet.", text: "No independently trained model of width " + A.d + " is in our data yet, so there is no threshold to call this pair." };
  }
  function renderCompare(mode) {
    var a = document.getElementById("selA").value, b = document.getElementById("selB").value;
    var out = document.getElementById("result");
    if (mode === "user" && history.replaceState) history.replaceState(null, "", "#compare?a=" + encodeURIComponent(a) + "&b=" + encodeURIComponent(b));
    var A = M[a], B = M[b], html = "";
    if (a === b) { out.innerHTML = '<p class="not-measured">Same model.</p><p class="context">A model compared with itself scores 1 by construction. That is not a measurement.</p>'; return; }
    var list = PAIRS[key(a, b)];
    if (!list) {
      var w = whyMissing(A, B);
      html = '<p class="not-measured">' + esc(w.title) + '</p><p class="context">' + esc(w.text) + "</p>";
    } else {
      var e = best(list);
      html = '<div class="verdict"><span class="score num">' + esc(fmt(e.score)) + '</span><span class="label ' + e.verdict + '">' + VERDICT[e.verdict] + (isEst(e) ? ' <span class="est">sketch estimate</span>' : isMatched(e) ? ' <span class="est">coordinate-matched</span>' : isSite(e) ? ' <span class="est">computed for this site</span>' : "") + "</span></div>" +
        '<p class="context">' + esc(context(e)) + "</p>" + (caveat(e) ? '<p class="caveat">' + caveat(e) + "</p>" : "");
    }
    if (list && isMatched(best(list))) {
      html += '<p class="caveat" style="margin-top:24px">The pictures are not shown: the two models\u2019 coordinates only line up after matching, so laying the fingerprints over each other cell by cell would be misleading.</p>';
    } else if (A.sketch_sample && B.sketch_sample) {
      var al = align(A, B);
      if (al) {
        html += '<div class="trio">' +
          fig(al.a, nm(A), "Fingerprint of " + nm(A)) + '<div class="op" aria-hidden="true">vs</div>' +
          fig(al.b, nm(B), "Fingerprint of " + nm(B)) + '<div class="op" aria-hidden="true">=</div>' +
          fig(shared(al.a, al.b), "What they share", "Cells where both fingerprints agree in sign") + "</div>" + C.legend(true);
      } else if (A.d !== B.d && list) {
        html += '<p class="caveat" style="margin-top:24px">The pictures are not shown: the two models have different widths, so their fingerprints cannot be laid over each other.</p>';
      }
    }
    out.innerHTML = html;
  }
  /* ------------------------------------------------------- family lines */
  // A "family" on the site is a model line, not a catalog family id: Pythia re-seeds are Pythia,
  // v2 releases belong to their v1 line, LLaMA-2 13B is LLaMA-2, and Qwen1.5/Qwen2.5 are one Qwen line.
  function modelLine(f) { return f.replace(/-seed\d+$/, "").replace(/-v2$/, "").replace(/-13b$/, "").replace(/^baichuan2/, "baichuan").replace(/^qwen[\d.]+$/, "qwen"); }
  var LINE_NAME = { "llama2": "LLaMA-2", "llama3.1": "Llama-3.1", "mistral": "Mistral", "qwen": "Qwen", "pythia-160m": "Pythia-160M", "openllama-7b": "OpenLLaMA",
    "amber": "LLM360 Amber", "baichuan-7b": "Baichuan", "internlm-7b": "InternLM", "yi-6b": "Yi", "tinyllama": "TinyLlama",
    "olmo3": "OLMo-3", "granite": "IBM Granite", "falcon3": "Falcon3", "deepseek": "DeepSeek", "smollm": "SmolLM", "minicpm5": "MiniCPM5" };
  var LINES, LINE_OF;  // LINES: [{id, name, models: [ids]}] in catalog order
  function buildLines() {
    var byId = {}; LINES = []; LINE_OF = {};
    X.D.families.forEach(function (f) {
      var lid = modelLine(f.id), ms = MODELS.filter(function (m) { return m.family === f.id; });
      if (!ms.length) return;
      if (!byId[lid]) { byId[lid] = { id: lid, name: LINE_NAME[lid] || f.name, models: [] }; LINES.push(byId[lid]); }
      ms.forEach(function (m) { byId[lid].models.push(m.id); LINE_OF[m.id] = lid; });
    });
  }
  function lineById(id) { return LINES.filter(function (l) { return l.id === id; })[0]; }
  // Families grouped by architecture: CRS only compares models within one group.
  var ARCH_GROUP = { llama: "LLaMA-style (SwiGLU, RMSNorm)", neox: "GPT-NeoX (Pythia)" };
  // `allow` (optional): only these model ids are offered; families with none of them are left out.
  function allowed(l, allow) { return allow ? l.models.filter(function (id) { return allow[id]; }) : l.models; }
  function fillFamily(sel, lid, allow) {
    sel.innerHTML = ["llama", "neox"].map(function (g) {
      var ls = LINES.filter(function (l) { return COMP[l.models[0]] === g && allowed(l, allow).length; });
      return ls.length ? '<optgroup label="' + esc(ARCH_GROUP[g]) + '">' + ls.map(function (l) { return '<option value="' + esc(l.id) + '"' + (l.id === lid ? " selected" : "") + ">" + esc(l.name) + " (" + allowed(l, allow).length + ")</option>"; }).join("") + "</optgroup>" : "";
    }).join("");
  }
  function fillModels(sel, lid, val, allow) {
    sel.innerHTML = allowed(lineById(lid), allow).map(function (id) { return '<option value="' + esc(id) + '"' + (id === val ? " selected" : "") + ">" + esc(nm(id)) + "</option>"; }).join("");
  }
  // Put model id into a (family, model) select pair.
  function pick(famId, selId, id, allow) { var lid = LINE_OF[id]; fillFamily(document.getElementById(famId), lid, allow); fillModels(document.getElementById(selId), lid, id, allow); }
  // Family changed: keep the model if it is in the family, otherwise take the family's first model.
  function famChanged(famId, selId, avoid, allow) {
    var lid = document.getElementById(famId).value, ms = allowed(lineById(lid), allow);
    var first = ms.filter(function (id) { return id !== avoid; })[0] || ms[0];
    fillModels(document.getElementById(selId), lid, first, allow);
  }
  // Compare offers only combinations that have a score: Model A is any model with at least one
  // scored partner, Model B any model scored against A. If B has no score with A, B moves to a
  // scored partner, first from B's family, then from A's family, then the first one in the list.
  var HAS_PAIR = null;
  function partnersOf(a) { var o = {}; MODELS.forEach(function (m) { if (m.id !== a && PAIRS[key(a, m.id)]) o[m.id] = 1; }); return o; }
  function setPair(a, b) {
    if (!HAS_PAIR) { HAS_PAIR = {}; MODELS.forEach(function (m) { if (Object.keys(partnersOf(m.id)).length) HAS_PAIR[m.id] = 1; }); }
    if (!HAS_PAIR[a]) a = DEFAULT[0];
    var ok = partnersOf(a);
    if (!ok[b]) {
      var from = function (lid) { return lid ? (lineById(lid).models.filter(function (id) { return ok[id]; })[0]) : null; };
      b = from(LINE_OF[b]) || from(LINE_OF[a]) || MODELS.map(function (m) { return m.id; }).filter(function (id) { return ok[id]; })[0];
    }
    pick("famA", "selA", a, HAS_PAIR); pick("famB", "selB", b, ok);
  }
  function hashPair() {
    var m = location.hash.match(/^#compare\?a=([^&]+)&b=([^&]+)/);
    if (!m) return null;
    var a = decodeURIComponent(m[1]), b = decodeURIComponent(m[2]);
    return M[a] && M[b] ? [a, b] : null;
  }
  function hashAtlas() { var m = location.hash.match(/^#(?:atlas|web)\?m=([^&]+)/); var id = m && decodeURIComponent(m[1]); return id && M[id] ? id : null; }

  /* ------------------------------------------------------------ the atlas */
  // One table per selected model: every model of the same residual architecture, with its score.
  // Related rows get a coloured bar; everything else is dull.
  // Architecture class = connected component of the scored-pair graph: every compatible pair has a score,
  // so two models are comparable exactly when a chain of scores links them. (Catalog arch strings are
  // incomplete: Qwen1.5 has none and TinyLlama says "LLaMA-style", so they cannot be used for this.)
  var COMP = null;
  function buildComp() {
    var par = {};
    function find(x) { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; }
    MODELS.forEach(function (m) { par[m.id] = m.id; });
    X.D.edges.forEach(function (e) { if (!isEst(e) && par[e.a] !== undefined && par[e.b] !== undefined) par[find(e.a)] = find(e.b); });
    var neox = {}; COMP = {};
    MODELS.forEach(function (m) { var f = X.F[m.family]; if (f && /NeoX/i.test(f.arch || "")) neox[find(m.id)] = 1; });
    MODELS.forEach(function (m) { var r = find(m.id); COMP[m.id] = neox[r] ? "neox" : "llama"; });
  }
  function archOf(m) { if (typeof m === "string") m = M[m]; return COMP[m.id]; }
  var ARCH_NAME = { llama: "LLaMA-style (SwiGLU MLP, RMSNorm)", neox: "GPT-NeoX (GELU MLP, LayerNorm)" };
  // Linear 0..1: a not-related score (around 0.001) shows as an empty bar, a related one as a long coloured bar.
  function barPct(s) { return s == null || s <= 0 ? 0 : Math.min(100, s * 100); }
  function rowsFor(c) {
    var mc = M[c], arch = archOf(mc), rows = [];
    MODELS.forEach(function (m) {
      if (m.id === c || archOf(m) !== arch) return;
      var list = PAIRS[key(c, m.id)];
      if (list) { var e = best(list); rows.push({ id: m.id, e: e, kind: relKind(e.verdict) ? (e.verdict === "shared-init" ? "shared-init" : "related") : e.verdict }); }
      else rows.push({ id: m.id, e: null, kind: "pending", why: !mc.sketch_sample || !m.sketch_sample ? "fingerprint pending" : mc.d !== m.d ? "width map pending (d = " + mc.d + " vs " + m.d + ")" : "no independent baseline at this width" });
    });
    var order = { "related": 0, "shared-init": 0, "inconclusive": 1, "unrelated": 2, "pending": 3 };
    rows.sort(function (p, q) { return order[p.kind] - order[q.kind] || ((q.e ? q.e.score : -9) - (p.e ? p.e.score : -9)) || (nm(p.id) < nm(q.id) ? -1 : 1); });
    return rows;
  }
  function declaredTag(c, o) {
    var mc = M[c], mo = M[o];
    if (mc.declared_base && mo.repo === mc.declared_base) return '<span class="tag">declared base</span>';
    if (mo.declared_base && mc.repo === mo.declared_base) return '<span class="tag">declares this as base</span>';
    return "";
  }
  function traceChart(m) {
    var tc = m.trace_conc;
    if (!tc) return '<h4 class="tc-h">Trace concentration of ' + esc(nm(m)) + '</h4><p class="tc-empty faint small">Per-block trace concentration for ' + esc(nm(m)) + " is not available yet.</p>";
    var mx = Math.max.apply(null, tc), Wd = 600, Ht = 90, bw = Wd / tc.length;
    return '<h4 class="tc-h">Trace concentration of ' + esc(nm(m)) + ", per block (" + tc.length + ')</h4><figure class="tc"><svg viewBox="0 -16 ' + Wd + " " + (Ht + 34) + '" role="img" aria-label="Trace concentration for each of ' + tc.length + ' blocks, from ' + fmt(Math.min.apply(null, tc)) + " to " + fmt(mx) + '">' +
      tc.map(function (v, i) { var h = v / mx * Ht; return '<rect x="' + (i * bw + 1).toFixed(1) + '" y="' + (Ht - h).toFixed(1) + '" width="' + Math.max(1, bw - 2).toFixed(1) + '" height="' + h.toFixed(1) + '" rx="1.5"><title>block ' + i + ": " + v + "</title></rect>"; }).join("") +
      '<text x="' + Wd + '" y="-5" text-anchor="end">max ' + esc(fmt(mx)) + "</text>" +
      '<text x="0" y="' + (Ht + 14) + '">block 0</text><text x="' + Wd + '" y="' + (Ht + 14) + '" text-anchor="end">block ' + (tc.length - 1) + "</text></svg>" +
      "<figcaption>Trace concentration per block, |tr M| / (\u2016M\u2016<sub>F</sub>\u221Ad): how strongly each block\u2019s branch product lines up with the identity. Training raises it in every residual model, related or not, so CRS uses it only to weight blocks, never as the signature.</figcaption></figure>";
  }
  /* the web: the centre model in the middle, every same-architecture model on its own spoke,
     distance from the centre = 1 - CRS score (linear), so relatives sit close and strangers on the rim. */
  var WEB_UID = 0;
  var WS = 1040, WC = WS / 2, WR0 = 92, WR1 = 310;
  function wrad(s) { return WR0 + (WR1 - WR0) * (1 - Math.max(0, Math.min(1, s || 0))); }
  function f1(v) { return v.toFixed(1); }
  function webSVG(c, R, mini) {
    var lid = LINE_OF[c], li = LINES.map(function (l) { return l.id; }), start = li.indexOf(lid);
    var lineRank = function (id) { return (li.indexOf(LINE_OF[id]) - start + li.length) % li.length; };
    var catIdx = {}; X.D.models.forEach(function (m, i) { catIdx[m.id] = i; });
    // Reading order, clockwise from 12 o'clock: the centre's own family first, then the other
    // families from most to least related (by their strongest score to the centre), and inside
    // each family the closest model first, so a family's arc curves smoothly in toward the hub.
    var scored = R.filter(function (r) { return r.e; });
    var famBest = {};
    // only real links count: a family with no related, shared-init or inconclusive model keeps the
    // fixed catalog order (its best score is noise around 0.001 and would reshuffle per centre)
    scored.forEach(function (r) { if (r.kind === "unrelated") return; var f = LINE_OF[r.id]; famBest[f] = Math.max(famBest[f] == null ? -1 : famBest[f], r.e.score); });
    var famKey = function (id) { var f = LINE_OF[id]; return f === lid ? Infinity : famBest[f] == null ? -1 : famBest[f]; };
    var nodes = scored.slice().sort(function (p, q) {
      return (famKey(q.id) - famKey(p.id)) || (lineRank(p.id) - lineRank(q.id)) || (q.e.score - p.e.score) || (catIdx[p.id] - catIdx[q.id]);
    });
    var n = nodes.length, o = [], N = n + 3, step = 2 * Math.PI / N;
    // Angles: the three thread slots around 12 o'clock stay empty for the scale labels. The rest
    // of the circle is shared out by need: a label at radius r needs about 17/r radians, so models
    // close to the hub (strong relatives) get wide spokes and the many on the rim share the rest.
    // Distances are untouched; only the angular spacing adapts.
    var need = nodes.map(function (r) { return 17 / wrad(r.e.score); });
    // the empty gap at the top is at least 0.6 rad (34 deg) wide, so the "score 1" label just
    // above the hub never touches the first spoke's label, however many models there are
    var gap = Math.max(3 * step, 0.6);
    var avail = 2 * Math.PI - gap, tot = need.reduce(function (s, x) { return s + x; }, 0);
    var wid = tot < avail ? need.map(function (x) { return x + (avail - tot) / n; }) : need.map(function (x) { return x * avail / tot; });
    var A = [], cur = -Math.PI / 2 + gap / 2;
    wid.forEach(function (x) { A.push(cur + x / 2); cur += x; });
    function ang(i) { return A[i]; }
    var SLOTS = A.concat([-Math.PI / 2 - gap / 3 + 2 * Math.PI, -Math.PI / 2 + 2 * Math.PI, -Math.PI / 2 + gap / 3]).sort(function (p, q) { return p - q; });
    function P(r, a) { return [WC + r * Math.cos(a), WC + r * Math.sin(a)]; }
    // one silk strand at radius r: from thread to thread, sagging slightly toward the hub
    function silk(r, sag) {
      var d = "", M = SLOTS.length;
      for (var j = 0; j <= M; j++) {
        var a1 = SLOTS[j % M] + (j === M ? 2 * Math.PI : 0), p = P(r, a1);
        if (!j) { d += "M" + f1(p[0]) + " " + f1(p[1]); continue; }
        var a0 = SLOTS[j - 1], half = (a1 - a0) / 2;
        var q = P(r * Math.cos(half) * (1 - sag), a0 + half);
        d += "Q" + f1(q[0]) + " " + f1(q[1]) + " " + f1(p[0]) + " " + f1(p[1]);
      }
      return d + "Z";
    }
    o.push('<svg class="atlas-web' + (mini ? " mini" : "") + '" viewBox="0 0 ' + WS + " " + WS + '" role="group" aria-label="' + esc("Lineage web of " + nm(c) + ": " + n + " models; distance from the centre is 1 minus the CRS score") + '">');
    // family sectors: consecutive spokes of one family, shaded on alternate families
    var runs = [];
    nodes.forEach(function (r, i) {
      var f = LINE_OF[r.id], last = runs[runs.length - 1];
      if (last && last.f === f) last.j = i; else runs.push({ f: f, i: i, j: i });
    });
    runs.forEach(function (rn) { rn.a0 = A[rn.i] - wid[rn.i] / 2; rn.a1 = A[rn.j] + wid[rn.j] / 2; });
    function sector(r0, r1, a0, a1) {
      var big = a1 - a0 > Math.PI ? 1 : 0, p0 = P(r0, a0), p1 = P(r1, a0), p2 = P(r1, a1), p3 = P(r0, a1);
      return "M" + f1(p0[0]) + " " + f1(p0[1]) + "L" + f1(p1[0]) + " " + f1(p1[1]) + "A" + r1 + " " + r1 + " 0 " + big + " 1 " + f1(p2[0]) + " " + f1(p2[1]) +
        "L" + f1(p3[0]) + " " + f1(p3[1]) + "A" + r0 + " " + r0 + " 0 " + big + " 0 " + f1(p0[0]) + " " + f1(p0[1]) + "Z";
    }
    runs.forEach(function (rn, k) { if (k % 2 === 0) o.push('<path class="fam-sector" d="' + sector(WR0, WR1, rn.a0, rn.a1) + '"/>'); });
    // radial threads, hub to frame, one per model plus the three empty ones at the top
    for (var j = 0; j < SLOTS.length; j++) { var t = P(WR1 + 14, SLOTS[j]); o.push('<line class="thread" x1="' + WC + '" y1="' + WC + '" x2="' + f1(t[0]) + '" y2="' + f1(t[1]) + '"/>'); }
    o.push('<path class="hub-zone" d="' + silk(wrad(1), 0.04) + '"/>');
    [[0, "rim"], [0.25, ""], [0.5, ""], [0.75, ""], [1, "one"]].forEach(function (x) {
      o.push('<path class="ring ' + x[1] + '" d="' + silk(wrad(x[0]), x[0] === 0 ? 0.035 : 0.06) + '"/>');
    });
    if (!mini) [[1, "score 1"], [0.75, "0.75"], [0.5, "0.5"], [0.25, "0.25"], [0, "score 0"]].forEach(function (x) {
      o.push('<text class="ring-label" x="' + WC + '" y="' + f1(WC - wrad(x[0]) - 5) + '" text-anchor="middle">' + x[1] + "</text>");
    });
    // family names, curved along the inside of the outer strand, where only a few weak
    // relatives ever sit. Drawn only where the arc is long enough; text on the lower half runs
    // the other way round so it is never upside down.
    if (!mini) {
      var RL = WR1 - 15;
      runs.forEach(function (rn) {
        var name = (lineById(rn.f) || {}).name || rn.f, len = RL * (rn.a1 - rn.a0), need = name.length * 7.6 + 12;
        if (len < need) return;
        // skip the name where a model's radial label would run through it (relatives inside the rim)
        for (var q = rn.i; q <= rn.j; q++) {
          var rr = wrad(nodes[q].e.score), lab = 14 + 7.9 * (nm(nodes[q].id).length + (nodes[q].kind !== "unrelated" ? 7 : 0));
          if (rr + 11 < RL + 9 && rr + lab > RL - 9) return;
        }
        var mid = (rn.a0 + rn.a1) / 2, h = Math.min((rn.a1 - rn.a0) / 2, need / RL / 2 + 0.05);
        var lo = Math.sin(mid) > 0.15, b0 = lo ? mid + h : mid - h, b1 = lo ? mid - h : mid + h, q0 = P(RL, b0), q1 = P(RL, b1);
        var id = "fam" + (++WEB_UID);
        o.push('<path id="' + id + '" d="M' + f1(q0[0]) + " " + f1(q0[1]) + "A" + RL + " " + RL + " 0 0 " + (lo ? 0 : 1) + " " + f1(q1[0]) + " " + f1(q1[1]) + '" fill="none"/>' +
          '<text class="fam-label" dominant-baseline="central"><textPath href="#' + id + '" startOffset="50%" text-anchor="middle">' + esc(name) + "</textPath></text>");
      });
    }
    var pos = {};
    nodes.forEach(function (r, i) { pos[r.id] = P(wrad(r.e.score), ang(i)); });
    // threads between surrounding models that are related to each other. Only the strongest links are drawn:
    // a maximum spanning tree over the related pairs, so every relative hangs on one thread, not a hairball.
    var cand = [];
    for (var u = 0; u < n; u++) for (var v = u + 1; v < n; v++) {
      var L = PAIRS[key(nodes[u].id, nodes[v].id)]; if (!L) continue;
      var be = best(L); if (relKind(be.verdict)) cand.push([be.score, u, v, be.verdict]);
    }
    cand.sort(function (p, q) { return q[0] - p[0]; });
    var uf = nodes.map(function (_, i) { return i; });
    function root(x) { while (uf[x] !== x) { uf[x] = uf[uf[x]]; x = uf[x]; } return x; }
    cand.forEach(function (cnd) {
      var ru = root(cnd[1]), rv = root(cnd[2]); if (ru === rv) return; uf[ru] = rv;
      var bv = cnd[3], pu = pos[nodes[cnd[1]].id], pv = pos[nodes[cnd[2]].id], mx = (pu[0] + pv[0]) / 2, my = (pu[1] + pv[1]) / 2;
      var cx = WC + (mx - WC) * 0.82, cy = WC + (my - WC) * 0.82;
      o.push('<path class="strand ' + bv + '" d="M' + f1(pu[0]) + " " + f1(pu[1]) + "Q" + f1(cx) + " " + f1(cy) + " " + f1(pv[0]) + " " + f1(pv[1]) + '"><title>' + esc(nm(nodes[cnd[1]].id) + " \u2013 " + nm(nodes[cnd[2]].id) + ": " + fmt(cnd[0])) + "</title></path>");
    });
    var dots = [], bx = [WC - WR1 - 20, WC + WR1 + 20], by = [WC - WR1 - 24, WC + WR1 + 20];
    function grow(x, y) { bx[0] = Math.min(bx[0], x); bx[1] = Math.max(bx[1], x); by[0] = Math.min(by[0], y); by[1] = Math.max(by[1], y); }
    nodes.forEach(function (r, i) {
      var a = ang(i), rr = wrad(r.e.score), x = WC + rr * Math.cos(a), y = WC + rr * Math.sin(a), k = r.kind;
      o.push('<line class="spoke ' + k + '" x1="' + WC + '" y1="' + WC + '" x2="' + f1(x) + '" y2="' + f1(y) + '"/>');
      var deg = a * 180 / Math.PI, right = Math.cos(a) >= -1e-9, rot = right ? deg : deg + 180;
      var showScore = k !== "unrelated";
      // label extent, roughly 7.3 units per character at 13.5px, for a tight viewBox
      var len = 14 + 7.9 * (nm(r.id).length + (showScore ? fmt(r.e.score).length + 1 : 0));
      grow(x + len * Math.cos(a) + 8 * Math.sin(a), y + len * Math.sin(a) - 8 * Math.cos(a));
      grow(x + len * Math.cos(a) - 8 * Math.sin(a), y + len * Math.sin(a) + 8 * Math.cos(a));
      var tip = nm(r.id) + ": " + VERDICT[r.e.verdict] + ", CRS " + fmt(r.e.score);
      dots.push('<a class="wn ' + k + '" href="#atlas?m=' + encodeURIComponent(r.id) + '" data-m="' + esc(r.id) + '" aria-label="' + esc(tip + ". Put it in the centre") + '"><title>' + esc(tip) + "</title>" +
        '<circle class="hit" cx="' + f1(x) + '" cy="' + f1(y) + '" r="13"/><circle class="dot" cx="' + f1(x) + '" cy="' + f1(y) + '" r="' + (mini ? (k === "unrelated" ? 9 : 12) : (k === "unrelated" ? 4.5 : 6.5)) + '"/>' +
        (mini ? "</a>" : '<text class="wlabel ' + k + '" transform="translate(' + f1(x) + " " + f1(y) + ") rotate(" + f1(rot) + ')" x="' + (right ? 11 : -11) + '" dy=".34em" text-anchor="' + (right ? "start" : "end") + '">' +
        esc(nm(r.id)) + (showScore ? '<tspan class="wscore"> ' + esc(fmt(r.e.score)) + "</tspan>" : "") + "</text></a>"));
    });
    o.push(dots.join(""));
    var vb = [bx[0] - 10, by[0] - 10, bx[1] - bx[0] + 20, by[1] - by[0] + 20].map(f1).join(" ");
    // same drawing scale for every centre model: 0.86 px per unit at most, smaller only on narrow screens
    if (mini) o[0] = o[0].replace('viewBox="0 0 ' + WS + " " + WS + '"', 'viewBox="' + [WC - WR1 - 24, WC - WR1 - 24, 2 * WR1 + 48, 2 * WR1 + 48].join(" ") + '"');
    else o[0] = o[0].replace('viewBox="0 0 ' + WS + " " + WS + '"', 'viewBox="' + vb + '" style="max-width:' + Math.round((bx[1] - bx[0] + 20) * 0.86) + 'px"');
    o.push('<circle class="hub-dot" cx="' + WC + '" cy="' + WC + '" r="' + (mini ? 18 : 10) + '"><title>' + esc(nm(c)) + " (centre)</title></circle>");
    // minis are pictures inside a card link: plain groups, no nested links, hidden from screen readers (the card is labelled)
    if (mini) { o.push("</svg>"); return o.join("").replace('role="group"', 'aria-hidden="true" focusable="false"').replace(/<a class="wn /g, '<g class="wn ').replace(/<\/a>/g, "</g>").replace(/ href="[^"]*"| aria-label="[^"]*"/g, ""); }
    // long names break at a hyphen so the label stays inside the empty disc around the centre
    var hn = nm(c), hl = [hn];
    if (hn.length > 16) { var cut = hn.lastIndexOf("-", Math.ceil(hn.length / 2) + 3); if (cut > 3) hl = [hn.slice(0, cut + 1), hn.slice(cut + 1)]; }
    o.push('<text class="hub-label" x="' + WC + '" y="' + (WC + 30) + '" text-anchor="middle">' + hl.map(function (t, i) { return '<tspan x="' + WC + '" dy="' + (i ? "1.15em" : 0) + '">' + esc(t) + "</tspan>"; }).join("") + "</text>");
    o.push("</svg>");
    return o.join("");
  }
  function webLegend(R) {
    var has = {}; R.forEach(function (r) { has[r.kind] = 1; });
    var items = [["related", '<circle cx="7" cy="7" r="5.5" fill="var(--accent)"/>', "related"],
      ["shared-init", '<circle cx="7" cy="7" r="5" fill="var(--surface)" stroke="var(--accent)" stroke-width="1.6"/>', "shared initialization"],
      ["inconclusive", '<circle cx="7" cy="7" r="5" fill="var(--surface)" stroke="var(--ink-3)" stroke-width="1.6"/>', "inconclusive"],
      ["unrelated", '<circle cx="7" cy="7" r="4.5" fill="var(--null)"/>', "not related"]];
    return '<aside class="web-side"><ul class="web-key">' +
      '<li><svg width="26" height="14" aria-hidden="true"><circle cx="13" cy="7" r="6" fill="var(--ink)"/></svg>model in the centre</li>' +
      items.filter(function (x) { return has[x[0]]; }).map(function (x) { return '<li><svg width="26" height="14" aria-hidden="true"><g transform="translate(6 0)">' + x[1] + "</g></svg>" + x[2] + "</li>"; }).join("") +
      '<li><svg width="26" height="14" aria-hidden="true"><path d="M2 11Q13 3 24 11" fill="none" stroke="var(--accent)" stroke-width="1.4" opacity=".6"/></svg>thread: strongest link between two of the surrounding models</li>' +
      '<li><svg width="26" height="14" aria-hidden="true"><rect x="2" y="2" width="22" height="10" rx="2" fill="var(--accent-soft)"/></svg>shaded sector: one model family</li></ul>' +
      '<p class="web-dist">Distance from the centre is <span class="nw">1 \u2212 CRS score</span></p></aside>';
  }
  function size(p) { return p == null ? null : p >= 1e9 ? (p / 1e9).toFixed(1) + "B params" : (p / 1e6).toFixed(0) + "M params"; }
  var current = DEFAULT_WEB;
  function selectAtlas(id, push) {
    current = id;
    var m = M[id], f = X.F[m.family], R = rowsFor(id);
    pick("atlasFam", "atlasSel", id);
    var facts = [f ? f.name : m.family, m.role, m.L && m.d ? m.L + " blocks \u00B7 d = " + m.d : m.d ? "d = " + m.d : null, size(m.params)].filter(Boolean).join(" \u00B7 ");
    var hf = m.repo ? '<a class="btn-hf" href="https://huggingface.co/' + esc(m.repo) + '" target="_blank" rel="noopener">View on Hugging Face \u2197</a>' : "";
    var nRel = R.filter(function (r) { return r.kind === "related" || r.kind === "shared-init"; }).length, nUn = R.filter(function (r) { return r.kind === "unrelated"; }).length;
    var nInc = R.filter(function (r) { return r.kind === "inconclusive"; }).length, nPend = R.filter(function (r) { return r.kind === "pending"; }).length;
    var summary = '<p class="atlas-sum">' + R.length + " other " + esc(ARCH_NAME[archOf(m)] || "same-architecture") + " models: <b>" + nRel + " related</b> \u00B7 " + nUn + " not related" + (nInc ? " \u00B7 " + nInc + " inconclusive" : "") + (nPend ? " \u00B7 " + nPend + " not scored yet" : "") + "</p>";
    var head = '<div class="wp-head"><div><h3>' + esc(nm(m)) + '</h3><p class="faint small">' + esc(facts) + (m.declared_base ? " \u00B7 declares " + esc(m.declared_base) + " as its base" : "") + "</p>" + summary + "</div>" + hf + "</div>";
    var table = '<details class="atlas-tbl"><summary>All ' + R.length + ' scores as a table</summary><div class="tbl-scroll"><table class="atlas"><thead><tr><th>Model</th><th>Verdict</th><th class="bar-h">CRS score (0 to 1)</th><th class="r">Score</th><th></th></tr></thead><tbody>' +
      R.map(function (r) {
        var src = r.e ? (isEst(r.e) ? '<span class="src est">estimate</span>' : isMatched(r.e) ? '<span class="src est">coordinate-matched</span>' : isSite(r.e) ? '<span class="src est">computed</span>' : '<span class="src">paper</span>') : "";
        var verdict = r.e ? VERDICT[r.e.verdict] : esc(r.why);
        var cmp = '<a class="cmp" href="#compare?a=' + encodeURIComponent(current) + "&b=" + encodeURIComponent(r.id) + '" title="Open this pair in Compare">compare</a>';
        return '<tr class="' + r.kind + '"><td><button type="button" class="linklike" data-m="' + esc(r.id) + '" title="Put this model in the atlas">' + esc(nm(r.id)) + "</button>" + declaredTag(current, r.id) + "</td>" +
          '<td class="v">' + verdict + "</td>" +
          '<td class="bar-c"><span class="bar"><i style="width:' + (r.e ? barPct(r.e.score) : 0).toFixed(1) + '%"></i></span></td>' +
          '<td class="r num">' + (r.e ? esc(fmt(r.e.score)) : "\u2014") + " " + src + "</td><td>" + cmp + "</td></tr>";
      }).join("") + "</tbody></table></div></details>";
    var wasOpen = document.querySelector("#atlasPanel details.atlas-tbl[open]");
    document.getElementById("atlasPanel").innerHTML = head + '<div class="web-row"><div class="web-stage">' + webSVG(id, R) + "</div>" + webLegend(R) + "</div>" + traceChart(m) + table;
    var narrow = window.matchMedia && window.matchMedia("(max-width: 760px)").matches;
    if (wasOpen || narrow) document.querySelector("#atlasPanel details.atlas-tbl").open = true;
    if (narrow) {  // the web is wider than a phone: start the sideways scroll with the centre model in view
      var st = document.querySelector("#atlasPanel .web-stage"), hb = st.querySelector(".hub-dot").getBoundingClientRect(), sb = st.getBoundingClientRect();
      st.scrollLeft += hb.left + hb.width / 2 - (sb.left + sb.width / 2);
    }
    if (push && history.replaceState) history.replaceState(null, "", "#atlas?m=" + encodeURIComponent(id));
  }
  // ---- Model Lineage Trees: one small card per family base. Relatives sit at their true distance
  // (inner disc = score 1, dashed ring = score 0), joined by a strongest-link spanning tree so
  // chains show; every family with no relative of the base is one grey packet on the ring.
  var TREE_STOP = { hf: 1, base: 1, eleuther: 1, pythia160m: 1 };
  function relName(name, baseName) {  // drop the tokens a relative shares with the base
    var bt = {}; baseName.toLowerCase().split(/[-_ ]+/).forEach(function (t) { bt[t] = 1; });
    return name.split(/[-_ ]+/).filter(function (t) { var l = t.toLowerCase(); return !bt[l] && !TREE_STOP[l]; }).join("-") || name;
  }
  function fitName(s, room, score) { var mx = Math.max(4, Math.floor((room - 7.1 * (score.length + 1)) / 7.8)); return s.length > mx ? s.slice(0, mx - 1) + "\u2026" : s; }
  function treeSVG(id, R) {
    var W = 372, H = 312, CX = 186, CY = 152, R0 = 18, R1 = 62, LR = R1 + 9, GAP = 14.5, baseName = nm(id);
    var rad = function (s) { return R0 + (R1 - R0) * (1 - Math.max(0, Math.min(1, s))); };
    var P = function (r, a) { return [CX + r * Math.cos(a), CY + r * Math.sin(a)]; };
    var rel = R.filter(function (r) { return r.e && r.kind !== "unrelated"; });
    // strongest-link tree over base + relatives (Kruskal on the pair scores that are not "unrelated")
    var nodes = [{ id: id }].concat(rel), cand = [];
    for (var i = 0; i < nodes.length; i++) for (var j = i + 1; j < nodes.length; j++) {
      var L = PAIRS[key(nodes[i].id, nodes[j].id)]; if (!L) continue; var b = best(L);
      if (b.verdict && b.verdict !== "unrelated") cand.push([b.score, i, j]);
    }
    cand.sort(function (p, q) { return q[0] - p[0]; });
    var uf = nodes.map(function (_, k) { return k; }), adj = nodes.map(function () { return []; }), edges = [];
    var rt = function (x) { while (uf[x] !== x) x = uf[x] = uf[uf[x]]; return x; };
    cand.forEach(function (c) { var a = rt(c[1]), b2 = rt(c[2]); if (a === b2) return; uf[a] = b2; edges.push(c); adj[c[1]].push([c[2], c[0]]); adj[c[2]].push([c[1], c[0]]); });
    // angular order: depth-first walk from the base, strongest branch first, so linked relatives sit side by side
    var order = [], seen = { 0: 1 };
    (function walk(k) { adj[k].sort(function (p, q) { return q[1] - p[1]; }).forEach(function (x) { if (seen[x[0]]) return; seen[x[0]] = 1; order.push(x[0]); walk(x[0]); }); })(0);
    nodes.forEach(function (_, k) { if (k && !seen[k]) order.push(k); });
    // packets: the unrelated models, one per family line, in catalog order
    var pk = {}, fams = [], li = LINES.map(function (l) { return l.id; });
    R.forEach(function (r) { if (r.kind !== "unrelated") return; var f = LINE_OF[r.id]; if (!pk[f]) { pk[f] = { n: 0, mx: 0 }; fams.push(f); } pk[f].n++; pk[f].mx = Math.max(pk[f].mx, r.e.score); });
    fams.sort(function (a, b2) { return li.indexOf(a) - li.indexOf(b2); });
    // relatives get a wedge clockwise from 12 o'clock, packets share the rest of the ring
    var nr = order.length, relSpan = nr ? Math.min(Math.PI * 1.35, Math.max(0.5, nr * 0.36)) : 0, start = -Math.PI / 2 + 0.12;
    order.forEach(function (k, n) { var q = nodes[k]; q.a = nr === 1 ? start + 0.2 : start + relSpan * n / Math.max(1, nr - 1); q.p = P(rad(q.e.score), q.a); });
    nodes[0].p = [CX, CY];
    var pStart = start + relSpan + (nr ? 0.32 : 0), pEnd = start + 2 * Math.PI - 0.2, np = fams.length;
    fams.forEach(function (f, n) { var q = pk[f]; q.a = np === 1 ? (pStart + pEnd) / 2 : pStart + (pEnd - pStart) * (n + 0.5) / np; q.p = P(R1, q.a); q.r = 2 + 1.25 * Math.sqrt(q.n); });
    // labels just outside the ring on each spoke, pushed apart vertically on each side
    var labs = [];
    order.forEach(function (k) { var q = nodes[k]; labs.push({ a: q.a, ax: q.p, name: relName(nm(q.id), baseName), score: fmt(q.e.score), cls: "tn" }); });
    fams.forEach(function (f) { var q = pk[f]; if (q.n >= 2 || np <= 8) labs.push({ a: q.a, ax: q.p, txt: esc((LINE_NAME[f] || f) + " \u00D7" + q.n), cls: "tp", rr: q.r }); });
    labs.forEach(function (l) {
      var p = P(LR + (l.rr || 0), l.a); l.side = Math.cos(l.a) >= 0 ? 1 : -1; l.x = p[0] + l.side * 3; l.y = p[1];
      if (l.name != null) l.txt = "<tspan>" + esc(fitName(l.name, l.side > 0 ? W - 2 - l.x : l.x - 2, l.score)) + '</tspan><tspan class="sc"> ' + esc(l.score) + "</tspan>";
    });
    [1, -1].forEach(function (sd) {
      var S = labs.filter(function (l) { return l.side === sd; }).sort(function (p, q) { return p.y - q.y; });
      for (var n = 1; n < S.length; n++) if (S[n].y < S[n - 1].y + GAP) S[n].y = S[n - 1].y + GAP;
      var over = S.length ? S[S.length - 1].y - (H - 8) : 0;
      if (over > 0) { S.forEach(function (l) { l.y -= over; }); for (var m = S.length - 2; m >= 0; m--) if (S[m].y > S[m + 1].y - GAP) S[m].y = S[m + 1].y - GAP; }
    });
    var o = ['<svg class="tree" viewBox="0 0 ' + W + " " + H + '" aria-hidden="true" focusable="false">'];
    o.push('<circle cx="' + CX + '" cy="' + CY + '" r="' + R1 + '" fill="none" stroke="var(--rule)" stroke-dasharray="2 3"/><circle cx="' + CX + '" cy="' + CY + '" r="' + R0 + '" fill="var(--accent-soft)" stroke="var(--rule)" stroke-width=".8"/>');
    labs.forEach(function (l) { o.push('<path d="M' + f1(l.ax[0]) + " " + f1(l.ax[1]) + "L" + f1(l.x - l.side * 2) + " " + f1(l.y) + '" stroke="var(--rule)" stroke-width=".7" fill="none"/>'); });
    edges.forEach(function (c) { var p = nodes[c[1]].p, q = nodes[c[2]].p; o.push('<line x1="' + f1(p[0]) + '" y1="' + f1(p[1]) + '" x2="' + f1(q[0]) + '" y2="' + f1(q[1]) + '" stroke="var(--accent)" stroke-width="' + (0.6 + 2 * c[0]).toFixed(2) + '" opacity=".75" stroke-linecap="round"/>'); });
    fams.forEach(function (f) { var q = pk[f]; o.push('<circle cx="' + f1(q.p[0]) + '" cy="' + f1(q.p[1]) + '" r="' + f1(q.r) + '" fill="var(--null)" opacity=".75"/>'); });
    order.forEach(function (k) {
      var v = nodes[k].kind, p = nodes[k].p, fill = v === "related" ? "var(--accent)" : "var(--surface)", st = v === "related" ? "var(--surface)" : v === "inconclusive" ? "var(--ink-3)" : "var(--accent)";
      o.push('<circle cx="' + f1(p[0]) + '" cy="' + f1(p[1]) + '" r="3.8" fill="' + fill + '" stroke="' + st + '" stroke-width="1.4"/>');
    });
    o.push('<circle cx="' + CX + '" cy="' + CY + '" r="5.5" fill="var(--ink)"/>');
    labs.forEach(function (l) { o.push('<text class="' + l.cls + '" x="' + f1(l.x) + '" y="' + f1(l.y + 3) + '" text-anchor="' + (l.side > 0 ? "start" : "end") + '">' + l.txt + "</text>"); });
    o.push("</svg>");
    return o.join("");
  }
  // Small multiples: the base model of every family with more than one model, each as its own tree.
  // Families left out of the base-model grid only (they stay in the pickers, in Compare and on
  // every web). MiniCPM5 is hidden for now so the grid stays an even 4 x 3; bring it back when
  // more families make the grid uneven anyway.
  var GRID_HIDE = { "minicpm5": 1 };
  function renderGrid() {
    var bases = LINES.filter(function (l) { return l.models.length > 1 && !GRID_HIDE[l.id]; }).map(function (l) {
      var f = X.F[M[l.models[0]].family], root = f && f.root && l.models.indexOf(f.root) >= 0 ? f.root : l.models[0];
      return { line: l, id: root };
    });
    document.getElementById("webGrid").innerHTML = bases.map(function (b) {
      var R = rowsFor(b.id), rel = R.filter(function (r) { return relKind(r.kind); }), un = R.filter(function (r) { return r.kind === "unrelated"; }).length;
      var inc = R.filter(function (r) { return r.kind === "inconclusive"; }).length;
      return '<a class="web-card" href="#atlas?m=' + encodeURIComponent(b.id) + '" data-base="' + esc(b.id) + '" aria-label="' + esc(b.line.name + ": " + nm(b.id) + " in the centre, " + rel.length + " related, " + un + " not related. Open in the SpiderWeb below") + '">' +
        '<span class="wc-t">' + esc(b.line.name) + '</span><span class="wc-m">' + esc(nm(b.id)) + "</span>" + treeSVG(b.id, R) +
        '<span class="wc-s"><b' + (rel.length ? "" : ' class="none"') + ">" + rel.length + " related</b> \u00B7 " + un + " not related" + (inc ? " \u00B7 " + inc + " inconclusive" : "") + "</span></a>";
    }).join("");
    document.getElementById("webGrid").addEventListener("click", function (ev) {
      var a = ev.target.closest && ev.target.closest("a.web-card"); if (!a) return;
      ev.preventDefault(); selectAtlas(a.getAttribute("data-base"), true);
      document.getElementById("atlas").scrollIntoView();
    });
  }
  function renderAtlas() {
    renderGrid();
    var sel = document.getElementById("atlasSel"), fam = document.getElementById("atlasFam");
    sel.addEventListener("change", function () { selectAtlas(sel.value, true); });
    fam.addEventListener("change", function () { famChanged("atlasFam", "atlasSel"); selectAtlas(sel.value, true); });
    document.getElementById("atlasPanel").addEventListener("click", function (ev) {
      var b = ev.target.closest && ev.target.closest("[data-m]");
      if (!b) return;
      ev.preventDefault();
      var inTable = b.tagName === "BUTTON";
      selectAtlas(b.getAttribute("data-m"), true);
      if (inTable) document.getElementById("atlas").scrollIntoView();
      var hub = document.querySelector("#atlasPanel .wp-head h3"); if (hub) { hub.tabIndex = -1; hub.focus({ preventScroll: !inTable }); }
    });
    selectAtlas(hashAtlas() || DEFAULT_WEB);
  }

  /* --------------------------------------------------------------- research */
  function renderResearch() {
    var nums = [["0.337", "weakest LLaMA-2 descendant (CodeLlama); independent models score under 6\u00D710\u207B\u2075", "Table 4"],
      ["0.847", "SOLAR-10.7B vs Mistral-7B after depth upscaling", "Table 25"], ["76\u00D7", "faster than the nearest robust baseline on GPT-2", "Table 5"]];
    document.getElementById("numbers").innerHTML = nums.map(function (n) { return '<div><div class="v">' + n[0] + '</div><div class="l">' + esc(n[1]) + "</div>" + C.refLink(n[2]) + "</div>"; }).join("");
    // Values transcribed from the paper: Table 3 (clean AUROC) and Table 5 (permute + rescale on MLP, and GPT-2 latency).
    var B = [["CRS (ours)", "no", "1.00", "1.00", "1.0", "5", true], ["Re-Basin+scale", "no", "\u2014", "\u2014", "1.0", "388"],
      ["Weight cosine", "no", "1.00", "1.00", "0.80", "50"], ["Aligned Frobenius", "no", "1.00", "1.00", "0.0", "25"],
      ["Singular-value distance", "no", "1.00", "0.73", "0.0", "1438"], ["SVCCA", "yes", "1.00", "0.99", "\u2014", "\u2014"],
      ["CKA", "yes", "0.85", "0.86", "\u2014", "\u2014"], ["IPGuard", "yes", "0.70", "0.91", "\u2014", "\u2014"]];
    document.getElementById("baselines").innerHTML = '<div class="tbl-scroll"><table class="simple"><caption>AUROC from ' + C.refLink("Table 3") + " (clean) and " + C.refLink("Table 5") + " (laundered), latency from " + C.refLink("Table 5") + '</caption><thead><tr><th>Method</th><th>Needs data</th><th class="r">Clean MLP</th><th class="r">Clean GPT-2</th><th class="r">Permuted + rescaled</th><th class="r">GPT-2 ms</th></tr></thead><tbody>' +
      B.map(function (r) { return "<tr" + (r[6] ? ' class="ours"' : "") + "><td>" + r[0] + "</td><td>" + r[1] + '</td><td class="r">' + r[2] + '</td><td class="r">' + r[3] + '</td><td class="r">' + r[4] + '</td><td class="r">' + r[5] + "</td></tr>"; }).join("") +
      '</tbody></table></div><p class="faint small" style="margin-top:8px">Laundered column: hidden-unit permutation followed by rescaling (PD), MLP benchmark. \u2014 = not in that table.</p>';
    document.querySelectorAll("a[data-ref]").forEach(function (a) { var p = C.PAGES[a.getAttribute("data-ref")]; if (p) { a.href = C.PDF + "#page=" + p; a.rel = "noopener"; a.title = "Open the paper on arXiv at " + a.getAttribute("data-ref"); } });
  }

  function toast(t) { var el = document.getElementById("toast"); el.textContent = t; el.style.display = "block"; clearTimeout(toast.t); toast.t = setTimeout(function () { el.style.display = "none"; }, 1600); }

  /* ---------------------------------------------------------------- theme */
  var MOON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>';
  var SUN = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  function themeBtn() {
    var b = document.getElementById("themeBtn"), dark = document.documentElement.getAttribute("data-theme") === "dark";
    b.innerHTML = (dark ? SUN : MOON) + (dark ? "Light" : "Dark");
    b.setAttribute("aria-pressed", String(dark)); b.setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
  }
  document.getElementById("themeBtn").addEventListener("click", function () {
    var dark = document.documentElement.getAttribute("data-theme") !== "dark";
    if (dark) document.documentElement.setAttribute("data-theme", "dark"); else document.documentElement.removeAttribute("data-theme");
    try { localStorage.setItem("crs-theme", dark ? "dark" : "light"); } catch (e) { }
    themeBtn();
  });
  themeBtn();

  /* ------------------------------------------------------------------- boot */
  C.load().then(function (x) {
    X = x; M = x.M; PAIRS = x.PAIRS; BY = x.BY; nm = x.nm;
    // Pickers and the web list only models that can be compared: a fingerprint or at least one score.
    MODELS = X.D.models.filter(function (m) { return m.sketch_sample || BY[m.id].length; });
    var hero = M["llama2-7b"];
    document.getElementById("heroPrint").innerHTML = C.dotMatrix(hero.sketch_sample.rows, { label: "Fingerprint of Llama-2-7B: 32 blocks by 40 sketch coordinates" }) +
      "<figcaption><b>The fingerprint of Llama-2-7B.</b> Each row is one of its 32 blocks, first at the top; each column is one of the first 40 coordinates of that block\u2019s signature.</figcaption>" + C.legend(false);

    buildLines(); buildComp();
    var p = hashPair() || DEFAULT;
    setPair(p[0], p[1]);
    var val = function (id) { return document.getElementById(id).value; };
    // A new Model A re-filters Model B to A's scored partners.
    document.getElementById("selA").addEventListener("change", function () { setPair(val("selA"), val("selB")); renderCompare("user"); });
    document.getElementById("selB").addEventListener("change", function () { renderCompare("user"); });
    // A family change picks that family's first model that is not already on the other side.
    document.getElementById("famA").addEventListener("change", function () { famChanged("famA", "selA", val("selB"), HAS_PAIR); setPair(val("selA"), val("selB")); renderCompare("user"); });
    document.getElementById("famB").addEventListener("change", function () { famChanged("famB", "selB", val("selA"), partnersOf(val("selA"))); renderCompare("user"); });
    document.getElementById("swap").addEventListener("click", function () { var a = document.getElementById("selA").value; setPair(document.getElementById("selB").value, a); renderCompare("user"); });
    document.getElementById("reset").addEventListener("click", function () {
      setPair(DEFAULT[0], DEFAULT[1]); renderCompare("reset");
      if (history.replaceState) history.replaceState(null, "", location.pathname + location.search);
      toast("Reset to Mistral-7B and SOLAR-10.7B");
    });
    renderCompare("init");
    // "Tested" counts scored pairs only (paper or computed for this site), never sketch estimates.
    var scored = {}, fams = {}, pairs = {};
    X.D.edges.forEach(function (e) { if (!isEst(e)) { scored[e.a] = 1; scored[e.b] = 1; pairs[key(e.a, e.b)] = 1; } });
    Object.keys(scored).forEach(function (id) { fams[modelLine(M[id].family)] = 1; });
    document.getElementById("nCkpt").textContent = Object.keys(scored).length;
    document.getElementById("nFam").textContent = Object.keys(fams).length;
    document.getElementById("nPairs").textContent = Object.keys(pairs).length.toLocaleString("en-US");
    renderAtlas();
    renderResearch();
    if (hashPair()) requestAnimationFrame(function () { document.getElementById("compare").scrollIntoView(); });
    else if (hashAtlas()) requestAnimationFrame(function () { document.getElementById("atlas").scrollIntoView(); });
    window.addEventListener("hashchange", function () {
      var pr = hashPair(); if (pr) { setPair(pr[0], pr[1]); renderCompare("hash"); document.getElementById("compare").scrollIntoView(); return; }
      var w = hashAtlas(); if (w) { selectAtlas(w); document.getElementById("atlas").scrollIntoView(); }
    });

    document.getElementById("copyBib").addEventListener("click", function () {
      var t = document.getElementById("bibtex").textContent;
      var done = function () { toast("BibTeX copied"); };
      var legacy = function () { var ta = document.createElement("textarea"); ta.value = t; ta.style.position = "fixed"; ta.style.opacity = "0"; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); } catch (e) { } ta.remove(); done(); };
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(done, legacy); else legacy();
    });
  }).catch(function (err) { document.getElementById("result").textContent = "Could not load the data (" + err + ")."; });
})();
