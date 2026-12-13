// Les calculs du paquet doivent donner exactement les résultats des calculateurs en ligne (test/cas-site.json,
// produit par le code JavaScript du site lui-même).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as C from '../src/calculs.js';
import { PARAM } from '../src/serveur.js';

const REF = JSON.parse(readFileSync(new URL('./cas-site.json', import.meta.url), 'utf8')).cas;
const ser = (x) => JSON.parse(JSON.stringify(x, function (k, v) { const o = this[k]; return o instanceof Date ? C.iso(o) : v; }));

test('situation d\'acompte et TVA (outil 4.3)', () => {
  for (const { p, r } of REF.situation) { assert.deepEqual(ser(C.situation(PARAM.situation, p)), r, JSON.stringify(p)); }
});

test('TVA HT -> TTC = situation sans déduction', () => {
  for (const { p, r } of REF.situation.filter((x) => x.p.regime === 'co' && !x.p.etranger && x.p.acomptes === 0)) {
    const t = C.tva(p.brut, 'ht', 8.1);
    assert.deepEqual([t.ht, t.tva, t.ttc], [r.netHt, r.tva, r.ttc]);
  }
  assert.deepEqual(C.tva(150000, 'ht', 8.1), { ht: 150000, tva: 12150, ttc: 162150 });
  assert.deepEqual(C.tva(1234.56, 'ht', 8.1), { ht: 1234.56, tva: 100, ttc: 1334.56 });
});

test('TVA TTC -> HT : retour exact au montant TTC', () => {
  for (const ttc of [162150, 1334.56, 100, 0.05, 987654.3]) {
    const r = C.tva(ttc, 'ttc', 8.1);
    assert.equal(C.arrondi(r.ht + r.tva, 2), ttc);
    assert.equal(C.r5(r.tva), r.tva);
  }
});

test('retenue (art. 150) et cautionnement (art. 181) SIA 118 (outil 3.10)', () => {
  for (const { m, retenue, cautionnement } of REF.retenue) {
    assert.equal(C.retenue(PARAM.tresorerie_sia, m), retenue, 'retenue ' + m);
    assert.equal(C.cautionnement(PARAM.tresorerie_sia, m), cautionnement, 'cautionnement ' + m);
  }
});

test('délais des défauts SIA 118 / CO (outil 3.1)', () => {
  for (const { p, r } of REF.garantie) { assert.deepEqual(ser(C.garantie(PARAM.contrats, p)), r, JSON.stringify(p)); }
});

test('hypothèque légale, art. 839 CC (outil 3.2)', () => {
  for (const { p, r } of REF.hypotheque) { assert.deepEqual(ser(C.hypotheque(PARAM.contrats, p)), r, JSON.stringify(p)); }
  assert.equal(C.iso(C.hypotheque(PARAM.contrats, { achevement: '2026-10-31' }).butoir), '2027-02-28');
});

test('variation de quantité, art. 86 SIA 118 (outil 3.3)', () => {
  for (const { p, r } of REF.variation) { assert.deepEqual(ser(C.variation(PARAM.contrats, p)), r, JSON.stringify(p)); }
});

test('surfaces et volumes SIA 416 (outil 5.1)', () => {
  for (const { p, r } of REF.surfaces) { assert.deepEqual(ser(C.surfaces(PARAM.surfaces, p)), r, JSON.stringify(p)); }
});

test('arrondis et format suisse', () => {
  assert.equal(C.r5(12.024), 12);
  assert.equal(C.r5(12.025), 12.05);
  assert.equal(C.arrondi(259849.045, 2), 259849.05);
  assert.equal(C.chf(1234567.5), "1'234'567.50");
  assert.equal(C.dateValide('2026-02-29'), false);
  assert.equal(C.dateValide('2028-02-29'), true);
});
