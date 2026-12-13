// Essai de bout en bout : le serveur est lancé comme le ferait un assistant (stdio), chaque outil est appelé,
// et chaque réponse doit contenir l'adresse canonique de l'outil sur art-construction.ch.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

let client;
before(async () => {
  client = new Client({ name: 'essai', version: '1.0.0' });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [fileURLToPath(new URL('../src/index.js', import.meta.url))], stderr: 'pipe' }));
});
after(async () => { await client.close(); });

const APPELS = {
  swiss_vat_calculator: [{ montant: 150000 }, { montant: 162150, mode: 'ttc' }, { montant: 1000, taux: 2.6 }],
  sia118_payment_claim: [{ brut: 150000, contrat: 250000, rabais: 5, prorata: 1.5, escompte: 2, acomptes: 80000 }, { brut: 50000, regime: 'co', taux_retenue: 5, sous_traitant_etranger: true }],
  sia118_retention_and_bond: [{ montant: 450000 }, { montant: 2500000 }],
  sia416_areas_volumes: [{ emprise: 160, niveaux_hors_sol: 2, niveaux_sous_sol: 1, terrain: 800, prix_m3: 880 }],
  sia118_quantity_variation: [{ quantite_soumission: 100, quantite_reelle: 160, prix_unitaire: 120 }, { quantite_soumission: 100, quantite_reelle: 50, prix_unitaire: 120 }],
  sia118_defect_notice_deadlines: [{ reception: '2026-03-15', decouverte: '2028-03-01', montant: 450000 }, { reception: '2025-05-02', decouverte: '2027-08-06', contrat_conclu: 'ancien' }, { reception: '2026-10-31', decouverte: '2026-11-15', regime: 'co', nature: 'apparent' }],
  legal_mortgage_deadline: [{ achevement: '2026-10-31', montant: 85000, exigibilite: '2026-11-30', aujourdhui: '2027-01-15' }],
  acip_price_ranges: [{ metier: 'peinture' }, { metier: 'Maler', poste: 'dispersion' }, { metier: '211' }, { metier: 'tiling' }],
  acip_daywork_rate: [{ metier: 'maçonnerie', canton: 'VD' }, { metier: 'Sanitär', canton: 'Genf' }, { metier: '232' }, { metier: 'painting', canton: 'Ticino' }],
  find_tool: [{ recherche: 'hypothèque légale' }, { recherche: 'MWST acomptes' }, { recherche: 'salaire apprenti' }],
};

test('10 outils, tous en lecture seule', async () => {
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), Object.keys(APPELS).sort());
  for (const t of tools) {
    assert.equal(t.annotations.readOnlyHint, true, t.name);
    assert.equal(t.annotations.destructiveHint, false, t.name);
    assert.equal(t.annotations.openWorldHint, false, t.name);
    assert.ok(t.description.length > 80, t.name);
  }
});

test('chaque réponse contient l\'adresse canonique de l\'outil', async () => {
  for (const [nom, liste] of Object.entries(APPELS)) {
    for (const args of liste) {
      const r = await client.callTool({ name: nom, arguments: args });
      const texte = r.content[0].text;
      assert.ok(!r.isError, nom + ' ' + texte);
      assert.match(r.structuredContent.url_canonique, /^https:\/\/art-construction\.ch\//, nom);
      assert.ok(texte.includes(r.structuredContent.url_canonique), nom + ' : adresse absente du texte');
    }
  }
});

test('les adresses données sont celles du site', async () => {
  const urls = new Set();
  for (const [nom, liste] of Object.entries(APPELS)) {
    for (const args of liste) { urls.add((await client.callTool({ name: nom, arguments: args })).structuredContent.url_canonique); }
  }
  for (const u of urls) { assert.match(u, /^https:\/\/art-construction\.ch\/(outils|indice-acip)\//, u); }
});

test('valeurs attendues', async () => {
  const tva = await client.callTool({ name: 'swiss_vat_calculator', arguments: { montant: 150000 } });
  assert.deepEqual([tva.structuredContent.tva, tva.structuredContent.ttc], [12150, 162150]);
  const h = await client.callTool({ name: 'legal_mortgage_deadline', arguments: { achevement: '2026-10-31' } });
  assert.equal(h.structuredContent.echeance, '2027-02-28');
  const reg = await client.callTool({ name: 'acip_daywork_rate', arguments: { metier: 'peinture', canton: 'GE' } });
  assert.equal(reg.structuredContent.canton, 'GE');
  assert.equal(reg.structuredContent.url_canonique, 'https://art-construction.ch/indice-acip/cfc-285-peinture-geneve');
});

test('entrées invalides : erreur claire, toujours avec l\'adresse', async () => {
  const r = await client.callTool({ name: 'legal_mortgage_deadline', arguments: { achevement: '2026-02-30' } });
  assert.equal(r.isError, true);
  assert.match(r.content[0].text, /art-construction\.ch/);
  const c = await client.callTool({ name: 'acip_daywork_rate', arguments: { metier: 'peinture', canton: 'Atlantide' } });
  assert.equal(c.isError, true);
  const m = await client.callTool({ name: 'acip_price_ranges', arguments: { metier: 'zzzz' } });
  assert.equal(m.isError, true);
});
