<?php
// Admin Activity Log (26-Nov-2026): one JSON line per admin action, kept outside the web
// folder in 2xlpurchase-data/admin-activity.jsonl. Written by access.php, po-upload.php and
// option-upload.php; read by the admin console (access.php ?activity=N, admin pass needed).
// Passwords are never written, only that one was set. Written for the server's PHP 5.6.
function activity_file() { return dirname(dirname(__DIR__)) . '/2xlpurchase-data/admin-activity.jsonl'; }
function jsonl_add($f, $e) {
  if (!is_dir(dirname($f))) @mkdir(dirname($f), 0700);
  @file_put_contents($f, json_encode($e) . "\n", FILE_APPEND | LOCK_EX);
  // keep it small: past ~2 MB, keep the newest 3000 lines
  if (@filesize($f) > 2000000) { $l = file($f); @file_put_contents($f, implode('', array_slice($l, -3000)), LOCK_EX); }
}
// the newest $n entries, newest first
function jsonl_read($f, $n) {
  if (!is_file($f)) return array();
  $out = array();
  foreach (array_reverse(array_slice(file($f, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES), -$n)) as $l) { $e = json_decode($l, true); if ($e) $out[] = $e; }
  return $out;
}
// $by: 'Admin' or 'Upload password'; $before / $after: the old and new value (any JSON value)
function activity_add($action, $target, $before, $after, $by) {
  jsonl_add(activity_file(), array('at' => gmdate('c'), 'by' => $by, 'ip' => isset($_SERVER['REMOTE_ADDR']) ? $_SERVER['REMOTE_ADDR'] : '', 'action' => $action, 'target' => $target, 'before' => $before, 'after' => $after));
}
function activity_read($n) { return jsonl_read(activity_file(), $n); }
// Words the Ctrl+K search didn't understand (25-Dec-2026): reported by the browser unchecked, so a file of their own --
// a flood of them can't push admin actions out of the activity log's newest 3000 lines. Read back merged with it.
function search_miss_file() { return dirname(dirname(__DIR__)) . '/2xlpurchase-data/search-miss.jsonl'; }

// Sign-in history (26-Nov-2026): every attempt, kept in 2xlpurchase-data/signin-log.jsonl.
// $place: [country, region] from geo(), or null. $src: 'server' when the server checked the
// password itself, 'browser' when the browser reported it (people still on the original
// password are checked in the browser, so those failures can only be reported from there).
function signin_file() { return dirname(dirname(__DIR__)) . '/2xlpurchase-data/signin-log.jsonl'; }
function signin_add($id, $name, $ok, $why, $place, $src) {
  $ua = isset($_SERVER['HTTP_USER_AGENT']) ? substr((string)$_SERVER['HTTP_USER_AGENT'], 0, 300) : '';
  jsonl_add(signin_file(), array('at' => gmdate('c'), 'id' => $id, 'name' => $name, 'ok' => $ok, 'why' => $why, 'country' => $place && $place[0] !== 'ZZ' ? $place[0] : '', 'region' => $place ? $place[1] : '',
    'ip' => isset($_SERVER['REMOTE_ADDR']) ? $_SERVER['REMOTE_ADDR'] : '', 'ua' => $ua, 'src' => $src));
}
