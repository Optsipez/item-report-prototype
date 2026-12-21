<?php
// Range Name Checker (js/range-names.js, user 17-Dec-2026): the list of range names buyers
// have claimed for new products, so two buyers never pick the same one. Kept in
// /home/a2xlmec/2xlpurchase-data/range-names.json (OC Home: range-names-oc.json), outside the
// web folder, so a deploy never overwrites it. It is the only list checked (user, 18-Dec-2026): it
// starts with the agreed range names (Book2 (1).xlsx, loaded as Javaid's, dated 1-Nov-2026; that list
// can hold a name twice, which the page shows as a duplicate), not the item data. An add holds an exclusive lock while it
// reads, checks and writes, so of two buyers adding the same name at once only the first gets
// it and the second is told who took it. Written for the server's PHP 5.6.
//   GET  [?biz=oc][&since=REV]           -> {"rev", "names": [{"name", "by", "id", "at"}]}  ({"rev", "same": true} if unchanged)
//   POST {"action": "add", "id", "by", "name"}    -> {"ok": true, "entry", "rev", "names"}
//                                                   or 409 {"exists": true, "entry"} when the name is taken
//   POST {"action": "remove", "id", "name"}       -> Javaid (3111) only
// Bulk (admin console, js/admin.js, user 21-Dec-2026), each with the admin's pass "token" from access.php:
//   POST {"token", "action": "bulkAdd", "file", "names": []}    -> adds the names not on the list yet, by "Admin", "src": "list"
//   POST {"token", "action": "bulkRemove", "file", "names": []} -> takes the names off, every copy of each
//   POST {"token", "action": "bulkUndo"} -> takes back the last bulk change only (range-names-undo.json); claims made since stay
//   POST {"token", "action": "bulkLast"} -> that last change: {"last": {"type", "n", "at", "file"} or null}
// Names match ignoring case and repeated spaces. Like the sign-in, the employee ID is the
// browser's word for it: a gate, not real security.
header('Content-Type: application/json');
require __DIR__ . '/activity.php';
header('Cache-Control: no-store');
$HOME = dirname(dirname(__DIR__));
$OC = isset($_GET['biz']) && $_GET['biz'] === 'oc';
$FILE = $HOME . '/2xlpurchase-data/range-names' . ($OC ? '-oc' : '') . '.json';
$REMOVERS = array('3111');   // Javaid

function done($code, $body) { http_response_code($code); echo json_encode($body); exit; }
function clean($s) { return trim(preg_replace('/\s+/u', ' ', (string)$s)); }
function key_of($s) { return function_exists('mb_strtolower') ? mb_strtolower(clean($s), 'UTF-8') : strtolower(clean($s)); }
function read_list($fh) {
  rewind($fh); $txt = stream_get_contents($fh);
  $d = $txt ? json_decode($txt, true) : null;
  if (!is_array($d) || !isset($d['names']) || !is_array($d['names'])) $d = array('rev' => 0, 'names' => array());
  return $d;
}
function write_list($fh, $d) {
  $txt = json_encode($d);
  if ($txt === false || !ftruncate($fh, 0)) done(500, array('error' => 'Could not save on the server'));
  rewind($fh);
  if (fwrite($fh, $txt) === false) done(500, array('error' => 'Could not save on the server'));
  fflush($fh);
}
function open_list($FILE, $lock) {
  $fh = @fopen($FILE, 'c+');
  if (!$fh) done(500, array('error' => 'Could not open the range name list on the server'));
  flock($fh, $lock);
  return $fh;
}
function name_ok($name) {
  $len = function_exists('mb_strlen') ? mb_strlen($name, 'UTF-8') : strlen($name);
  return $len >= 1 && $len <= 60 && !preg_match('/[<>"\\\\\x00-\x1F]/', $name);
}
// The admin's pass, as access.php keeps it (hashed, 12 hours)
function need_admin($in, $file) {
  $fh = @fopen($file, 'r'); $d = null;
  if ($fh) { flock($fh, LOCK_SH); $d = json_decode(stream_get_contents($fh), true); flock($fh, LOCK_UN); fclose($fh); }
  $p = isset($in['token']) && is_string($in['token']) && $in['token'] !== '' ? hash('sha256', $in['token']) : '';
  if ($p === '' || !isset($d['adminPasses'][$p]) || $d['adminPasses'][$p] < time()) done(401, array('error' => 'Your admin sign-in has expired. Log out and sign in again.'));
}

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
  $fh = open_list($FILE, LOCK_SH); $d = read_list($fh); flock($fh, LOCK_UN); fclose($fh);
  if (isset($_GET['since']) && (int)$_GET['since'] === (int)$d['rev']) done(200, array('rev' => $d['rev'], 'same' => true));
  done(200, $d);
}
if ($_SERVER['REQUEST_METHOD'] !== 'POST') done(405, array('error' => 'Method not allowed'));
$in = json_decode(file_get_contents('php://input'), true);
if (!is_array($in)) done(400, array('error' => 'Bad request'));
$action = isset($in['action']) ? $in['action'] : '';

if (in_array($action, array('bulkAdd', 'bulkRemove', 'bulkUndo', 'bulkLast'), true)) {
  need_admin($in, $HOME . '/2xlpurchase-access.json');
  $UNDO = $HOME . '/2xlpurchase-data/range-names-undo' . ($OC ? '-oc' : '') . '.json';
  $B = $OC ? ' (OC Home)' : ' (2XL)';
  $sum = function ($u) { return $u ? array('type' => $u['type'], 'n' => count($u['names']), 'at' => $u['at'], 'file' => $u['file']) : null; };
  // for the Activity Log: how many, and the first 50 by name
  $brief = function ($l, $what) { $n = array_map(function ($e) { return $e['name']; }, array_slice($l, 0, 50)); if (count($l) > 50) $n[] = '…'; return array($what => count($l), 'Names' => $n); };
  $fh = open_list($FILE, LOCK_EX); $d = read_list($fh);
  $undo = is_file($UNDO) ? json_decode(file_get_contents($UNDO), true) : null;
  if ($action === 'bulkLast') done(200, array('last' => $sum($undo)));
  $have = array(); foreach ($d['names'] as $e) $have[key_of($e['name'])] = 1;

  if ($action === 'bulkUndo') {
    if (!$undo) done(400, array('error' => 'There is no bulk change to undo'));
    $n = 0;
    if ($undo['type'] === 'add') {   // the names it added, unless someone has removed them since
      $mine = array(); foreach ($undo['names'] as $e) $mine[key_of($e['name'])] = 1;
      $keep = array(); foreach ($d['names'] as $e) { if ($e['id'] === 'ADMIN' && $e['at'] === $undo['at'] && isset($mine[key_of($e['name'])])) $n++; else $keep[] = $e; }
      $d['names'] = $keep;
    } else foreach ($undo['names'] as $e) if (!isset($have[key_of($e['name'])])) { $d['names'][] = $e; $n++; }   // unless claimed again since
    $d['rev'] = (int)$d['rev'] + 1;
    write_list($fh, $d); unlink($UNDO); flock($fh, LOCK_UN); fclose($fh);
    activity_add('Range names bulk ' . ($undo['type'] === 'add' ? 'upload' : 'remove') . ' undone' . $B, $undo['file'], null, array($undo['type'] === 'add' ? 'Names taken off again' : 'Names put back' => $n), 'Admin');
    done(200, array('ok' => true, 'type' => $undo['type'], 'n' => $n, 'of' => count($undo['names'])));
  }

  if (!isset($in['names']) || !is_array($in['names']) || !$in['names']) done(400, array('error' => 'There are no names in the list'));
  if (count($in['names']) > 20000) done(400, array('error' => 'At most 20,000 names at a time'));
  $want = array(); $bad = 0;
  foreach ($in['names'] as $x) { $x = is_string($x) ? clean($x) : ''; if (!name_ok($x)) $bad++; elseif (!isset($want[key_of($x)])) $want[key_of($x)] = $x; }
  $at = gmdate('c'); $hit = array();
  $src = clean(isset($in['file']) && is_string($in['file']) ? $in['file'] : ''); $src = $src === '' ? 'Typed list' : (function_exists('mb_substr') ? mb_substr($src, 0, 120, 'UTF-8') : substr($src, 0, 120));
  if ($action === 'bulkAdd') {
    foreach ($want as $k => $x) if (!isset($have[$k])) $d['names'][] = $hit[] = array('name' => $x, 'by' => 'Admin', 'id' => 'ADMIN', 'at' => $at, 'src' => 'list');
    $other = count($want) - count($hit);   // already on the list
  } else {
    $keep = array(); foreach ($d['names'] as $e) { if (isset($want[key_of($e['name'])])) $hit[] = $e; else $keep[] = $e; }
    $d['names'] = $keep; $other = count(array_diff_key($want, $have));   // not on the list
  }
  if ($hit) {
    $txt = json_encode(array('type' => $action === 'bulkAdd' ? 'add' : 'remove', 'at' => $at, 'file' => $src, 'names' => $hit));
    if ($txt === false || file_put_contents($UNDO . '.tmp', $txt, LOCK_EX) === false || !rename($UNDO . '.tmp', $UNDO)) done(500, array('error' => 'Could not save on the server, so nothing was changed'));
    $d['rev'] = (int)$d['rev'] + 1;
    write_list($fh, $d);
    activity_add($action === 'bulkAdd' ? 'Range names bulk upload' . $B : 'Range names removed in bulk' . $B, $src, $action === 'bulkAdd' ? null : $brief($hit, 'Names removed'), $action === 'bulkAdd' ? $brief($hit, 'Names added') : null, 'Admin');
  }
  flock($fh, LOCK_UN); fclose($fh);
  done(200, array('ok' => true, 'n' => count($hit), 'other' => $other, 'bad' => $bad));
}
$id = strtoupper(trim(isset($in['id']) ? (string)$in['id'] : ''));
$name = clean(isset($in['name']) ? $in['name'] : '');
if ($id === '' || strlen($id) > 40) done(400, array('error' => 'Please sign in again'));
if (!name_ok($name)) done(400, array('error' => 'A range name is 1 to 60 characters, without < > " or \\'));
$k = key_of($name);
$biz = $OC ? ' (OC Home)' : ' (2XL)';

if ($action === 'add') {
  $by = clean(isset($in['by']) ? $in['by'] : '');
  if ($by === '') $by = $id;
  $by = function_exists('mb_substr') ? mb_substr($by, 0, 60, 'UTF-8') : substr($by, 0, 60);
  $fh = open_list($FILE, LOCK_EX); $d = read_list($fh);
  foreach ($d['names'] as $e) if (key_of($e['name']) === $k) { flock($fh, LOCK_UN); fclose($fh); done(409, array('exists' => true, 'entry' => $e)); }
  $entry = array('name' => $name, 'by' => $by, 'id' => $id, 'at' => gmdate('c'));
  $d['names'][] = $entry; $d['rev'] = (int)$d['rev'] + 1;
  write_list($fh, $d); flock($fh, LOCK_UN); fclose($fh);
  activity_add('Range name added' . $biz, $name, null, null, $by . ' (' . $id . ')');
  done(200, array('ok' => true, 'entry' => $entry, 'rev' => $d['rev'], 'names' => $d['names']));
}
if ($action === 'remove') {
  if (!in_array($id, $REMOVERS, true)) done(403, array('error' => 'Only Javaid can remove a range name'));
  $fh = open_list($FILE, LOCK_EX); $d = read_list($fh);
  $keep = array(); $gone = null;
  foreach ($d['names'] as $e) { if ($gone === null && key_of($e['name']) === $k) $gone = $e; else $keep[] = $e; }
  if ($gone === null) { flock($fh, LOCK_UN); fclose($fh); done(404, array('error' => 'That range name is not on the list any more')); }
  $d['names'] = $keep; $d['rev'] = (int)$d['rev'] + 1;
  write_list($fh, $d); flock($fh, LOCK_UN); fclose($fh);
  activity_add('Range name removed' . $biz, $gone['name'], $gone, null, 'Javaid (' . $id . ')');
  done(200, array('ok' => true, 'rev' => $d['rev'], 'names' => $d['names']));
}
done(400, array('error' => 'Bad request'));
