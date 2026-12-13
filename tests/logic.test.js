"use strict";
var assert = require("assert");
var L = require("../assets/logic.js");

var checks = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  checks++;
}
function eq(a, b, msg) {
  assert.strictEqual(a, b, msg);
  checks++;
}

// --- keyShape -------------------------------------------------------------
eq(L.keyShape({ prefix: "idem", entitySource: "account", hashInputs: "body", hashAlgo: "sha256", ttl: 60, ttlEnforced: "yes" }),
  "idem:<account>:<hash>", "keyShape with prefix and entity");
eq(L.keyShape({ prefix: "", entitySource: "none", hashInputs: "body", hashAlgo: "sha256", ttl: 60, ttlEnforced: "yes" }),
  "<hash>", "keyShape with no prefix and no entity");

// --- distinguishes --------------------------------------------------------
var sBody = { hashInputs: "body" };
var sPath = { hashInputs: "body+path" };
var sMethod = { hashInputs: "body+path+method" };
var sQuery = { hashInputs: "body+path+method+query" };

ok(L.distinguishes(sBody, "body"), "body always distinguished");
ok(!L.distinguishes(sBody, "path"), "body-only does not distinguish path");
ok(L.distinguishes(sPath, "path"), "body+path distinguishes path");
ok(!L.distinguishes(sPath, "method"), "body+path does not distinguish method");
ok(L.distinguishes(sMethod, "method"), "body+path+method distinguishes method");
ok(!L.distinguishes(sMethod, "query"), "body+path+method does not distinguish query");
ok(L.distinguishes(sQuery, "query"), "body+path+method+query distinguishes query");

// --- hasEntityScope / ttlEnforced ----------------------------------------
ok(L.hasEntityScope({ entitySource: "account" }), "account is scoped");
ok(!L.hasEntityScope({ entitySource: "none" }), "none is not scoped");
ok(L.ttlEnforced({ ttlEnforced: "yes", ttl: 60 }), "ttl enforced with positive ttl");
ok(!L.ttlEnforced({ ttlEnforced: "yes", ttl: 0 }), "ttl not enforced with zero ttl");
ok(!L.ttlEnforced({ ttlEnforced: "no", ttl: 60 }), "ttl not enforced when flag is no");

// --- buildScenarios: weak scheme -----------------------------------------
var weak = { prefix: "idem", entitySource: "none", hashInputs: "body", hashAlgo: "sha256", ttl: 0, ttlEnforced: "no" };
var weakScen = L.buildScenarios(weak);
var byCls = {};
weakScen.forEach(function (s) { byCls[s.cls] = s; });

eq(byCls["retry"].verdict, "safe", "retry safe");
eq(byCls["concurrent-duplicate"].verdict, "safe", "concurrent duplicate safe");
eq(byCls["payload-collision"].verdict, "safe", "body always hashed");
eq(byCls["path-collision"].verdict, "unsafe", "weak scheme path collision unsafe");
eq(byCls["method-collision"].verdict, "unsafe", "weak scheme method collision unsafe");
eq(byCls["query-collision"].verdict, "unsafe", "weak scheme query collision unsafe");
eq(byCls["cross-entity-collision"].verdict, "unsafe", "weak scheme cross-entity unsafe");
eq(byCls["ttl-reuse"].verdict, "unsafe", "weak scheme ttl reuse unsafe");
eq(byCls["hash-truncation"].verdict, "warn", "truncated sha256 warns");
eq(byCls["late-retry"].verdict, "unsafe", "weak scheme late retry unsafe");

// --- buildScenarios: strong scheme ---------------------------------------
var strong = { prefix: "idem", entitySource: "account", hashInputs: "body+path+method+query", hashAlgo: "sha256-full", ttl: 86400, ttlEnforced: "yes" };
var strongScen = L.buildScenarios(strong);
var strongByCls = {};
strongScen.forEach(function (s) { strongByCls[s.cls] = s; });
eq(strongByCls["path-collision"].verdict, "safe", "strong path safe");
eq(strongByCls["method-collision"].verdict, "safe", "strong method safe");
eq(strongByCls["query-collision"].verdict, "safe", "strong query safe");
eq(strongByCls["cross-entity-collision"].verdict, "safe", "strong cross-entity safe");
eq(strongByCls["ttl-reuse"].verdict, "safe", "strong ttl safe");
eq(strongByCls["hash-truncation"].verdict, "safe", "full sha256 safe");
eq(strongByCls["late-retry"].verdict, "warn", "strong late retry warns");

// --- buildHoles ----------------------------------------------------------
var weakHoles = L.buildHoles(weak);
var weakHoleCls = weakHoles.map(function (h) { return h.cls; });
ok(weakHoleCls.indexOf("Path collision") !== -1, "weak has path hole");
ok(weakHoleCls.indexOf("Method collision") !== -1, "weak has method hole");
ok(weakHoleCls.indexOf("Query collision") !== -1, "weak has query hole");
ok(weakHoleCls.indexOf("Cross-entity collision") !== -1, "weak has cross-entity hole");
ok(weakHoleCls.indexOf("TTL reuse") !== -1, "weak has ttl hole");
ok(weakHoleCls.indexOf("Hash truncation") !== -1, "weak has truncation hole");

var strongHoles = L.buildHoles(strong);
eq(strongHoles.length, 0, "strong scheme has no holes");

// --- summarize -----------------------------------------------------------
var sum = L.summarize(weak);
eq(sum.total, weakScen.length, "summary total matches scenario count");
eq(sum.unsafe + sum.warn + sum.safe, sum.total, "summary buckets sum to total");
ok(sum.unsafe > 0, "weak scheme has unsafe scenarios");

var sumStrong = L.summarize(strong);
eq(sumStrong.unsafe, 0, "strong scheme has no unsafe scenarios");

console.log("ok - " + checks + " checks passed");
