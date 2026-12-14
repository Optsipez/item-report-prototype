<?php
// Admin's Upload PO Data screen (js/po-upload.js): PO Data from IT and Logistics
// Status from the logistics team, each uploaded when it comes. The browser reads
// the spreadsheet and sends plain rows; this file checks them and works out PO
// lines the way tools/pologic.py does, using the last copy of whichever sheet
// was not sent. It only ever writes data it built itself with json_encode, so
// an upload can't put code into the app. Written for the server's PHP 5.6.
//   GET -> what is live now and when each sheet was last uploaded
//   POST {"password", "action": "preview"|"apply", "po": {"name", "asOf", "rows"}, "log": {"name", "rows"}}
//        (po, log or both) -> before/after figures; apply also puts it live
//   POST {"password", "action": "undo"} -> back to the previous upload
//   POST {"password", "action": "password", "newPassword"}
// Kept in /home/a2xlmec/2xlpurchase-data/, outside the web folder, so a deploy
// never overwrites an upload; po-data.php serves whichever data is newer.
// The password is only here, hashed, not in the app's code like the logins.
// ?biz=oc (14-Dec-2026): OC Home's own copies (po-raw-oc.json, po-data-oc.js, against
// oc/js/po-data.js); same upload password.
header('Content-Type: application/json');
require __DIR__ . '/activity.php';
header('Cache-Control: no-store');
$HOME = dirname(dirname(__DIR__));
$DIR = $HOME . '/2xlpurchase-data';
$OC = isset($_GET['biz']) && $_GET['biz'] === 'oc'; $SFX = $OC ? '-oc' : ''; $BIZL = $OC ? ' (OC Home)' : '';
$RAW = $DIR . '/po-raw' . $SFX . '.json'; $LIVE = $DIR . '/po-data' . $SFX . '.js'; $HASH = $DIR . '/upload-pw.hash';
$REPO = __DIR__ . ($OC ? '/oc/js/po-data.js' : '/js/po-data.js');

function done($code, $body) { http_response_code($code); echo json_encode($body); exit; }
function asof($file) {
  if (!is_file($file)) return '';
  return preg_match("/const DATA_AS_OF = '([\\d-]+)'/", file_get_contents($file, false, null, 0, 4096), $m) ? $m[1] : '';
}
function live_file($LIVE, $REPO) { return asof($LIVE) !== '' && asof($LIVE) >= asof($REPO) ? $LIVE : $REPO; }
function put($file, $text) {   // all or nothing
  $tmp = $file . '.tmp';
  if (file_put_contents($tmp, $text, LOCK_EX) === false || !rename($tmp, $file)) done(500, array('error' => 'Could not save on the server'));
}
function raw_read($RAW) { $r = is_file($RAW) ? json_decode(file_get_contents($RAW), true) : null; return is_array($r) ? $r : array(); }

// SetUp's status table, as in tools/pologic.py
function status_of($s) { static $m = array('Under Proces' => 'Pending', 'Short Ship' => 'Pending', 'Next Booking' => 'Pending'); return isset($m[$s]) ? $m[$s] : $s; }
// Excel's ROUND as tools/stocklogic.py's xl_round does it: on the number's shortest
// exact decimal form, .5 going away from zero (PHP's round() nudges some values first)
function xl_round($x, $d) {
  foreach (array(15, 16, 17) as $p) { $s = sprintf('%.' . $p . 'g', $x); if ((float)$s === (float)$x) break; }
  if (stripos($s, 'e') !== false) $s = sprintf('%.6F', $x);
  $neg = $s[0] === '-'; if ($neg) $s = substr($s, 1);
  $dot = strpos($s, '.');
  if ($dot === false || strlen($s) - $dot - 1 <= $d) return (float)$x;
  $cut = substr($s, 0, $dot + 1 + $d); $next = (int)$s[$dot + 1 + $d];
  $v = (float)rtrim($cut, '.');
  if ($next >= 5) $v += pow(10, -$d);
  $v = (float)number_format($v, $d, '.', '');
  return $neg ? -$v : $v;
}
function s200($v) { return substr(trim((string)$v), 0, 200); }
function date_or_null($v) {
  if ($v === null || $v === '') return null;
  if (!is_string($v) || !preg_match('/^\d{4}-\d\d-\d\d$/', $v)) done(400, array('error' => 'A date in the file could not be read'));
  return $v;
}
function num_or_null($v) { return is_int($v) || is_float($v) ? $v : null; }
function clean_po($rows) {
  if (!is_array($rows) || count($rows) > 60000) done(400, array('error' => 'The PO rows are not usable'));
  $out = array();
  foreach ($rows as $r) {
    if (!is_array($r) || s200(isset($r['po']) ? $r['po'] : '') === '') continue;
    $o = array();
    foreach (array('po', 'item', 'desc', 'cpc', 'vendor', 'dept', 'cat', 'terr', 'cont', 'porto', 'portd') as $k) $o[$k] = s200(isset($r[$k]) ? $r[$k] : '');
    foreach (array('created', 'ship', 'rev', 'arr') as $k) $o[$k] = date_or_null(isset($r[$k]) ? $r[$k] : null);
    foreach (array('qty', 'fob') as $k) $o[$k] = num_or_null(isset($r[$k]) ? $r[$k] : null);
    $out[] = $o;
  }
  if (!$out) done(400, array('error' => 'No PO lines found in the file'));
  return $out;
}
function clean_log($rows) {   // [PO No, status, New ETD, New ETA, Correction]
  if (!is_array($rows) || count($rows) > 60000) done(400, array('error' => 'The logistics rows are not usable'));
  $out = array();
  foreach ($rows as $r) {
    if (!is_array($r) || s200(isset($r[0]) ? $r[0] : '') === '') continue;
    $out[] = array(s200($r[0]), s200(isset($r[1]) ? $r[1] : ''), date_or_null(isset($r[2]) ? $r[2] : null), date_or_null(isset($r[3]) ? $r[3] : null), num_or_null(isset($r[4]) ? $r[4] : null));
  }
  if (!$out) done(400, array('error' => 'No logistics rows found in the file'));
  return $out;
}
// First entry per PO wins, as VLOOKUP does. PO No minus the "Correction" trailing
// characters (split shipments like PO-20453-2), else any "-n" after PO-#####.
function logistics($rows) {
  $out = array();
  foreach ($rows as $r) {
    $po = $r[4] ? substr($r[0], 0, strlen($r[0]) - (int)$r[4]) : preg_replace('/^(PO-\d+)-\d+$/', '$1', $r[0]);
    if (!isset($out[$po])) $out[$po] = array($r[1], $r[2], $r[3]);
  }
  return $out;
}
function build($po_rows, $log_rows, $asOf) {
  $log = logistics($log_rows);
  $lines = array(); $created = array(); $ship = array(); $noLog = array();
  foreach ($po_rows as $r) {
    $po = $r['po']; $L = isset($log[$po]) ? $log[$po] : null;
    if (!$L) $noLog[$po] = 1;
    $status = status_of($L ? $L[0] : 'Pending');
    $etd = $L && $L[1] ? $L[1] : ($r['rev'] ? $r['rev'] : $r['ship']);
    $eta = $L && $L[2] ? $L[2] : $r['arr'];
    $q = $r['qty'] === null ? 0 : $r['qty'];
    $cost = $r['fob'] !== null && $r['qty'] !== null ? xl_round($r['fob'] * $r['qty'], 2) : 0;
    $lines[] = array($po, $r['item'], preg_replace('/\s+/', ' ', $r['desc']), xl_round($q, 0), $eta, $r['vendor'], $r['dept'], $r['cat'], $r['cpc'], $cost);
    if ($r['created'] && (!isset($created[$po]) || $r['created'] < $created[$po])) $created[$po] = $r['created'];
    if (!isset($ship[$po])) $ship[$po] = array($etd, null, $status, $r['terr'], $r['cont'], $r['porto'], strtoupper($r['portd']), $L ? $L[0] : '');   // [7] logistics' own status, '' = not in their file
  }
  foreach ($lines as &$l) { if ($l[3] == (int)$l[3]) $l[3] = (int)$l[3]; if ($l[9] == (int)$l[9]) $l[9] = (int)$l[9]; }
  unset($l);
  return array('lines' => $lines, 'created' => $created, 'ship' => $ship, 'noLog' => count($noLog), 'asOf' => $asOf);
}
function js_text($b, $note) {
  return "/* ============================================================\n" .
    "   OPEN PURCHASE ORDERS -- uploaded by the admin. " . str_replace('*/', '', $note) . "\n" .
    "   Same format as js/po-data.js, built by po-upload.php. One row per PO line:\n" .
    "   [PO No, Item Code, Description, PO Qty, Fnl ETA, Vendor Code, Department,\n" .
    "    Category, CPC, PO Cost]\n" .
    "   ============================================================ */\n" .
    "const DATA_AS_OF = '" . $b['asOf'] . "';\n" .
    "const PO_LINES = " . json_encode($b['lines']) . ";\n" .
    "/* PO Creation Date per PO (earliest if a PO has several). */\n" .
    "const PO_CREATED = " . json_encode((object)$b['created']) . ";\n" .
    "/* Per PO: [Fnl ETD, (unused), Status, Territory, Container Size, Port Origin, Port Of Discharge]. */\n" .
    "const PO_SHIP = " . json_encode((object)$b['ship']) . ";\n";
}
// Headline figures; a cancelled PO stays listed but doesn't count, as in the app
function figures($lines, $ship) {
  $f = array('lines' => count($lines), 'pos' => count($ship), 'qty' => 0, 'cost' => 0, 'status' => array());
  foreach ($ship as $s) { $k = $s[2] === '' ? '(blank)' : $s[2]; $f['status'][$k] = (isset($f['status'][$k]) ? $f['status'][$k] : 0) + 1; }
  foreach ($lines as $l) { if ($ship[$l[0]][2] !== 'Cancelled') { $f['qty'] += $l[3]; $f['cost'] += $l[9]; } }
  $f['cost'] = round($f['cost'], 2);
  return $f;
}
function figures_of_file($file) {
  $t = file_get_contents($file);
  if (!preg_match('/const PO_LINES = (\[.*?\]);\n/s', $t, $a) || !preg_match('/const PO_SHIP = (\{.*?\});\n/s', $t, $b)) return null;
  return figures(json_decode($a[1], true), json_decode($b[1], true));
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
  $raw = raw_read($RAW);
  done(200, array('ready' => is_file($HASH), 'asOf' => asof(live_file($LIVE, $REPO)), 'uploaded' => live_file($LIVE, $REPO) === $LIVE, 'canUndo' => is_file($LIVE . '.prev'),
    'po' => isset($raw['po']) ? array('name' => $raw['po']['name'], 'at' => $raw['po']['at'], 'asOf' => $raw['po']['asOf'], 'rows' => count($raw['po']['rows'])) : null,
    'log' => isset($raw['log']) ? array('name' => $raw['log']['name'], 'at' => $raw['log']['at'], 'rows' => count($raw['log']['rows'])) : null));
}
$in = json_decode(file_get_contents('php://input'), true);
if (!is_array($in)) done(400, array('error' => 'Bad request'));
if (!is_file($HASH)) done(503, array('error' => 'The upload password has not been set up on the server yet'));
if (!isset($in['password']) || !password_verify((string)$in['password'], trim(file_get_contents($HASH)))) { sleep(1); done(403, array('error' => 'Wrong upload password')); }
$action = isset($in['action']) ? $in['action'] : '';

if ($action === 'password') {
  $new = isset($in['newPassword']) ? (string)$in['newPassword'] : '';
  if (strlen($new) < 8) done(400, array('error' => 'Use at least 8 characters'));
  put($HASH, password_hash($new, PASSWORD_DEFAULT));
  activity_add('Upload password changed', '', null, null, 'Upload password');
  done(200, array('ok' => true));
}
if ($action === 'undo') {
  if (!is_file($LIVE . '.prev')) done(400, array('error' => 'There is no earlier upload to go back to'));
  if (trim(file_get_contents($LIVE . '.prev')) === '') unlink($LIVE); else put($LIVE, file_get_contents($LIVE . '.prev'));
  if (is_file($RAW . '.prev')) put($RAW, file_get_contents($RAW . '.prev'));
  unlink($LIVE . '.prev'); if (is_file($RAW . '.prev')) unlink($RAW . '.prev');
  activity_add('PO upload undone' . $BIZL, '', null, figures_of_file(live_file($LIVE, $REPO)), 'Upload password');
  done(200, array('ok' => true, 'asOf' => asof(live_file($LIVE, $REPO))));
}
if ($action !== 'preview' && $action !== 'apply') done(400, array('error' => 'Bad request'));
$hasPo = isset($in['po']); $hasLog = isset($in['log']);
if (!$hasPo && !$hasLog) done(400, array('error' => 'Nothing to upload'));
$raw = raw_read($RAW);
$now = gmdate('c');
if ($hasPo) {
  $asOf = isset($in['po']['asOf']) ? (string)$in['po']['asOf'] : '';
  if (!preg_match('/^\d{4}-\d\d-\d\d$/', $asOf)) done(400, array('error' => 'Pick the date of the PO file'));
  $raw['po'] = array('name' => s200(isset($in['po']['name']) ? $in['po']['name'] : ''), 'at' => $now, 'asOf' => $asOf, 'rows' => clean_po(isset($in['po']['rows']) ? $in['po']['rows'] : null));
}
if ($hasLog) $raw['log'] = array('name' => s200(isset($in['log']['name']) ? $in['log']['name'] : ''), 'at' => $now, 'rows' => clean_log(isset($in['log']['rows']) ? $in['log']['rows'] : null));
if (!isset($raw['po'])) done(400, array('error' => 'Upload a PO Data file first: there are no PO lines on the server to apply this to'));
if (!isset($raw['log'])) done(400, array('error' => 'Upload a Logistics Status file too: PO status and new dates come from it'));
// A full data import can be newer than the last uploaded PO file: statuses must not bring old lines back
if (!$hasPo && asof($REPO) > $raw['po']['asOf']) done(409, array('error' => 'The PO lines on the site (' . asof($REPO) . ') are newer than the last uploaded PO file (' . $raw['po']['asOf'] . '). Upload the current PO Data file with this.'));
$b = build($raw['po']['rows'], $raw['log']['rows'], $raw['po']['asOf']);
$after = figures($b['lines'], $b['ship']);
$items = array_values(array_unique(array_map(function ($l) { return $l[1]; }, $b['lines'])));
$out = array('before' => figures_of_file(live_file($LIVE, $REPO)), 'after' => $after, 'noLog' => $b['noLog'], 'asOf' => $b['asOf'], 'items' => $items);
if ($action === 'apply') {
  if (!is_dir($DIR) && !mkdir($DIR, 0700)) done(500, array('error' => 'Could not save on the server'));
  put($LIVE . '.prev', is_file($LIVE) ? file_get_contents($LIVE) : '');   // empty: there was no upload before this
  if (is_file($RAW)) put($RAW . '.prev', file_get_contents($RAW));
  put($RAW, json_encode($raw));
  put($LIVE, js_text($b, 'PO file: ' . $raw['po']['name'] . ' | Logistics file: ' . $raw['log']['name'] . ' | ' . $now));
  $out['applied'] = true;
  $fig = function ($f) { return $f ? array_intersect_key($f, array('lines' => 1, 'pos' => 1, 'qty' => 1, 'cost' => 1)) : null; };
  activity_add('PO upload put live' . $BIZL, trim(($hasPo ? 'PO: ' . $raw['po']['name'] : '') . ($hasLog ? ' Logistics: ' . $raw['log']['name'] : '')), $fig($out['before']), $fig($after), 'Upload password');
}
done(200, $out);
