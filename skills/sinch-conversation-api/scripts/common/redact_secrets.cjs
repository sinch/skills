/**
 * JSON.stringify replacer that hides webhook secrets, so API responses can be
 * printed without leaking them into terminals, logs, or agent transcripts.
 */
const SECRET_KEYS = new Set(["secret", "client_secret"]);

function redactSecrets(key, value) {
  return SECRET_KEYS.has(key) && value ? "(hidden)" : value;
}

module.exports = { redactSecrets };
