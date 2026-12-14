<?php
// Admin's Upload Option CDGSP screen (js/option-upload.js): the benchmark options
// per PUDA, uploaded by hand when the sheet changes. The browser reads the sheet
// and sends [PUDA Code, PUDA Desc, Benchmark] rows; this file checks them and
// keeps them. The Option Count page reads them with GET ?data=1. Same upload
// password and data folder as po-upload.php. Written for the server's PHP 5.6.
//   GET          -> what is live now (name, when, rows)
//   GET ?data=1  -> the rows themselves
//   POST {"password", "action": "apply", "name", "rows"} -> puts them live
//   POST {"password", "action": "undo"} -> back to the previous upload
// ?biz=oc (14-Dec-2026): OC Home's own copy, option-bench-oc.json.
header('Content-Type: application/json');
require __DIR__ . '/activity.php';
header('Cache-Control: no-store');
$DIR = dirname(dirname(__DIR__)) . '/2xlpurchase-data';
$OC = isset($_GET['biz']) && $_GET['biz'] === 'oc'; $BIZL = $OC ? ' (OC Home)' : '';
$FILE = $DIR . '/option-bench' . ($OC ? '-oc' : '') . '.json'; $HASH = $DIR . '/upload-pw.hash';

function done($code, $body) { http_response_code($code); echo json_encode($body); exit; }
function put($file, $text) {   // all or nothing
  $tmp = $file . '.tmp';
  if (file_put_contents($tmp, $text, LOCK_EX) === false || !rename($tmp, $file)) done(500, array('error' => 'Could not save on the server'));
}
function s200($v) { return substr(trim((string)$v), 0, 200); }
$cur = is_file($FILE) ? json_decode(file_get_contents($FILE), true) : null;

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
  if (isset($_GET['data'])) done(200, $cur ? $cur['rows'] : array());
  done(200, array('ready' => is_file($HASH), 'canUndo' => is_file($FILE . '.prev'),
    'live' => $cur ? array('name' => $cur['name'], 'at' => $cur['at'], 'rows' => count($cur['rows'])) : null));
}
$in = json_decode(file_get_contents('php://input'), true);
if (!is_array($in)) done(400, array('error' => 'Bad request'));
if (!is_file($HASH)) done(503, array('error' => 'The upload password has not been set up on the server yet'));
if (!isset($in['password']) || !password_verify((string)$in['password'], trim(file_get_contents($HASH)))) { sleep(1); done(403, array('error' => 'Wrong upload password')); }
$action = isset($in['action']) ? $in['action'] : '';

if ($action === 'undo') {
  if (!is_file($FILE . '.prev')) done(400, array('error' => 'There is no earlier upload to go back to'));
  if (trim(file_get_contents($FILE . '.prev')) === '') unlink($FILE); else put($FILE, file_get_contents($FILE . '.prev'));
  unlink($FILE . '.prev');
  activity_add('Option CDGSP upload undone' . $BIZL, '', null, is_file($FILE) ? array('PUDAs' => count(json_decode(file_get_contents($FILE), true)['rows'])) : 'none', 'Upload password');
  done(200, array('ok' => true));
}
if ($action !== 'apply') done(400, array('error' => 'Bad request'));
$rows = isset($in['rows']) ? $in['rows'] : null;
if (!is_array($rows) || count($rows) > 20000) done(400, array('error' => 'The benchmark rows are not usable'));
$out = array();
foreach ($rows as $r) {
  if (!is_array($r) || s200(isset($r[0]) ? $r[0] : '') === '' || !(isset($r[2]) && (is_int($r[2]) || is_float($r[2])))) continue;
  $out[] = array(s200($r[0]), s200(isset($r[1]) ? $r[1] : ''), $r[2]);
}
if (!$out) done(400, array('error' => 'No PUDA benchmarks found in the file'));
if (!is_dir($DIR) && !mkdir($DIR, 0700)) done(500, array('error' => 'Could not save on the server'));
put($FILE . '.prev', is_file($FILE) ? file_get_contents($FILE) : '');   // empty: there was no upload before this
put($FILE, json_encode(array('name' => s200(isset($in['name']) ? $in['name'] : ''), 'at' => gmdate('c'), 'rows' => $out)));
activity_add('Option CDGSP put live' . $BIZL, s200(isset($in['name']) ? $in['name'] : ''), $cur ? array('file' => $cur['name'], 'PUDAs' => count($cur['rows'])) : null, array('PUDAs' => count($out)), 'Upload password');
done(200, array('ok' => true, 'rows' => count($out)));
