// גיבוי לילי של חוזי Fliter לתיקייה פרטית ב-Google Drive. הוראות התקנה: docs/contract-backup.md
//
// Runs in the office's Google account (script.google.com), not on our server. It only adds files to its own folder:
// it never deletes, and never changes anything on the site. A run that fails throws, and then Google emails the
// account's owner.

var SITE = "https://fliter-app.vercel.app/api/backup";
var FOLDER_NAME = "גיבוי חוזים Fliter";
var MAX_RUN_MS = 4.5 * 60 * 1000; // Google stops a run after 6 minutes

/** Run once by hand: makes the folder, sets the nightly run, and does the first backup. */
function install() {
  token_();
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty("FOLDER_ID")) {
    props.setProperty("FOLDER_ID", DriveApp.createFolder(FOLDER_NAME).getId());
  }
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === "backup") ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("backup").timeBased().atHour(3).everyDays(1).inTimezone("Asia/Jerusalem").create();
  backup();
}

/** The nightly run: copies every contract that is not in the folder yet. */
function backup() {
  var started = Date.now();
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) throw new Error("גיבוי אחר רץ עכשיו");
  try {
    var folder = folder_();
    var list = list_();
    var have = existing_(folder);
    var problems = list.missing.map(function (id) {
      return "הקובץ חסר בשרת: " + id;
    });
    var added = 0;
    for (var i = 0; i < list.files.length; i++) {
      var f = list.files[i];
      if (have[f.id]) continue;
      if (Date.now() - started > MAX_RUN_MS) {
        problems.push("נגמר הזמן. ההרצה הבאה תמשיך מכאן");
        break;
      }
      try {
        copy_(f, folder);
        added++;
      } catch (e) {
        problems.push(f.name + ": " + e.message);
      }
    }
    console.log("באתר: " + list.files.length + ", נוספו עכשיו: " + added + ", תיקייה: " + folder.getUrl());
    if (problems.length) throw new Error("הגיבוי לא הושלם (" + problems.length + "):\n" + problems.join("\n"));
  } finally {
    lock.releaseLock();
  }
}

function token_() {
  var token = PropertiesService.getScriptProperties().getProperty("BACKUP_TOKEN");
  if (!token) throw new Error("חסר BACKUP_TOKEN בהגדרות הפרויקט (Script Properties)");
  return token.trim();
}

/** The backup folder, only while it is private: contracts must never land in a folder that is open by link. */
function folder_() {
  var id = PropertiesService.getScriptProperties().getProperty("FOLDER_ID");
  if (!id) throw new Error("צריך להריץ קודם את install");
  var folder = DriveApp.getFolderById(id);
  if (folder.isTrashed()) throw new Error("תיקיית הגיבוי נמצאת באשפה. צריך לשחזר אותה");
  if (folder.getSharingAccess() !== DriveApp.Access.PRIVATE) {
    throw new Error("תיקיית הגיבוי פתוחה למי שיש לו קישור. צריך לשנות אותה ל״מוגבל״");
  }
  return folder;
}

function list_() {
  var res = UrlFetchApp.fetch(SITE, { headers: { Authorization: "Bearer " + token_() }, muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error("האתר ענה " + res.getResponseCode());
  return JSON.parse(res.getContentText());
}

/** The stored names (the part after the last " - ") of the copies in the folder. */
function existing_(folder) {
  var have = {};
  var files = folder.getFiles();
  while (files.hasNext()) {
    var f = files.next();
    if (!f.isTrashed()) have[f.getName().split(" - ").pop()] = true;
  }
  return have;
}

function copy_(f, folder) {
  var res = UrlFetchApp.fetch(f.url, { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error("ההורדה נכשלה (" + res.getResponseCode() + ")");
  var blob = res.getBlob();
  var size = blob.getBytes().length;
  if (size !== f.size) throw new Error("ירדו " + size + " בתים במקום " + f.size);
  folder.createFile(blob.setName(f.name));
}
