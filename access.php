<?php
// Who may sign in, with what password, and where they last signed in from:
// the admin's User Access screen (js/auth.js). Stores users the admin has added
// or removed, the switched-off IDs, passwords the admin has set (hashed, never
// readable; an added user's password lives here too), each person's
// last sign-in (time, country, emirate/state) and alerts for sign-ins from
// outside the UAE, in a file outside the web folder, so a deploy never
// overwrites it and it can't be downloaded. Anyone without a changed password
// still signs in with the one in js/auth.js. The admin's password is only on the
// server (hashed, /home/a2xlmec/2xlpurchase-data/admin-pw.hash): signing in gets a
// 12-hour pass, and the changes below need that pass. Written for the server's PHP 5.6.
//   GET ?id=X  -> {"allowed": true|false, "vendor", "export"} (vendor/export: true|false
//                  when the admin set them, null = the role's default)
//   GET        -> {"blocked": [ids], "changed": [ids with a changed password], "last": {id: sign-in},
//                  "users": [added users], "removed": [removed IDs], "perms": {id: {vendor, export}}}
//   GET ?alerts=N -> {"alerts": [sign-ins from outside the UAE numbered above N]}
//   POST {"action": "login", "id", "password"} -> {"allowed", "changed", "ok", "removed", "user"}
//        (ok: the password matches the changed one; null when not changed.
//         user: an added user's details, only once the password matches)
//   POST {"token", "action": "addUser", "id", "name", "role", "title", "userPassword", "biz"} -> admin only (biz "oc" = an OC Home person)
//        (title: a role name the admin typed, only shown; access follows "role")
//   POST {"token", "action": "removeUser", "id"} -> admin only
//   POST {"action": "adminPassword", "password", "newPassword"} -> changes the admin's
//        password, needs the current one; every open admin pass stops working
//   POST {"action": "signedin", "id"}      -> records where this sign-in came from
//   POST {"action": "signinFailed", "id", "why"} -> the browser reports a failed sign-in it
//        caught itself (sign-in history; server-checked failures are logged on the server)
//   POST {"action": "searchMiss", "id", "biz", "text", "words": [..]} -> words the Ctrl+K search didn't understand,
//        for the Activity Log (js/smart-search.js, once per sentence a session; lengths capped; kept in
//        search-miss.jsonl, read back with ?activity=N)
//   GET ?signins=N&token=T -> the newest N sign-in attempts (admin pass needed)
//   POST {"token", "id", "allowed"}     -> switches one person, admin only
//   POST {"token", "action": "perm", "id", "key": "vendor"|"export"|"fob"|"lcost"|"cogs", "value"} -> sees vendor
//        names / may export / sees FOB / sees L-Cost, admin only
//   POST {"token", "action": "view", "id", "off": [keys]} -> Page Access: the sheets / tables
//        switched off for one person (keys from ACC_TREE in js/auth.js), admin only; GET ?id=X
//        returns them as "off", GET returns everyone's as "view"
//   POST {"token", "action": "refreshNow", "what"} -> asks the data refresh to run now, admin only;
//        what: 'all' (default) or one OneDrive file / picture folder (tools/auto_refresh.py ONLY)
//        (writes 2xlpurchase-data/refresh-request.json; tools/auto_refresh.py picks it up)
//   GET ?activity=N&token=T -> the newest N admin activity entries (admin pass needed)
//   GET ?refresh=1 -> {"request": time of a request not picked up yet, or null}
//   POST {"token", "id", "newPassword"} -> sets one person's password, admin only;
//        "" puts them back on the password in js/auth.js
// Places come from DB-IP's free IP to City Lite (tools/geo_build.py), kept in
// /home/a2xlmec/2xlpurchase-geo/. IPv4 only; anything else records as unknown.
header('Content-Type: application/json');
require __DIR__ . '/activity.php';
header('Cache-Control: no-store');
$ADMIN_HASH = dirname(dirname(__DIR__)) . '/2xlpurchase-data/admin-pw.hash';
$ADMIN_PASS_HOURS = 12;
$HOME = dirname(dirname(__DIR__));
$file = $HOME . '/2xlpurchase-access.json';
// Page Access keys a new buyer starts switched off: the old "no vendor names for buyers" default
$BUYER_OFF = array('all.c.vendorname', 'podata.c.vendorname', 'lookup.f.vendorname', 'trip.vendorname', 'gallery.vendorname', 'compare.vendorname', 'compare.m.cost', 'compare.m.gm',
  'dashboard.vendorname', 'simpim.vendorname', 'options.vendorname', 'sales.vendorname', 'sales.cogs');
$REFRESH_REQ = $HOME . '/2xlpurchase-data/refresh-request.json';
$data = is_file($file) ? json_decode(file_get_contents($file), true) : array();
if (!is_array($data)) $data = array();
if (!isset($data['blocked'])) $data = array('blocked' => array_values($data));   // the old file was just the blocked list
foreach (array('passwords', 'last', 'alerts', 'users', 'removed', 'adminPasses', 'perms', 'view') as $k) if (!isset($data[$k]) || !is_array($data[$k])) $data[$k] = array();

function done($code, $body) { http_response_code($code); echo json_encode($body); exit; }
function norm($v) { return strtoupper(trim((string)$v)); }
function summary($data) { return array('blocked' => $data['blocked'], 'changed' => array_map('strval', array_keys($data['passwords'])), 'last' => (object)$data['last'], 'users' => array_values($data['users']), 'removed' => $data['removed'], 'perms' => (object)$data['perms'], 'view' => (object)$data['view']); }
// Vendor names / export as the admin set them; null where not set (the app uses the role's default)
function perms($data, $id) { $p = isset($data['perms'][$id]) ? $data['perms'][$id] : array(); $out = array(); foreach (array('vendor', 'export', 'fob', 'lcost', 'cogs') as $k) $out[$k] = isset($p[$k]) ? $p[$k] : null;
  $out['off'] = isset($data['view'][$id]) ? array_values($data['view'][$id]) : array(); return $out; }
function admin_ok($file, $pw) { return is_file($file) && password_verify((string)$pw, trim(file_get_contents($file))); }
function save($file, $data) { if (file_put_contents($file, json_encode($data), LOCK_EX) === false) done(500, array('error' => 'Could not save on the server')); }
// [country code, emirate/state] for an IPv4 address: binary search over 6-byte
// records (first address, place number), the last one starting at or below it
function geo($dir, $ip) {
  $n = ip2long($ip);
  $f = $n === false ? false : @fopen($dir . '/ipv4.bin', 'rb');
  if (!$f) return null;
  $lo = 0; $hi = (int)(filesize($dir . '/ipv4.bin') / 6) - 1; $n = $n & 0xFFFFFFFF;
  while ($lo < $hi) {
    $mid = (int)(($lo + $hi + 1) / 2);
    fseek($f, $mid * 6); $r = unpack('Nstart', fread($f, 4));
    if (($r['start'] & 0xFFFFFFFF) <= $n) $lo = $mid; else $hi = $mid - 1;
  }
  fseek($f, $lo * 6 + 4); $p = unpack('nplace', fread($f, 2)); fclose($f);
  $locs = json_decode(file_get_contents($dir . '/locs.json'), true);
  return isset($locs[$p['place']]) ? $locs[$p['place']] : null;
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
  $in = json_decode(file_get_contents('php://input'), true);
  if (!is_array($in)) done(400, array('error' => 'Bad request'));
  $id = norm(isset($in['id']) ? $in['id'] : '');
  $action = isset($in['action']) ? $in['action'] : '';
  if ($action === 'login' && $id === 'ADMIN') {
    if (!admin_ok($ADMIN_HASH, isset($in['password']) ? $in['password'] : '')) { activity_add('Admin sign-in failed (wrong password)', '', null, null, 'Someone'); signin_add('ADMIN', 'Admin', false, 'wrong password', geo($HOME . '/2xlpurchase-geo', $_SERVER['REMOTE_ADDR']), 'server'); sleep(1); done(200, array('allowed' => true, 'changed' => true, 'ok' => false, 'removed' => false)); }
    activity_add('Admin signed in', '', null, null, 'Admin');
    $token = bin2hex(openssl_random_pseudo_bytes(32));
    foreach ($data['adminPasses'] as $h => $until) if ($until < time()) unset($data['adminPasses'][$h]);
    $data['adminPasses'][hash('sha256', $token)] = time() + $ADMIN_PASS_HOURS * 3600;
    save($file, $data);
    done(200, array('allowed' => true, 'changed' => true, 'ok' => true, 'removed' => false, 'token' => $token, 'user' => array('id' => 'admin', 'name' => 'Admin', 'role' => 'admin')));
  }
  if ($action === 'adminPassword') {
    $new = isset($in['newPassword']) ? (string)$in['newPassword'] : '';
    if (!admin_ok($ADMIN_HASH, isset($in['password']) ? $in['password'] : '')) { sleep(1); done(403, array('error' => 'The current admin password is wrong')); }
    if (strlen($new) < 8) done(400, array('error' => 'Use at least 8 characters for the new password'));
    if (file_put_contents($ADMIN_HASH, password_hash($new, PASSWORD_DEFAULT), LOCK_EX) === false) done(500, array('error' => 'Could not save on the server'));
    $data['adminPasses'] = array();
    save($file, $data);
    activity_add('Admin password changed', '', null, null, 'Admin');
    done(200, array('ok' => true));
  }
  if ($action === 'login') {
    $hash = isset($data['passwords'][$id]) ? $data['passwords'][$id] : null;
    $ok = $hash === null ? null : password_verify(isset($in['password']) ? (string)$in['password'] : '', $hash);
    $out = array('allowed' => !in_array($id, $data['blocked'], true) && !in_array($id, $data['removed'], true), 'changed' => $hash !== null, 'ok' => $ok, 'removed' => in_array($id, $data['removed'], true));
    if ($ok && isset($data['users'][$id])) $out['user'] = $data['users'][$id];
    if ($ok === false) signin_add($id, isset($data['users'][$id]) ? $data['users'][$id]['name'] : '', false, 'wrong password', geo($HOME . '/2xlpurchase-geo', $_SERVER['REMOTE_ADDR']), 'server');
    done(200, array_merge($out, perms($data, $id)));
  }
  if ($action === 'signinFailed') {   // unchecked report from the browser: only known reasons, short IDs
    $why = isset($in['why']) ? (string)$in['why'] : '';
    if ($id === '' || strlen($id) > 40 || !in_array($why, array('wrong password', 'unknown ID', 'removed', 'switched off'), true)) done(400, array('error' => 'Bad request'));
    signin_add($id, isset($data['users'][$id]) ? $data['users'][$id]['name'] : '', false, $why, geo($HOME . '/2xlpurchase-geo', $_SERVER['REMOTE_ADDR']), 'browser');
    done(200, array('ok' => true));
  }
  if ($action === 'searchMiss') {   // unchecked report from the browser, like signinFailed: short strings only
    $text = isset($in['text']) ? trim((string)$in['text']) : '';
    $words = isset($in['words']) && is_array($in['words']) ? array_values(array_filter(array_map(function ($w) { return substr(trim((string)$w), 0, 40); }, array_slice($in['words'], 0, 12)), 'strlen')) : array();
    if ($id === '' || strlen($id) > 40 || $text === '' || !$words) done(400, array('error' => 'Bad request'));
    jsonl_add(search_miss_file(), array('at' => gmdate('c'), 'by' => 'Search box', 'ip' => isset($_SERVER['REMOTE_ADDR']) ? $_SERVER['REMOTE_ADDR'] : '', 'action' => 'Search words not understood',
      'target' => $id, 'before' => null, 'after' => array('business' => isset($in['biz']) && $in['biz'] === 'oc' ? 'OC Home' : '2XL Home', 'words' => implode(', ', $words), 'search' => substr($text, 0, 200))));
    done(200, array('ok' => true));
  }
  if ($action === 'signedin') {
    if ($id === '') done(400, array('error' => 'Bad request'));
    $g = geo($HOME . '/2xlpurchase-geo', $_SERVER['REMOTE_ADDR']);
    $c = $g && $g[0] !== 'ZZ' ? $g[0] : '';
    $last = array('t' => gmdate('c'), 'country' => $c, 'region' => $g ? $g[1] : '');
    $data['last'][$id] = $last;
    signin_add($id, isset($data['users'][$id]) ? $data['users'][$id]['name'] : '', true, '', $g, 'browser');
    if ($c !== '' && $c !== 'AE') {   // outside the UAE: an alert for Javaid / admin, the latest 50 kept
      $n = $data['alerts'] ? $data['alerts'][count($data['alerts']) - 1]['n'] + 1 : 1;
      $data['alerts'][] = array_merge(array('n' => $n, 'id' => $id, 'name' => isset($data['users'][$id]) ? $data['users'][$id]['name'] : ''), $last);
      $data['alerts'] = array_slice($data['alerts'], -50);
    }
    save($file, $data);
    done(200, array('ok' => true));
  }
  $pass = isset($in['token']) ? hash('sha256', (string)$in['token']) : '';
  if ($pass === '' || !isset($data['adminPasses'][$pass]) || $data['adminPasses'][$pass] < time()) done(401, array('error' => 'Your admin sign-in has expired. Log out and sign in again.'));
  if ($action === 'refreshNow') {
    $at = gmdate('c');
    $what = isset($in['what']) ? (string)$in['what'] : 'all';
    if (!in_array($what, array('all', 'book', '2xl-logi', '2xl-cdgsp', 'oc-logi', 'oc-cdgsp', '2xl-pics', 'oc-pics'), true)) done(400, array('error' => 'Pick what to refresh'));
    if (file_put_contents($REFRESH_REQ, json_encode(array('at' => $at, 'what' => $what)), LOCK_EX) === false) done(500, array('error' => 'Could not save on the server'));
    activity_add('Refresh now requested' . ($what === 'all' ? '' : ': ' . $what), '', null, null, 'Admin');
    done(200, array('ok' => true, 'request' => $at));
  }
  if ($id === '' || $id === 'ADMIN') done(400, array('error' => 'The admin account cannot be changed here'));
  if ($action === 'addUser') {
    $rawId = trim((string)$in['id']);
    $name = trim(isset($in['name']) ? (string)$in['name'] : '');
    $role = isset($in['role']) ? (string)$in['role'] : '';
    $pw = isset($in['userPassword']) ? (string)$in['userPassword'] : '';
    if (!preg_match('/^[A-Za-z0-9_-]{1,20}$/', $rawId)) done(400, array('error' => 'The ID can only use letters, numbers, - and _ (20 at most)'));
    if ($name === '' || strlen($name) > 60) done(400, array('error' => 'Enter a name (60 characters at most)'));
    if (!in_array($role, array('buyer', 'manager', 'ceo'), true)) done(400, array('error' => 'Pick a role'));
    // A role name typed by the admin: only shown; access follows $role
    $title = trim(isset($in['title']) ? (string)$in['title'] : '');
    if (strlen($title) > 30) done(400, array('error' => 'Keep the role name to 30 characters'));
    if (strlen($pw) < 4) done(400, array('error' => 'Use at least 4 characters for the password'));
    if (isset($data['users'][$id])) done(409, array('error' => 'That ID is already in use'));
    $data['users'][$id] = array('id' => $rawId, 'name' => $name, 'role' => $role);
    if ($role === 'buyer') $data['view'][$id] = $BUYER_OFF; else unset($data['view'][$id]);
    if ($title !== '') $data['users'][$id]['title'] = $title;
    if (isset($in['biz']) && $in['biz'] === 'oc') $data['users'][$id]['biz'] = 'oc';   // OC Home's people (11-Dec-2026); none = 2XL
    $data['passwords'][$id] = password_hash($pw, PASSWORD_DEFAULT);
    $data['removed'] = array_values(array_diff($data['removed'], array($id)));   // an ID removed earlier can come back
    $log = array('User added', $id, null, array('name' => $name, 'role' => $role, 'title' => $title, 'business' => isset($data['users'][$id]['biz']) ? 'OC Home' : '2XL Home'));
  } elseif ($action === 'removeUser') {
    $log = array('User removed', $id, isset($data['users'][$id]) ? $data['users'][$id] : array('id' => $id), null);
    unset($data['users'][$id]);
    if (!in_array($id, $data['removed'], true)) $data['removed'][] = $id;   // also ends a session already open
    unset($data['passwords'][$id]); unset($data['perms'][$id]); unset($data['view'][$id]);
    $data['blocked'] = array_values(array_diff($data['blocked'], array($id)));
  } elseif ($action === 'view') {
    $off = isset($in['off']) && is_array($in['off']) ? $in['off'] : null;
    if ($off === null || count($off) > 1000) done(400, array('error' => 'Bad request'));
    $keep = array();
    foreach ($off as $k) if (is_string($k) && preg_match('/^[a-z0-9.]{1,60}$/', $k)) $keep[$k] = $k;
    $was = isset($data['view'][$id]) ? $data['view'][$id] : array();
    if ($keep) $data['view'][$id] = array_values($keep); else unset($data['view'][$id]);
    // what changed: switches turned off, and switches turned back on
    $log = array('Page Access changed', $id, array('off' => count($was)), array('off' => count($keep), 'switched off' => array_values(array_diff(array_values($keep), $was)), 'switched on' => array_values(array_diff($was, array_values($keep)))));
  } elseif ($action === 'perm') {
    $key = isset($in['key']) ? $in['key'] : '';
    if (!in_array($key, array('vendor', 'export', 'fob', 'lcost', 'cogs'), true)) done(400, array('error' => 'Bad request'));
    $log = array('Switch ' . $key . ' changed', $id, isset($data['perms'][$id][$key]) ? $data['perms'][$id][$key] : null, !empty($in['value']));
    $data['perms'][$id][$key] = !empty($in['value']);
  } elseif (array_key_exists('newPassword', $in)) {
    $pw = (string)$in['newPassword'];
    if ($pw === '' && isset($data['users'][$id])) done(400, array('error' => 'An added user has no original password to go back to'));
    if ($pw === '') unset($data['passwords'][$id]);
    elseif (strlen($pw) < 4) done(400, array('error' => 'Use at least 4 characters'));
    else $data['passwords'][$id] = password_hash($pw, PASSWORD_DEFAULT);
    $log = array($pw === '' ? 'Password back to the original' : 'Password set', $id, null, null);
  } else {
    $wasOn = !in_array($id, $data['blocked'], true);
    $data['blocked'] = array_values(array_diff($data['blocked'], array($id)));
    if (empty($in['allowed'])) $data['blocked'][] = $id;
    $log = array(empty($in['allowed']) ? 'Sign in switched off' : 'Sign in switched on', $id, $wasOn ? 'Yes' : 'No', empty($in['allowed']) ? 'No' : 'Yes');
  }
  save($file, $data);
  if (isset($log)) activity_add($log[0], $log[1], $log[2], $log[3], 'Admin');
  done(200, summary($data));
}
if (isset($_GET['id'])) { $id = norm($_GET['id']); done(200, array_merge(array('allowed' => !in_array($id, $data['blocked'], true) && !in_array($id, $data['removed'], true)), perms($data, $id))); }
if (isset($_GET['activity'])) {   // admin only: the newest entries of the activity log
  $pass = isset($_GET['token']) ? hash('sha256', (string)$_GET['token']) : '';
  if ($pass === '' || !isset($data['adminPasses'][$pass]) || $data['adminPasses'][$pass] < time()) done(401, array('error' => 'Your admin sign-in has expired. Log out and sign in again.'));
  $n = max(1, min(2000, (int)$_GET['activity']));
  $all = array_merge(activity_read($n), jsonl_read(search_miss_file(), $n));   // the newest N of each file, so misses can't hide admin actions
  usort($all, function ($a, $b) { return strcmp((string)$b['at'], (string)$a['at']); });
  done(200, array('activity' => $all));
}
if (isset($_GET['signins'])) {   // admin only: the newest sign-in attempts
  $pass = isset($_GET['token']) ? hash('sha256', (string)$_GET['token']) : '';
  if ($pass === '' || !isset($data['adminPasses'][$pass]) || $data['adminPasses'][$pass] < time()) done(401, array('error' => 'Your admin sign-in has expired. Log out and sign in again.'));
  done(200, array('signins' => jsonl_read(signin_file(), max(1, min(3000, (int)$_GET['signins'])))));
}
if (isset($_GET['refresh'])) {   // + when the refresh PC last checked in (tools/auto_refresh.py, every 15 min)
  $r = is_file($REFRESH_REQ) ? json_decode(file_get_contents($REFRESH_REQ), true) : null;
  $pcf = $HOME . '/2xlpurchase-data/refresh-pc.json'; $pc = is_file($pcf) ? json_decode(file_get_contents($pcf), true) : null;
  done(200, array('request' => $r && isset($r['at']) ? $r['at'] : null, 'what' => $r && isset($r['what']) ? $r['what'] : null, 'pc' => $pc && isset($pc['at']) ? $pc['at'] : null));
}
if (isset($_GET['alerts'])) {
  $since = (int)$_GET['alerts'];
  done(200, array('alerts' => array_values(array_filter($data['alerts'], function ($a) use ($since) { return $a['n'] > $since; }))));
}
done(200, summary($data));
