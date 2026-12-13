# Idempotency Key Scheme Auditor

Describe an idempotency key scheme (prefix, entity ID source, request hash inputs, hash algorithm, TTL) and the tool generates a table of realistic request scenarios — retries, concurrent duplicates, key reuse across different payloads, expired keys — and marks each as **safe**, **warn**, or **unsafe** under that scheme. It then lists the specific collision classes the scheme allows and the minimal change that closes each hole.

## What it does

- Renders the key shape from your inputs (e.g. `idem:<account>:<hash>`).
- Builds a scenario table covering:
  - retry of an identical request within TTL
  - two concurrent identical requests
  - same key with a different body
  - same body with a different path
  - same body and path with a different HTTP method
  - same body/path/method with a different query string
  - two different entities sending identical payloads
  - key reuse after TTL expiry
  - hash truncation collisions
  - retry arriving after TTL expiry
- Flags collision classes (path, method, query, cross-entity, TTL reuse, hash truncation, raw-body key) and suggests the minimal fix for each.

## How to run

Open `index.html` directly in a browser. No server, no build step, no network access required. All logic runs client-side.

## How to test

```
node tests/logic.test.js
```

Expected output:

```
ok - 40 checks passed
```

The test file uses only Node's built-in `assert` and requires `../assets/logic.js`.

## Limits

- This is a static analyzer of the *scheme description*, not of a running service. It does not inspect real traffic, storage, or concurrency behavior.
- Hash collision probabilities are described qualitatively; the tool does not compute birthday bounds for your specific volume.
- The scenario list is a fixed, curated set — it does not enumerate every possible request pattern.
- "Safe" means the scheme's key derivation distinguishes the relevant inputs; it does not guarantee the backing store enforces uniqueness or TTL correctly.
- No persistence: refreshing the page resets the form to defaults.
