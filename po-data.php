<?php
// The app's PO data: the admin's last upload (po-upload.php, kept outside the
// web folder so a deploy can't overwrite it) unless js/po-data.js is newer, as
// it is after a full data import. index.html falls back to js/po-data.js where
// this can't run. ?biz=oc: OC Home's (oc/js/po-data.js, po-data-oc.js), 14-Dec-2026.
header('Content-Type: application/javascript; charset=utf-8');
header('Cache-Control: no-cache');
$oc = isset($_GET['biz']) && $_GET['biz'] === 'oc';
$repo = __DIR__ . ($oc ? '/oc/js/po-data.js' : '/js/po-data.js');
$up = dirname(dirname(__DIR__)) . '/2xlpurchase-data/' . ($oc ? 'po-data-oc.js' : 'po-data.js');
$asof = function ($f) { return is_file($f) && preg_match("/const DATA_AS_OF = '([\\d-]+)'/", file_get_contents($f, false, null, 0, 4096), $m) ? $m[1] : ''; };
readfile($asof($up) !== '' && $asof($up) >= $asof($repo) ? $up : $repo);
