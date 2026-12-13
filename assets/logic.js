(function (root) {
  "use strict";

  // ---- Pure helpers -------------------------------------------------------

  function keyShape(scheme) {
    var parts = [];
    if (scheme.prefix) parts.push(scheme.prefix);
    if (scheme.entitySource && scheme.entitySource !== "none") parts.push("<" + scheme.entitySource + ">");
    parts.push("<hash>");
    return parts.join(":");
  }

  function hashInputsLabel(scheme) {
    switch (scheme.hashInputs) {
      case "body": return "body";
      case "body+path": return "body + path";
      case "body+path+method": return "body + path + method";
      case "body+path+method+query": return "body + path + method + query";
      default: return "body";
    }
  }

  // Does the scheme's hash input set distinguish two payloads that differ only
  // in the given dimension?
  function distinguishes(scheme, dimension) {
    var h = scheme.hashInputs;
    if (dimension === "body") return true; // body always included
    if (dimension === "path") return h === "body+path" || h === "body+path+method" || h === "body+path+method+query";
    if (dimension === "method") return h === "body+path+method" || h === "body+path+method+query";
    if (dimension === "query") return h === "body+path+method+query";
    return false;
  }

  function hasEntityScope(scheme) {
    return !!scheme.entitySource && scheme.entitySource !== "none";
  }

  function ttlEnforced(scheme) {
    return scheme.ttlEnforced === "yes" && Number(scheme.ttl) > 0;
  }

  // ---- Scenario generation ------------------------------------------------

  // Each scenario: { name, cls, verdict, why }
  // verdict: "safe" | "unsafe" | "warn"
  function buildScenarios(scheme) {
    var out = [];
    var scoped = hasEntityScope(scheme);
    var ttlOk = ttlEnforced(scheme);

    // 1. Plain retry: same payload, same entity, within TTL.
    out.push({
      name: "Retry of identical request within TTL",
      cls: "retry",
      verdict: "safe",
      why: "Same key, same payload, still inside TTL — the retry is deduplicated."
    });

    // 2. Concurrent duplicates: two identical requests in flight.
    out.push({
      name: "Two concurrent identical requests",
      cls: "concurrent-duplicate",
      verdict: "safe",
      why: "Both compute the same key; a correct store must reject the second insert."
    });

    // 3. Key reuse across different payloads (body differs).
    out.push({
      name: "Same key, different body payload",
      cls: "payload-collision",
      verdict: distinguishes(scheme, "body") ? "safe" : "unsafe",
      why: distinguishes(scheme, "body")
        ? "Body is part of the hash, so a different body yields a different key."
        : "Body is not hashed — two different payloads share a key."
    });

    // 4. Same body, different path.
    out.push({
      name: "Same body, different endpoint path",
      cls: "path-collision",
      verdict: distinguishes(scheme, "path") ? "safe" : "unsafe",
      why: distinguishes(scheme, "path")
        ? "Path is part of the hash, so different endpoints get different keys."
        : "Path is not hashed — POST /a and POST /b with the same body collide."
    });

    // 5. Same body+path, different HTTP method.
    out.push({
      name: "Same body and path, different HTTP method",
      cls: "method-collision",
      verdict: distinguishes(scheme, "method") ? "safe" : "unsafe",
      why: distinguishes(scheme, "method")
        ? "Method is part of the hash."
        : "Method is not hashed — PUT and POST with the same body collide."
    });

    // 6. Same body+path+method, different query string.
    out.push({
      name: "Same body/path/method, different query string",
      cls: "query-collision",
      verdict: distinguishes(scheme, "query") ? "safe" : "unsafe",
      why: distinguishes(scheme, "query")
        ? "Query string is part of the hash."
        : "Query string is not hashed — ?a=1 and ?a=2 collide."
    });

    // 7. Cross-entity reuse: two accounts send the same payload.
    out.push({
      name: "Two different entities send identical payload",
      cls: "cross-entity-collision",
      verdict: scoped ? "safe" : "unsafe",
      why: scoped
        ? "Entity ID is in the key, so account A and account B never share a key."
        : "No entity scope — account A's key can block account B's request."
    });

    // 8. Key reuse after TTL expiry.
    out.push({
      name: "Same key reused after TTL expiry",
      cls: "ttl-reuse",
      verdict: ttlOk ? "safe" : "unsafe",
      why: ttlOk
        ? "TTL is enforced, so the old key is gone before it can be reused."
        : "TTL is not enforced — a stale key can be reused for a new payload."
    });

    // 9. Hash truncation collision (only when truncated sha256).
    if (scheme.hashAlgo === "sha256") {
      out.push({
        name: "Two distinct payloads collide on truncated hash",
        cls: "hash-truncation",
        verdict: "warn",
        why: "16 hex chars (64 bits) is fine for most traffic but is a birthday-bound risk at very high volume."
      });
    } else if (scheme.hashAlgo === "none") {
      out.push({
        name: "Raw body used as key material",
        cls: "raw-body-key",
        verdict: "unsafe",
        why: "Raw bodies can be huge or contain characters that break key storage; no hashing means no fixed-size key."
      });
    } else {
      out.push({
        name: "Full sha256 hash collision",
        cls: "hash-truncation",
        verdict: "safe",
        why: "Full 256-bit hash — collision probability is negligible."
      });
    }

    // 10. Retry after TTL expiry (retry arrives late).
    out.push({
      name: "Retry arrives after TTL expiry",
      cls: "late-retry",
      verdict: ttlOk ? "warn" : "unsafe",
      why: ttlOk
        ? "TTL enforced, but a retry after expiry will be treated as new — set TTL above your max retry window."
        : "No TTL enforcement — a late retry can be silently deduplicated against a stale record."
    });

    return out;
  }

  // ---- Collision classes & minimal fixes ---------------------------------

  function buildHoles(scheme) {
    var holes = [];
    var scoped = hasEntityScope(scheme);
    var ttlOk = ttlEnforced(scheme);

    if (!distinguishes(scheme, "path")) {
      holes.push({
        cls: "Path collision",
        detail: "Two endpoints with the same body produce the same key.",
        fix: "Add path to the hash inputs (body + path)."
      });
    }
    if (!distinguishes(scheme, "method")) {
      holes.push({
        cls: "Method collision",
        detail: "PUT and POST with the same body and path collide.",
        fix: "Add method to the hash inputs (body + path + method)."
      });
    }
    if (!distinguishes(scheme, "query")) {
      holes.push({
        cls: "Query collision",
        detail: "Different query strings with the same body/path/method collide.",
        fix: "Add query to the hash inputs (body + path + method + query)."
      });
    }
    if (!scoped) {
      holes.push({
        cls: "Cross-entity collision",
        detail: "Two accounts sending the same payload share a key.",
        fix: "Add an entity ID (account_id, api_key_id or tenant_id) to the key."
      });
    }
    if (!ttlOk) {
      holes.push({
        cls: "TTL reuse",
        detail: "A key can be reused after its intended lifetime.",
        fix: "Enforce a positive TTL and reject keys older than it."
      });
    }
    if (scheme.hashAlgo === "sha256") {
      holes.push({
        cls: "Hash truncation",
        detail: "16 hex chars (64 bits) is a birthday-bound risk at very high volume.",
        fix: "Use full sha256 (64 hex chars)."
      });
    }
    if (scheme.hashAlgo === "none") {
      holes.push({
        cls: "Raw body key",
        detail: "Raw bodies are unbounded and may contain unsafe characters.",
        fix: "Hash the body with sha256 instead of using it raw."
      });
    }

    return holes;
  }

  function summarize(scheme) {
    var scenarios = buildScenarios(scheme);
    var unsafe = 0, warn = 0, safe = 0;
    for (var i = 0; i < scenarios.length; i++) {
      if (scenarios[i].verdict === "unsafe") unsafe++;
      else if (scenarios[i].verdict === "warn") warn++;
      else safe++;
    }
    return { safe: safe, warn: warn, unsafe: unsafe, total: scenarios.length };
  }

  var api = {
    keyShape: keyShape,
    hashInputsLabel: hashInputsLabel,
    distinguishes: distinguishes,
    hasEntityScope: hasEntityScope,
    ttlEnforced: ttlEnforced,
    buildScenarios: buildScenarios,
    buildHoles: buildHoles,
    summarize: summarize
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.IdempotencyLogic = api;
  }
})(typeof window !== "undefined" ? window : null);
