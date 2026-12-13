(function () {
  "use strict";
  var L = window.IdempotencyLogic;

  var els = {
    prefix: document.getElementById("prefix"),
    entitySource: document.getElementById("entitySource"),
    hashInputs: document.getElementById("hashInputs"),
    hashAlgo: document.getElementById("hashAlgo"),
    ttl: document.getElementById("ttl"),
    ttlEnforced: document.getElementById("ttlEnforced"),
    keyShape: document.getElementById("keyShape"),
    tbody: document.querySelector("#scenarioTable tbody"),
    holes: document.getElementById("holes")
  };

  function readScheme() {
    return {
      prefix: els.prefix.value.trim(),
      entitySource: els.entitySource.value,
      hashInputs: els.hashInputs.value,
      hashAlgo: els.hashAlgo.value,
      ttl: els.ttl.value,
      ttlEnforced: els.ttlEnforced.value
    };
  }

  function render() {
    var scheme = readScheme();
    els.keyShape.textContent = L.keyShape(scheme);

    var scenarios = L.buildScenarios(scheme);
    els.tbody.innerHTML = "";
    scenarios.forEach(function (s) {
      var tr = document.createElement("tr");
      var tdName = document.createElement("td");
      tdName.textContent = s.name;
      var tdCls = document.createElement("td");
      tdCls.textContent = s.cls;
      var tdVerdict = document.createElement("td");
      tdVerdict.className = "verdict " + s.verdict;
      tdVerdict.textContent = s.verdict;
      var tdWhy = document.createElement("td");
      tdWhy.textContent = s.why;
      tr.appendChild(tdName);
      tr.appendChild(tdCls);
      tr.appendChild(tdVerdict);
      tr.appendChild(tdWhy);
      els.tbody.appendChild(tr);
    });

    var holes = L.buildHoles(scheme);
    els.holes.innerHTML = "";
    if (holes.length === 0) {
      var li = document.createElement("li");
      li.className = "ok";
      li.textContent = "No collision classes detected for this scheme.";
      els.holes.appendChild(li);
    } else {
      holes.forEach(function (h) {
        var li = document.createElement("li");
        var cls = document.createElement("div");
        cls.className = "cls";
        cls.textContent = h.cls;
        var det = document.createElement("div");
        det.textContent = h.detail;
        var fix = document.createElement("div");
        fix.className = "fix";
        fix.textContent = "Minimal fix: " + h.fix;
        li.appendChild(cls);
        li.appendChild(det);
        li.appendChild(fix);
        els.holes.appendChild(li);
      });
    }
  }

  ["prefix", "entitySource", "hashInputs", "hashAlgo", "ttl", "ttlEnforced"].forEach(function (k) {
    els[k].addEventListener("input", render);
    els[k].addEventListener("change", render);
  });

  render();
})();
