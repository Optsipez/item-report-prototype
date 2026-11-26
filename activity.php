<?php
// Admin Activity Log (26-Nov-2026): one JSON line per admin action, kept outside the web
// folder in 2xlpurchase-data/admin-activity.jsonl. Written by access.php, po-upload.php and
// option-upload.php; read by the admin console (access.php ?activity=N, admin pass needed).
// Passwords are never written, only that one was set. Written for the server's PHP 5.6.
function activity_file() { return dirname(dirname(__DIR__)) . '/2xlpurchase-data/admin-activity.jsonl'; }
// $by: 'Admin' or 'Upload password'; $before / $after: the old and new value (any JSON value)
function activity_add($action, $target, $before, $after, $by) {
  $f = activity_file();
  $e = array('at' => gmdate('c'), 'by' => $by, 'ip' => isset($_SERVER['REMOTE_ADDR']) ? $_SERVER['REMOTE_ADDR'] : '', 'action' => $action, 'target' => $target, 'before' => $before, 'after' => $after);
  if (!is_dir(dirname($f))) @mkdir(dirname($f), 0700);
  @file_put_contents($f, json_encode($e) . "\n", FILE_APPEND | LOCK_EX);
  // keep it small: past ~2 MB, keep the newest 3000 lines
  if (@filesize($f) > 2000000) { $l = file($f); @file_put_contents($f, implode('', array_slice($l, -3000)), LOCK_EX); }
}
// the newest $n entries, newest first
function activity_read($n) {
  $f = activity_file();
  if (!is_file($f)) return array();
  $out = array();
  foreach (array_reverse(array_slice(file($f, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES), -$n)) as $l) { $e = json_decode($l, true); if ($e) $out[] = $e; }
  return $out;
}
