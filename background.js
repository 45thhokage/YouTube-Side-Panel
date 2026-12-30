/* Background service worker — Manifest V3.
 * Firefox runs this as an event page instead: importScripts does not exist
 * there, and its manifest (scripts/build-firefox.js) lists the same files. */

// The shared schema/normalisation, so the migrations below cannot drift from
// the pages that read the same keys.  Guarded so a missing module cannot take
// the whole worker down.
try { importScripts("shared/feature-prefs.js"); } catch (_) {}
try { importScripts("shared/prefs-lib.js"); } catch (_) {}
if (typeof importScripts === "function") importScripts("shared/video-tags.js");

var STORAGE_MODE_KEY = "ytspStorageMode";
var PREFS_KEY = "ytspPrefs";

/**
 * Session mode: prefs live in chrome.storage.local (content scripts can read
 * them). Wipe ytspPrefs when the browser starts only in explicit session mode.
 * Channel layouts and presets are always kept until the user clears them.
 */
function clearSessionPrefsIfNeeded() {
  chrome.storage.local.get([STORAGE_MODE_KEY], function (result) {
    if (chrome.runtime.lastError) return;
    var mode = result[STORAGE_MODE_KEY] === "session" ? "session" : "permanent";
    if (mode === "permanent") return;
    chrome.storage.local.remove([PREFS_KEY], function () {
      void chrome.runtime.lastError;
    });
  });
}

if (chrome.runtime.onMessage) {
  chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
    if (!message || typeof message.type !== "string") return;

    if (message.type === "ytsp-get-video-tags") {
      YTSPVideoTags.fetchTags(message.videoId).then(function (tags) {
        sendResponse({ videoId: message.videoId, tags: tags });
      }, function (error) {
        sendResponse({ videoId: message.videoId, error: error.message || "Could not load video tags. Try again." });
      });
      return true;
    }

    return;
  });
}

/* ────────────────────────────────────────────────────────────────────
 * Layout migrations
 *
 * The per-video / per-channel "layout memory" store (ytspMemory) is gone in
 * favour of channel layouts, so whatever it held is folded into the new store
 * once, and the schema marker records that the stored prefs have been through
 * today's normalizer.  Both are idempotent: they return immediately once there
 * is nothing left to do, so they are safe on every startup, install and wake-up.
 * ──────────────────────────────────────────────────────────────────── */

function migrateLayoutMemory() {
  if (typeof YTSPPrefs === "undefined" || !YTSPPrefs.migrateMemoryToChannelLayouts) return;
  YTSPPrefs.migrateMemoryToChannelLayouts().then(function (result) {
    if (!result || !result.migrated) return;
    console.log(
      "YouTube Side Panel: moved " + result.migrated + " remembered channel" +
      (result.migrated === 1 ? "" : "s") + " into channel layouts."
    );
  }).catch(function () {
    // Never let a migration failure break the worker.
  });
}

/**
 * One pass per worker start, shared by every caller: whatever clears or reads
 * the prefs has to see them after the migration, never halfway through it.
 */
var schemaPass = null;

function migrateSchema() {
  if (typeof YTSPPrefs === "undefined" || !YTSPPrefs.runSchemaMigrations) return Promise.resolve();
  if (schemaPass) return schemaPass;
  schemaPass = YTSPPrefs.runSchemaMigrations().then(function (result) {
    if (!result || !result.migrated) return;
    console.log(
      "YouTube Side Panel: applied schema migration v" + result.from + " \u2192 v" + result.to + "."
    );
  }).catch(function () {
    // Never let a migration failure break the worker.
  });
  return schemaPass;
}

chrome.runtime.onInstalled.addListener(function (details) {
  if (details.reason === "install") {
    // Nothing to write: preferences are permanent unless the user says otherwise.
    console.log("YouTube Side Panel installed.");
  } else if (details.reason === "update") {
    console.log("YouTube Side Panel updated to", chrome.runtime.getManifest().version);
  }
  migrateSchema().then(migrateLayoutMemory);
});

chrome.runtime.onStartup.addListener(function () {
  // After the migration, which turns the old forced session mode permanent —
  // clearing first would wipe the very preferences it is about to keep.
  migrateSchema().then(function () {
    clearSessionPrefsIfNeeded();
    migrateLayoutMemory();
  });
});

// Any other wake-up (opening the popup, a message) gets the same treatment: the
// worker may be started by something that never fires onStartup.
migrateSchema().then(migrateLayoutMemory);
