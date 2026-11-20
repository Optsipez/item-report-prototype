// All Products' PO Unit Cost rule, from the real app.js: node tools/test_po_unit_cost.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '../js/app.js'), 'utf8');
const code = src.slice(src.indexOf('const FX_TO_AED'), src.indexOf('// PO Qty from the PO lines'));
const { poUnitCost, round2, lcostEstimated, estPrices } = new Function(code + 'return { poUnitCost, round2, lcostEstimated, estPrices };')();
const it = (lc, latest, prev, first, cur, vendorCur) => ({ 'L-Cost (Aed)': lc, 'Latest FOB Cost': latest, 'Previous FOB Cost': prev, 'First FOB': first, 'Currency Code': cur, 'Vendor Currency': vendorCur });
assert.strictEqual(poUnitCost(it(50, 9, 9, 9, 'USD')), 50);              // landed wins, no factor
assert.strictEqual(poUnitCost(it(0, 218, 9, 9, 'USD')), 1001.17);        // 218 x 3.674 x 1.25 = 1001.165
assert.strictEqual(poUnitCost(it(0, 0, 10, 9, 'EUR')), 52.5);            // previous
assert.strictEqual(poUnitCost(it(0, 0, 0, 8, 'AED')), 10);               // first
assert.strictEqual(poUnitCost(it(0, 0, 0, 0, 'USD')), 0);                // all 0
assert.strictEqual(poUnitCost(it(0, 5, 0, 0, '')), null);                // no rate: blank, not a guess
assert.strictEqual(poUnitCost(it(0, 8, 0, 0, '', 'EUR')), 42);           // no currency: the vendor's
assert.strictEqual(poUnitCost(it(0, 8, 0, 0, 'AED', 'EUR')), 10);         // its own currency comes first
assert.strictEqual(round2(1.005), 1.01);
// All Products' L-Cost shows PO Unit Cost, amber only when it is the FOB estimate
assert.strictEqual(lcostEstimated({ 'L-Cost (Aed)': 0, 'PO Unit Cost': 42 }), true);
assert.strictEqual(lcostEstimated({ 'L-Cost (Aed)': 50, 'PO Unit Cost': 50 }), false);
assert.strictEqual(lcostEstimated({ 'L-Cost (Aed)': 0, 'PO Unit Cost': 0 }), false);
assert.strictEqual(lcostEstimated({ 'L-Cost (Aed)': 0, 'PO Unit Cost': null }), false);
// CPC N with an estimated cost and no price: Was = cost x 2.93, Now = cost x 0.8, both to 0
const n = (cpc, lc, cost, was, now) => ({ 'Current Plan Code': cpc, 'L-Cost (Aed)': lc, 'PO Unit Cost': cost, 'Was (Aed)': was, 'Now (Aed)': now });
assert.deepStrictEqual(estPrices(n('N', 0, 208.96, 0, 0)), { 'Was (Aed)': 612, 'Now (Aed)': 167, 'Disct%': 0.7271 });   // 612.25, 167.17
assert.strictEqual(estPrices(n('N', 0, 100, 0, 0))['Was (Aed)'], 293);
assert.strictEqual(estPrices(n('A', 0, 100, 0, 0)), null);      // other CPCs: untouched
assert.strictEqual(estPrices(n('N', 50, 50, 0, 0)), null);      // real landed cost: untouched
assert.strictEqual(estPrices(n('N', 0, 100, 699, 559)), null);  // IT's price wins
assert.strictEqual(estPrices(n('N', 0, null, 0, 0)), null);     // no cost: nothing to price from
console.log('ok');
