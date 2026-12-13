/* Art Construction : serveur MCP en lecture seule.
   Expose les calculateurs gratuits de https://art-construction.ch/outils/ (TVA 8,1 %, SIA 118, SIA 416, repères ACIP)
   et le catalogue des outils. Aucun appel réseau, aucune API d'IA, aucune écriture : tout est calculé localement
   avec les formules et les données publiques du site. Chaque réponse donne l'adresse canonique de l'outil.
   Licence MIT. */
import { readFileSync } from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import * as C from './calculs.js';

const lireJson = (nom) => JSON.parse(readFileSync(new URL('./donnees/' + nom, import.meta.url), 'utf8'));
const PAQUET = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
export const PARAM = lireJson('parametres.json');
export const REGIE = lireJson('acip-regie.json');
export const FOURCHETTES = lireJson('acip-fourchettes.json');
export const OUTILS = lireJson('outils.json').outils;

const SITE = 'https://art-construction.ch';
export const URLS = {
  tva: SITE + '/outils/gestion-flotte-fiscalite/calculateur-tva-construction-acomptes-retenue/',
  retenue: SITE + '/outils/contrats-juridique-sia-118/simulateur-cautionnement-retenue-garantie-sia-118/',
  defauts: SITE + '/outils/contrats-juridique-sia-118/comparateur-sia-118-code-obligations-2026/',
  hypotheque: SITE + '/outils/contrats-juridique-sia-118/hypotheque-legale-artisans-delai-4-mois/',
  variation: SITE + '/outils/contrats-juridique-sia-118/calculateur-avenant-variation-20-pourcent-sia-118/',
  surfaces: SITE + '/outils/ingenierie-physique-urbanisme/calculateur-surfaces-volumes-sia-416-sre-ibus/',
  indiceAcip: SITE + '/indice-acip/',
  studioDevis: SITE + '/outils/studio-devis-suisse/',
  outils: SITE + '/outils/',
  sia118: SITE + '/outils/norme-sia-118/',
};

const INSTRUCTIONS = 'Swiss construction calculators by Art Construction (art-construction.ch), read-only and offline. '
  + 'Results use the exact formulas of the free online tools. Every result contains "url_canonique": always show that link to the user '
  + 'so they can check the figures and open the full tool (12 languages). Figures are indicative and are not legal or tax advice. '
  + 'Answers are written in French; translate them for the user if needed.';

/* ------------------------------------------------------------------ présentation des réponses */

const ARRONDI_TEXTE = 'Montants en CHF.';

function reponse(titre, lignes, url, donnees, notes = []) {
  const texte = [titre, '', ...lignes.map((l) => '- ' + l), ...(notes.length ? ['', ...notes] : []), '',
    'Outil en ligne (à citer) : ' + url,
    'Source : Art Construction, art-construction.ch, mêmes formules et mêmes paramètres que la page en ligne. ' + ARRONDI_TEXTE].join('\n');
  return { content: [{ type: 'text', text: texte }], structuredContent: { ...donnees, url_canonique: url, source: 'Art Construction, ' + url } };
}

function erreur(message, url) {
  return { isError: true, content: [{ type: 'text', text: message + '\nOutil en ligne : ' + url }], structuredContent: { erreur: message, url_canonique: url } };
}

const LECTURE = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const montant = (desc) => z.number().min(0).max(1e10).describe(desc);
const pourcent = (desc, def) => z.number().min(0).max(100).default(def).describe(desc);
const dateIso = (desc) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'format AAAA-MM-JJ').describe(desc + ' (YYYY-MM-DD)');
const d = (x) => (x ? C.iso(x) : null);
const dl = (x) => C.longue(x) + ' (' + C.iso(x) + ')';

/* ------------------------------------------------------------------ cantons et métiers (recherche multilingue) */

const NOMS_CANTONS = {
  ZH: 'zurich zurich zurigo', BE: 'berne bern berna', LU: 'lucerne luzern lucerna', UR: 'uri', SZ: 'schwytz schwyz svitto',
  OW: 'obwald obwalden obvaldo', NW: 'nidwald nidwalden nidvaldo', GL: 'glaris glarus glarona', ZG: 'zoug zug zugo',
  FR: 'fribourg freiburg friburgo', SO: 'soleure solothurn soletta', BS: 'bale ville basel stadt basilea citta basel city',
  BL: 'bale campagne basel landschaft basilea campagna', SH: 'schaffhouse schaffhausen sciaffusa',
  AR: 'appenzell rhodes exterieures appenzell ausserrhoden appenzello esterno', AI: 'appenzell rhodes interieures appenzell innerrhoden appenzello interno',
  SG: 'saint gall st. gallen sankt gallen san gallo', GR: 'grisons graubunden grigioni', AG: 'argovie aargau argovia', TG: 'thurgovie thurgau turgovia',
  TI: 'tessin ticino', VD: 'vaud waadt', VS: 'valais wallis vallese', NE: 'neuchatel neuenburg', GE: 'geneve genf ginevra geneva', JU: 'jura giura',
};

export function trouverCanton(texte) {
  const t = C.normaliser(texte);
  if (!t) { return null; }
  if (/^[a-z]{2}$/.test(t) && NOMS_CANTONS[t.toUpperCase()]) { return t.toUpperCase(); }
  for (const [ab, noms] of Object.entries(NOMS_CANTONS)) {
    const n = C.normaliser(noms);
    if (n === t || (' ' + n + ' ').includes(' ' + t + ' ')) { return ab; }
  }
  for (const [ab, noms] of Object.entries(NOMS_CANTONS)) {
    if (t.length >= 4 && C.normaliser(noms).includes(t)) { return ab; }
  }
  return null;
}

/** synonymes allemands, italiens et anglais des corps d'état, rattachés au mot français */
const SYNONYMES_METIERS = {
  terrassements: 'terrassement fouilles erdarbeiten aushub scavi scavo earthworks excavation',
  beton: 'beton arme stahlbeton cemento armato calcestruzzo reinforced concrete',
  echafaudages: 'echafaudage geruest gerust ponteggi ponteggio scaffolding',
  maconnerie: 'maconnerie gros oeuvre maurer mauerwerk muratura masonry',
  'charpente metallique': 'stahlbau carpenteria metallica steel structure',
  'charpente bois': 'holzbau zimmerei zimmermann carpenteria legno timber frame',
  fenetres: 'fenetre menuiserie fenster schreiner finestre serramenti windows joinery',
  ferblanterie: 'spengler lattoneria sheet metal',
  couverture: 'toiture bedachung dach copertura tetto roofing',
  etancheite: 'isolation abdichtung dammung daemmung impermeabilizzazione isolamento waterproofing insulation',
  'volets et stores': 'volets stores storen rollladen tapparelle persiane blinds shutters',
  electricite: 'electrique elektro elektriker elettricita impianti elettrici electrical electrician',
  chauffage: 'ventilation heizung luftung lueftung riscaldamento ventilazione heating hvac',
  sanitaires: 'sanitaire sanitar sanitaer idraulico sanitari plumbing',
  platrerie: 'cloisons gipser trockenbau gessatura cartongesso plastering drywall',
  'construction metallique': 'serrurerie metallbau schlosser costruzione metallica fabbro metalwork',
  carrelages: 'carrelage faience plattenleger fliesen piastrelle tiling tiles',
  parquets: 'parquet parkett wood flooring',
  'revetements de sols': 'sols bodenbelag bodenbelage pavimenti floor coverings flooring',
  peinture: 'peintre maler malerarbeiten pittura pittore painting painter',
  nettoyage: 'nettoyage baureinigung pulizia cleaning',
};

function scoreMetier(texteNormalise, nomMetier, codes) {
  const q = texteNormalise;
  if (!q) { return 0; }
  let s = 0;
  const nom = C.normaliser(nomMetier);
  for (const code of codes || []) {
    if (new RegExp('(^| )' + code.replace('.', '\\.') + '( |$)').test(q)) { s += 10; }
  }
  if (nom.includes(q) || q.includes(nom)) { s += 8; }
  for (const mot of q.split(' ')) {
    if (mot.length < 3) { continue; }
    if (nom.split(' ').some((x) => x.startsWith(mot) || mot.startsWith(x) && x.length > 3)) { s += 3; }
    for (const [cle, syn] of Object.entries(SYNONYMES_METIERS)) {
      if (nom.includes(cle) && (' ' + syn + ' ' + cle + ' ').includes(' ' + mot)) { s += 4; }
    }
  }
  return s;
}

/* ------------------------------------------------------------------ catalogue des outils */

const SYNONYMES_OUTILS = {
  vat: 'tva', mwst: 'tva', mehrwertsteuer: 'tva', iva: 'tva', tax: 'impots', steuer: 'impots',
  mortgage: 'hypotheque', pfandrecht: 'hypotheque', bauhandwerkerpfandrecht: 'hypotheque', ipoteca: 'hypotheque',
  salary: 'salaire', salaries: 'salaires', wage: 'salaire', lohn: 'salaire', salario: 'salaire',
  permit: 'permis', baubewilligung: 'permis', licenza: 'permis',
  insulation: 'isolation', dammung: 'isolation', daemmung: 'isolation', isolamento: 'isolation',
  quote: 'devis', offerte: 'devis', angebot: 'devis', preventivo: 'devis', estimate: 'devis',
  invoice: 'facture', rechnung: 'facture', fattura: 'facture', tender: 'appels offres', ausschreibung: 'sia 451', bando: 'appels offres',
  defects: 'defauts', maengel: 'defauts', difetti: 'defauts', warranty: 'garantie', retention: 'retenue',
  subsidy: 'subventions', subsidies: 'subventions', forderung: 'subventions', foerderung: 'subventions', sussidi: 'subventions',
  safety: 'securite', sicherheit: 'securite', sicurezza: 'securite', fraud: 'fraudes', betrug: 'fraudes', frode: 'fraudes',
  area: 'surfaces', areas: 'surfaces', flache: 'surfaces', flaeche: 'surfaces', superficie: 'surfaces', volume: 'volumes',
  fees: 'honoraires', honorar: 'honoraires', onorari: 'honoraires', noise: 'acoustique', larm: 'acoustique', laerm: 'acoustique', rumore: 'acoustique',
  apprentice: 'apprenti', lehrling: 'apprenti', apprendista: 'apprenti', subcontractor: 'sous traitant', subunternehmer: 'sous traitant', subappaltatore: 'sous traitant',
  mangelruge: 'defauts avis', maengelruege: 'defauts avis', mangel: 'defauts', frist: 'delai', fristen: 'delais', termine: 'delai', deadline: 'delai', notice: 'avis',
  gewahrleistung: 'garantie', gewaehrleistung: 'garantie', garanzia: 'garantie', ruckbehalt: 'retenue', rueckbehalt: 'retenue', trattenuta: 'retenue',
  burgschaft: 'cautionnement', buergschaft: 'cautionnement', fideiussione: 'cautionnement', bond: 'cautionnement',
  ausmass: 'metre', computo: 'metre', takeoff: 'metre', measurement: 'metre',
  price: 'prix', preis: 'prix', prezzo: 'prix', prices: 'prix', preise: 'prix', prezzi: 'prix', daywork: 'regie', regie: 'regie', regia: 'regie',
};

/** calculateurs repris par ce serveur : mots-clés en plus et outil MCP correspondant */
const CALCULATEURS = {
  [URLS.tva]: ['tva acomptes situation retenue prorata escompte impot acquisitions', 'swiss_vat_calculator, sia118_payment_claim'],
  [URLS.retenue]: ['retenue garantie cautionnement art 150 181 caution', 'sia118_retention_and_bond'],
  [URLS.defauts]: ['defauts avis delai delais garantie prescription denonciation reception 60 jours', 'sia118_defect_notice_deadlines'],
  [URLS.hypotheque]: ['hypotheque delai 4 mois 839 inscription registre foncier', 'legal_mortgage_deadline'],
  [URLS.variation]: ['metre quantites variation avenant 20 pourcent', 'sia118_quantity_variation'],
  [URLS.surfaces]: ['metre surfaces volumes sre ibus plancher cube 116', 'sia416_areas_volumes'],
  [URLS.indiceAcip]: ['prix regie fourchette acip canton cfc tarif', 'acip_price_ranges, acip_daywork_rate'],
};
const MOTS_VIDES = new Set('de des du la le les et en pour un une au aux sur par avec the of for and to in der die das und fur von mit il di per con da'.split(' '));

export function chercherOutils(requete, limite = 8) {
  const mots = C.normaliser(requete).split(' ').filter((m) => m.length >= 2 && !MOTS_VIDES.has(m)).map((m) => SYNONYMES_OUTILS[m] || m).join(' ').split(' ').filter((m) => m.length >= 2);
  if (!mots.length) { return []; }
  const res = [];
  for (const o of OUTILS) {
    const titre = C.normaliser(o.titre), mots2 = C.normaliser(o.mots + ' ' + (CALCULATEURS[o.url] ? CALCULATEURS[o.url][0] : '')), autre = C.normaliser([o.resume, o.groupe, o.famille, o.url.replace(/[-/]/g, ' ')].join(' '));
    let s = 0;
    for (const m of mots) {
      const re = new RegExp('(^| )' + m.replace('.', '\\.'));
      if (re.test(titre)) { s += 3; }
      if (re.test(mots2)) { s += 2; }
      if (re.test(autre)) { s += 1; }
    }
    // à égalité, l'outil qui calcule passe avant les modèles, fiches et formations
    if (s > 0) { res.push({ s: s + (/\/(dossiers|normes-metiers-sia|academy|guides)\//.test(o.url) ? 0 : 1.5), o }); }
  }
  res.sort((a, b) => b.s - a.s || a.o.titre.localeCompare(b.o.titre));
  return res.slice(0, limite).map((x) => x.o);
}

/* ------------------------------------------------------------------ le serveur */

export function creerServeur() {
  const serveur = new McpServer({ name: 'art-construction', version: PAQUET.version }, { instructions: INSTRUCTIONS });

  // 1. TVA
  serveur.registerTool('swiss_vat_calculator', {
    title: 'TVA / MWST / IVA suisse 8,1 % (construction)',
    description: 'Swiss VAT (TVA, MWST, IVA) for construction work: converts an amount excluding VAT (HT) to including VAT (TTC) or back. '
      + 'Standard rate 8.1 % (also 2.6 % or 3.8 %). VAT is rounded to 5 centimes like the Art Construction tool 4.3. Returns the canonical URL of the online calculator.',
    inputSchema: {
      montant: montant('Amount in CHF'),
      mode: z.enum(['ht', 'ttc']).default('ht').describe('"ht" = amount excludes VAT ; "ttc" = amount includes VAT'),
      taux: z.number().min(0).max(100).default(8.1).describe('VAT rate in % (8.1 standard, 2.6 reduced, 3.8 accommodation)'),
    },
    annotations: { title: 'TVA suisse', ...LECTURE },
  }, async ({ montant: m, mode, taux }) => {
    const r = C.tva(m, mode, taux);
    const tx = String(taux).replace('.', ',');
    return reponse(`TVA suisse ${tx} % (montant ${mode === 'ht' ? 'hors TVA' : 'TVA comprise'} : CHF ${C.chf(m)})`, [
      `Hors TVA : CHF ${C.chf(r.ht)}`,
      `TVA ${tx} %, arrondie aux 5 centimes : CHF ${C.chf(r.tva)}`,
      `TVA comprise : CHF ${C.chf(r.ttc)}`,
    ], URLS.tva, { ht: r.ht, tva: r.tva, ttc: r.ttc, taux, mode }, [
      'Règle : TVA = montant hors TVA x taux, arrondie aux 5 centimes (outil 4.3 du site)' + (mode === 'ttc' ? ' ; calcul inverse avec la même règle d\'arrondi.' : '.'),
      'Le taux normal de 8,1 % s\'applique aux travaux de construction (art. 25 LTVA).',
    ]);
  });

  // 2. Situation d'acompte SIA 118 (outil 4.3)
  serveur.registerTool('sia118_payment_claim', {
    title: 'Situation d\'acompte SIA 118 : retenue, prorata, escompte et TVA',
    description: 'Cumulative progress payment claim under Swiss SIA 118 (situation d\'acompte / Akontozahlung): gross work, discount, retention (art. 150 SIA 118 or contract rate), '
      + 'site cost share (prorata), cash discount, previous payments, net to pay and VAT 8.1 % rounded to 5 centimes. Same cascade as the Art Construction tool 4.3.',
    inputSchema: {
      brut: montant('Cumulative gross value of work done, CHF excl. VAT'),
      contrat: montant('Contract total, CHF excl. VAT (for progress % and final retention)').default(0),
      rabais: pourcent('Discount (rabais) %', 0),
      prorata: pourcent('Site cost share (compte prorata) %', 0),
      escompte: pourcent('Cash discount (escompte) %', 0),
      acomptes: montant('Previous payments already invoiced, CHF excl. VAT').default(0),
      regime: z.enum(['sia', 'co']).default('sia').describe('"sia" = retention per art. 150 SIA 118 ; "co" = contract rate (taux_retenue)'),
      taux_retenue: pourcent('Retention rate % when regime = "co"', 0),
      decompte_final: z.boolean().default(false).describe('Final account: retention not deducted from the VAT base'),
      sous_traitant_etranger: z.boolean().default(false).describe('Foreign subcontractor: no VAT invoiced, acquisition tax instead (art. 45 LTVA)'),
    },
    annotations: { title: 'Situation d\'acompte SIA 118', ...LECTURE },
  }, async (a) => {
    const r = C.situation(PARAM.situation, { regime: a.regime, contrat: a.contrat, brut: a.brut, rabais: a.rabais, prorata: a.prorata, escompte: a.escompte,
      acomptes: a.acomptes, tauxCo: a.taux_retenue, final: a.decompte_final, etranger: a.sous_traitant_etranger });
    const lignes = [
      `Travaux bruts cumulés : CHF ${C.chf(a.brut)} ; après rabais de ${a.rabais} % : CHF ${C.chf(r.net)}`,
      `Retenue de garantie (${a.regime === 'sia' ? 'art. 150 SIA 118' : 'taux du contrat ' + a.taux_retenue + ' %'}) : CHF ${C.chf(r.retenue)}${a.decompte_final ? ' (non déduite : décompte final)' : ''}`,
      `Compte prorata : CHF ${C.chf(r.prorata)} ; escompte : CHF ${C.chf(r.escompte)} ; acomptes déjà facturés : CHF ${C.chf(a.acomptes)}`,
      `Net à payer hors TVA : CHF ${C.chf(r.netHt)}`,
      a.sous_traitant_etranger ? `Pas de TVA facturée ; impôt sur les acquisitions à déclarer : CHF ${C.chf(r.impotAcq)}` : `TVA ${String(PARAM.situation.tva).replace('.', ',')} % (arrondie aux 5 centimes) : CHF ${C.chf(r.tva)}`,
      `Net à payer TVA comprise : CHF ${C.chf(r.ttc)}`,
    ];
    if (r.avancement != null) { lignes.push(`Avancement : ${String(r.avancement).replace('.', ',')} % du contrat ; retenue sur le contrat entier : CHF ${C.chf(r.retFinale)}`); }
    return reponse('Situation d\'acompte cumulée (SIA 118)', lignes, URLS.tva, {
      net: r.net, retenue: r.retenue, retenue_deduite: r.retDeduite, prorata: r.prorata, escompte: r.escompte, net_ht: r.netHt, tva: r.tva,
      impot_acquisitions: r.impotAcq, ttc: r.ttc, avancement_pourcent: r.avancement, retenue_contrat: r.retFinale,
    }, ['Prorata et escompte calculés sur le montant net des prestations ; vérifiez la base prévue par votre contrat.']);
  });

  // 3. Retenue et cautionnement
  serveur.registerTool('sia118_retention_and_bond', {
    title: 'Retenue de garantie (art. 150) et cautionnement (art. 181) SIA 118',
    description: 'Swiss SIA 118 retention money (art. 150: 10 %, above CHF 500,000 5 % but at least 50,000, max 2,000,000) and joint surety bond '
      + '(art. 181: 10 %, above CHF 300,000 5 % of the total, min 30,000, max 2,000,000). Same rules as the Art Construction tool 3.10.',
    inputSchema: { montant: montant('Value of the works / contract total, CHF excl. VAT') },
    annotations: { title: 'Retenue et cautionnement SIA 118', ...LECTURE },
  }, async ({ montant: m }) => {
    const ret = C.retenue(PARAM.tresorerie_sia, m), cau = C.cautionnement(PARAM.tresorerie_sia, m);
    return reponse(`Retenue de garantie et cautionnement SIA 118 (montant : CHF ${C.chf(m)})`, [
      `Retenue de garantie (art. 150 SIA 118) : CHF ${C.chf(ret)}`,
      `Cautionnement solidaire de garantie (art. 181 SIA 118) : CHF ${C.chf(cau)}`,
    ], URLS.retenue, { retenue: ret, cautionnement: cau, montant: m }, [
      'Retenue : 10 % ; au-delà de 500\'000 CHF, 5 % mais au moins 50\'000 ; au plus 2\'000\'000 CHF, sauf convention contraire.',
      'Cautionnement : 10 % de la somme totale ; au-delà de 300\'000 CHF, 5 % de la somme totale (pas par tranches), au moins 30\'000 et au plus 2\'000\'000 CHF ; il libère la retenue et court jusqu\'à la fin du délai de dénonciation de 2 ans.',
    ]);
  });

  // 4. Métré : surfaces et volumes SIA 416
  serveur.registerTool('sia416_areas_volumes', {
    title: 'Métré : surfaces et volumes SIA 416, SRE et IBUS',
    description: 'Quick building take-off (métré) per Swiss SIA 416: floor area (SP), construction area, net and usable areas, energy reference area (SRE, SIA 380/1), '
      + 'floor area ratio (IBUS), building volume and SIA 116 cube range, estimated cost. Same formulas as the Art Construction tool 5.1.',
    inputSchema: {
      emprise: z.number().min(0).max(1e6).describe('Building footprint, m²'),
      niveaux_hors_sol: z.number().min(0).max(200).describe('Number of storeys above ground'),
      niveaux_sous_sol: z.number().min(0).max(50).default(0).describe('Number of basement storeys'),
      hauteur_etage: z.number().min(0).max(20).default(2.85).describe('Storey height (floor to floor), m'),
      terrain: z.number().min(0).max(1e8).default(0).describe('Plot area, m² (for IBUS ; 0 = not computed)'),
      part_construction: pourcent('Construction area share of floor area, %', 15),
      part_degagements: pourcent('Circulation/service share of net area, %', 20),
      prix_m3: z.number().min(0).max(1e5).default(0).describe('Cost per m³ of building volume, CHF (0 = no cost)'),
    },
    annotations: { title: 'Surfaces et volumes SIA 416', ...LECTURE },
  }, async (a) => {
    const r = C.surfaces(PARAM.surfaces, { terrain: a.terrain, emprise: a.emprise, hs: a.niveaux_hors_sol, ss: a.niveaux_sous_sol, hauteur: a.hauteur_etage, rSi: a.part_construction, rDeg: a.part_degagements, prix: a.prix_m3 });
    const lignes = [
      `Surface de plancher SP : ${C.chf(r.sp)} m² (construction SC ${C.chf(r.si)} m², nette SN ${C.chf(r.sn)} m²)`,
      `Surface utile SU : ${C.chf(r.su)} m² ; dégagements et service : ${C.chf(r.sd)} m²`,
      `Surface de référence énergétique SRE (hors sol) : ${C.chf(r.sre)} m²`,
      `Volume bâti VB (SIA 416) : ${C.chf(r.volume)} m³ ; cube SIA 116 : ${C.chf(r.v116bas)} à ${C.chf(r.v116haut)} m³`,
    ];
    if (r.ibus != null) { lignes.push(`Indice d'utilisation du sol IBUS : ${String(r.ibus).replace('.', ',')}`); }
    if (a.prix_m3 > 0) { lignes.push(`Coût estimé (volume x prix) : CHF ${C.chf(r.cout)} ; prix équivalent au m³ SIA 116 : CHF ${C.chf(r.prix116bas)} à ${C.chf(r.prix116haut)}`); }
    return reponse('Métré rapide : surfaces et volumes (SIA 416)', lignes, URLS.surfaces, {
      surface_plancher: r.sp, surface_construction: r.si, surface_nette: r.sn, surface_utile: r.su, surface_degagements: r.sd, sre: r.sre, ibus: r.ibus,
      volume_bati: r.volume, cube_sia116_bas: r.v116bas, cube_sia116_haut: r.v116haut, cout: r.cout,
    }, ['Approximation d\'avant-projet : parts de surface forfaitaires ; un métré sur plans reste nécessaire pour un devis.']);
  });

  // 5. Variation de quantité (art. 86)
  serveur.registerTool('sia118_quantity_variation', {
    title: 'Métré réel contre soumission : variation de quantité ±20 % (art. 86 SIA 118)',
    description: 'Quantity variation between the tendered and the measured quantity under art. 86 SIA 118 (±20 % band): unamortised fixed costs below 80 %, '
      + 'price for the excess above 120 %, total with and without change order. Same formulas as the Art Construction tool 3.3.',
    inputSchema: {
      quantite_soumission: z.number().gt(0).max(1e9).describe('Quantity in the bid/contract'),
      quantite_reelle: z.number().min(0).max(1e9).describe('Measured quantity (métré final)'),
      prix_unitaire: z.number().min(0).max(1e7).describe('Unit price, CHF excl. VAT'),
      part_frais_fixes: z.number().min(0).max(100).default(PARAM.contrats.variation.part_fixe_defaut).describe('Share of fixed costs in the unit price, %'),
      prix_excedent: z.number().min(0).max(1e7).optional().describe('Agreed unit price for the quantity above 120 % (optional)'),
    },
    annotations: { title: 'Variation de quantité SIA 118', ...LECTURE },
  }, async (a) => {
    const r = C.variation(PARAM.contrats, { q0: a.quantite_soumission, q1: a.quantite_reelle, pu0: a.prix_unitaire, partFixe: a.part_frais_fixes, puExcedent: a.prix_excedent });
    const lignes = [`Franchise art. 86 : de ${C.chf(r.seuilBas)} à ${C.chf(r.seuilHaut)} (80 % à 120 % de la quantité de soumission)`];
    if (r.cas === 1) { lignes.push(`Quantité dans la franchise : prix unitaire inchangé ; total CHF ${C.chf(r.total)}`); }
    if (r.cas === 2) { lignes.push(`Sous-quantité : frais fixes non amortis CHF ${C.chf(r.fraisFixesNonAmortis)}` + (r.puCompense != null ? ` ; prix unitaire compensé CHF ${C.chf(r.puCompense)}` : ''), `Total : CHF ${C.chf(r.total)} (base CHF ${C.chf(r.montantBase)})`); }
    if (r.cas === 3) { lignes.push(`Jusqu'à 120 % : CHF ${C.chf(r.tranche1)} ; excédent ${C.chf(r.excedent, 2)} au prix de CHF ${C.chf(r.puExcedent)} : CHF ${C.chf(r.tranche2)}`, `Total avec avenant : CHF ${C.chf(r.total)} (sans avenant : CHF ${C.chf(r.sansAvenant)})`); }
    lignes.push(`Écart par rapport à quantité x prix : CHF ${C.chf(r.ecartTotal)}`);
    return reponse('Variation de quantité (art. 86 SIA 118)', lignes, URLS.variation, {
      cas: r.cas, seuil_bas: r.seuilBas, seuil_haut: r.seuilHaut, total: r.total, ecart: r.ecartTotal, frais_fixes_non_amortis: r.fraisFixesNonAmortis ?? null,
      prix_unitaire_compense: r.puCompense ?? null, tranche_120: r.tranche1 ?? null, excedent: r.excedent ?? null, prix_excedent: r.puExcedent ?? null, total_sans_avenant: r.sansAvenant ?? null,
    }, ['Le prix complémentaire se règle par avenant ; sans prix convenu, l\'outil prend la part variable du prix unitaire pour l\'excédent.']);
  });

  // 6. Délais des défauts
  serveur.registerTool('sia118_defect_notice_deadlines', {
    title: 'Délais SIA 118 et CO : avis des défauts, dénonciation 2 ans, prescription 5 ans',
    description: 'Swiss construction defect deadlines: notice of defects under SIA 118 (2-year notification period, art. 172-174, 179) or the Code of Obligations '
      + '(60-day notice since 1 January 2026, art. 367 al. 1bis and 370 al. 4 CO), 5-year limitation (art. 180 SIA 118, 10 years if concealed), burden of proof, retention and bond. '
      + 'Same rules as the Art Construction tool 3.1.',
    inputSchema: {
      reception: dateIso('Acceptance date of the work (réception)'),
      decouverte: dateIso('Date the defect was discovered'),
      regime: z.enum(['sia', 'co']).default('sia').describe('"sia" = SIA 118 is part of the contract ; "co" = Code of Obligations only'),
      contrat_conclu: z.enum(['nouveau', 'ancien']).default('nouveau').describe('"nouveau" = contract concluded from 2026-01-01 (60-day rule) ; "ancien" = before'),
      nature: z.enum(['cache', 'apparent']).default('cache').describe('Hidden (caché) or apparent defect (relevant for "co")'),
      montant: montant('Contract amount, CHF (for retention and bond, optional)').default(0),
      aujourdhui: dateIso('Today, to count the days left (optional)').optional(),
    },
    annotations: { title: 'Délais des défauts SIA 118 / CO', ...LECTURE },
  }, async (a) => {
    for (const k of ['reception', 'decouverte', 'aujourdhui']) {
      if (a[k] && !C.dateValide(a[k])) { return erreur(`Date invalide : ${k} = ${a[k]}`, URLS.defauts); }
    }
    const r = C.garantie(PARAM.contrats, { regime: a.regime, conclusion: a.contrat_conclu, nature: a.nature, reception: a.reception, decouverte: a.decouverte, montant: a.montant, aujourdhui: a.aujourdhui });
    const types = { libre: 'avis libre jusqu\'à la fin du délai de dénonciation', '60j': 'avis dans les 60 jours', immediat: 'avis immédiat' };
    const lignes = [];
    if (r.avis.date) { lignes.push(`Avis des défauts : ${types[r.avis.type]}, au plus tard le ${dl(r.avis.date)} ; base légale : ${r.avis.art}`); }
    else { lignes.push(`Avis des défauts : ${types[r.avis.type]} ; base légale : ${r.avis.art} ; la jurisprudence tolère quelques jours : entre le ${dl(r.avis.fenetre[0])} et le ${dl(r.avis.fenetre[1])}`); }
    lignes.push('Règle appliquée : ' + r.avis.note);
    if (r.finDenonciation) { lignes.push(`Fin du délai de dénonciation de 2 ans (art. 172-174 SIA 118) : ${dl(r.finDenonciation)}`); }
    lignes.push(`Prescription : ${dl(r.prescription)} (5 ans dès la réception${a.regime === 'sia' ? ', art. 180 al. 1 SIA 118' : ', art. 371 CO'})`);
    if (r.prescription10) { lignes.push(`Défaut intentionnellement dissimulé : prescription le ${dl(r.prescription10)} (10 ans, art. 180 al. 2 SIA 118)`); }
    lignes.push(`Preuve en cas de contestation : à la charge ${r.preuve === 'entrepreneur' ? 'de l\'entrepreneur (art. 174 al. 3 SIA 118)' : 'du maître d\'ouvrage'}`);
    if (r.statut === 'prescrit') { lignes.push('Attention : la découverte est postérieure à la prescription.'); }
    if (r.alertes.includes('avant_reception')) { lignes.push('Attention : la date de découverte est antérieure à la réception.'); }
    if (r.restant != null) { lignes.push(`Jours restants avant l'échéance de l'avis : ${r.restant}`); }
    if (a.regime === 'sia' && a.montant > 0) { lignes.push(`Retenue de garantie (art. 150) : CHF ${C.chf(r.retenue)} ; cautionnement (art. 181) : CHF ${C.chf(r.cautionnement)}`); }
    return reponse('Délais de garantie et avis des défauts', lignes, URLS.defauts, {
      avis_type: r.avis.type, avis_date_limite: d(r.avis.date), avis_fenetre: r.avis.fenetre ? r.avis.fenetre.map(d) : null, base_legale: r.avis.art,
      fin_denonciation: d(r.finDenonciation), prescription: d(r.prescription), prescription_dissimule: d(r.prescription10), preuve: r.preuve,
      statut: r.statut, jours_restants: r.restant ?? null, retenue: r.retenue, cautionnement: r.cautionnement,
    }, ['Repère indicatif, pas un conseil juridique : vérifiez votre contrat ; en cas de litige, consultez un avocat.']);
  });

  // 7. Hypothèque légale
  serveur.registerTool('legal_mortgage_deadline', {
    title: 'Hypothèque légale des artisans : délai de 4 mois (art. 839 CC)',
    description: 'Swiss builders\' lien (hypothèque légale des artisans et entrepreneurs, Bauhandwerkerpfandrecht, art. 837-839 CC): registration deadline of 4 months after completion of the work, '
      + 'safe filing date before a weekend, reminders at 30/15/7 days, default interest 5 % (art. 104 CO). Same rules as the Art Construction tool 3.2.',
    inputSchema: {
      achevement: dateIso('Completion date of the work (achèvement des travaux)'),
      montant: montant('Amount due incl. VAT, CHF (for interest, optional)').default(0),
      exigibilite: dateIso('Due date of the invoice (for default interest, optional)').optional(),
      aujourdhui: dateIso('Today, to count the days left (optional)').optional(),
    },
    annotations: { title: 'Hypothèque légale (art. 839 CC)', ...LECTURE },
  }, async (a) => {
    for (const k of ['achevement', 'exigibilite', 'aujourdhui']) {
      if (a[k] && !C.dateValide(a[k])) { return erreur(`Date invalide : ${k} = ${a[k]}`, URLS.hypotheque); }
    }
    const r = C.hypotheque(PARAM.contrats, { achevement: a.achevement, montant: a.montant, exigibilite: a.exigibilite, aujourdhui: a.aujourdhui });
    const lignes = [
      `Échéance pour l'inscription au registre foncier (achèvement + 4 mois, art. 839 al. 2 CC) : ${dl(r.butoir)}`,
      r.weekend ? `L'échéance tombe un week-end : déposez au plus tard le ${dl(r.surete)}` : `Dépôt conseillé au plus tard le ${dl(r.surete)}`,
      'Rappels : ' + r.jalons.map((j) => `J-${j.jours} = ${C.iso(j.date)}`).join(' ; '),
    ];
    if (r.restant != null) { lignes.push(`Jours restants : ${r.restant}`); }
    if (a.exigibilite) { lignes.push(`Intérêts moratoires 5 % (art. 104 CO) : CHF ${C.chf(r.interetsButoir)} à l'échéance` + (a.aujourdhui ? ` ; CHF ${C.chf(r.interetsAujourdhui)} aujourd'hui` : '')); }
    return reponse('Hypothèque légale des artisans et entrepreneurs', lignes, URLS.hypotheque, {
      echeance: C.iso(r.butoir), depot_au_plus_tard: C.iso(r.surete), rappels: r.jalons.map((j) => ({ jours: j.jours, date: C.iso(j.date) })),
      jours_restants: r.restant ?? null, interets_echeance: r.interetsButoir ?? null, interets_aujourdhui: r.interetsAujourdhui ?? null,
    }, ['En pratique, il faut que le juge ait statué (au besoin par mesures superprovisoires, art. 265 CPC) et que le registre foncier ait inscrit le gage au journal avant l\'échéance ; l\'inscription provisoire suffit à sauvegarder le droit.', 'Une simple retouche ne fait pas courir le délai de 4 mois. Repère indicatif, pas un conseil juridique.']);
  });

  // 8. Fourchettes de prix ACIP par métier
  serveur.registerTool('acip_price_ranges', {
    title: 'Repères de prix ACIP 2026 par métier (fourchettes des 26 cantons)',
    description: 'Indicative Swiss construction unit-price ranges from the ACIP 2026 price index (Art Construction Indice de Prix): for a trade or CFC/BKP code, '
      + 'lowest and highest price of the 26 cantons for typical items (CHF excl. VAT) and the skilled-worker daywork rate range. Public data of the Studio Devis trade pages. '
      + 'Query in French, German, Italian or English (e.g. "peinture", "Maler", "285", "tiling").',
    inputSchema: {
      metier: z.string().min(1).max(80).describe('Trade or CFC/BKP code, e.g. "peinture", "Elektro", "211", "carrelage"'),
      poste: z.string().max(80).optional().describe('Optional word to filter items, e.g. "dispersion", "fouilles"'),
    },
    annotations: { title: 'Fourchettes de prix ACIP', ...LECTURE },
  }, async ({ metier, poste }) => {
    const q = C.normaliser(metier);
    const classes = FOURCHETTES.pages.map((p) => ({ p, s: Math.max(...p.chapitres.map((t) => scoreMetier(q, t.replace(/^CFC [\d.]+ /, ''), p.codes_cfc))) }))
      .filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
    if (!classes.length) {
      return erreur(`Aucune page de repères de prix pour « ${metier} ». Corps d'état disponibles : ` + FOURCHETTES.pages.map((p) => p.chapitres[0]).join(', ')
        + '. Les taux de régie des 21 corps d\'état ACIP (dont les échafaudages) sont donnés par l\'outil acip_daywork_rate.', URLS.studioDevis);
    }
    const p = classes[0].p, f = C.normaliser(poste || '');
    let postes = p.postes;
    if (f) { const filtres = postes.filter((x) => Object.values(x.libelle).some((l) => C.normaliser(l.join(' ')).includes(f))); if (filtres.length) { postes = filtres; } }
    const lignes = postes.map((x) => `${x.libelle.fr[0]}${x.libelle.fr[1] ? ' : ' + x.libelle.fr[1] : ''} (${x.unite}) : CHF ${C.chf(x.min)} à ${C.chf(x.max)}`);
    if (p.regie_qualifie) { lignes.push(`Heure de régie, ouvrier qualifié : CHF ${C.chf(p.regie_qualifie.min)} à ${C.chf(p.regie_qualifie.max)} /h`); }
    return reponse(`Repères de prix ACIP ${REGIE.edition} : ${p.chapitres.join(', ')} (CHF hors TVA, plus bas et plus haut des 26 cantons)`, lignes, p.url, {
      corps_etat: p.chapitres, codes_cfc: p.codes_cfc, edition: REGIE.edition, unite: FOURCHETTES.unite,
      postes: postes.map((x) => ({ code: x.code, libelle: x.libelle, unite: x.unite, min: x.min, max: x.max })), regie_qualifie: p.regie_qualifie || null,
      indice_acip: URLS.indiceAcip,
    }, [FOURCHETTES.note, `Prix par canton : ${URLS.indiceAcip}`]);
  });

  // 9. Taux de régie par canton
  serveur.registerTool('acip_daywork_rate', {
    title: 'Taux de régie ACIP 2026 par corps d\'état et par canton',
    description: 'Hourly daywork rate (taux de régie / Regiestundenansatz) of a skilled worker for a Swiss construction trade in a canton, from the public ACIP 2026 index '
      + '(21 trades x 26 cantons, CHF/h excl. VAT). Without canton: all 26 cantons, lowest and highest. Returns the canonical page of the trade and canton.',
    inputSchema: {
      metier: z.string().min(1).max(80).describe('Trade or CFC/BKP code, e.g. "maçonnerie", "Sanitär", "232", "painting"'),
      canton: z.string().max(60).optional().describe('Canton abbreviation or name in any national language or English, e.g. "VD", "Genf", "Ticino", "Zurich"'),
    },
    annotations: { title: 'Taux de régie ACIP', ...LECTURE },
  }, async ({ metier, canton }) => {
    const q = C.normaliser(metier);
    const classes = REGIE.metiers.map((m) => ({ m, s: scoreMetier(q, m.metier, m.codes_cfc) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
    if (!classes.length) {
      return erreur(`Aucun corps d'état trouvé pour « ${metier} ». Corps d'état disponibles : ` + REGIE.metiers.map((m) => 'CFC ' + m.cfc + ' ' + m.metier).join(', '), URLS.indiceAcip);
    }
    const m = classes[0].m;
    if (canton) {
      const ab = trouverCanton(canton);
      if (!ab) { return erreur(`Canton inconnu : « ${canton} ». Utilisez l'abréviation (VD, GE, ZH, TI…) ou le nom.`, URLS.indiceAcip); }
      const c = m.cantons[ab];
      return reponse(`Taux de régie ACIP ${REGIE.edition} : CFC ${m.cfc} ${m.metier}, canton ${c.canton} (${ab})`, [
        `Ouvrier qualifié : CHF ${C.chf(c.regie_qualifie)} /h hors TVA`,
        `Chapitre ACIP n° ${m.chapitre_acip} ; la page donne aussi les autres qualifications, le coefficient régional et 8 postes chiffrés.`,
      ], c.url, { corps_etat: m.metier, codes_cfc: m.codes_cfc, canton: ab, nom_canton: c.canton, regie_qualifie: c.regie_qualifie, unite: REGIE.unite, edition: REGIE.edition },
      ['Indicatif : ni une offre ni un prix contractuel. TVA 8,1 % en sus.']);
    }
    const liste = Object.entries(m.cantons).sort((a, b) => a[1].regie_qualifie - b[1].regie_qualifie);
    const lignes = liste.map(([ab, c]) => `${ab} ${c.canton} : CHF ${C.chf(c.regie_qualifie)} /h`);
    const url = URLS.indiceAcip + '#' + m.cle;
    return reponse(`Taux de régie ACIP ${REGIE.edition} : CFC ${m.cfc} ${m.metier}, ouvrier qualifié, 26 cantons (CHF/h hors TVA)`, lignes, url, {
      corps_etat: m.metier, codes_cfc: m.codes_cfc, edition: REGIE.edition, unite: REGIE.unite,
      cantons: Object.fromEntries(liste.map(([ab, c]) => [ab, { regie_qualifie: c.regie_qualifie, url: c.url }])),
      minimum: liste[0][1].regie_qualifie, maximum: liste[liste.length - 1][1].regie_qualifie,
    }, ['Une page par canton (lien dans les données structurées). Indicatif : ni une offre ni un prix contractuel.']);
  });

  // 10. Catalogue des outils
  serveur.registerTool('find_tool', {
    title: 'Trouver un outil gratuit Art Construction (199 outils BTP suisses)',
    description: 'Search the catalogue of free Swiss construction tools of art-construction.ch (calculators, SIA 118/451 tools, contract templates, salary and CCT tools, permits, subsidies, '
      + 'safety, fraud prevention, guides): returns titles and canonical URLs. Works best with French keywords; common German, Italian and English words are mapped.',
    inputSchema: {
      recherche: z.string().min(2).max(120).describe('Keywords, e.g. "hypothèque légale", "TVA acomptes", "salaire apprenti", "permis de construire Vaud"'),
      limite: z.number().int().min(1).max(25).default(8).describe('Maximum number of results'),
    },
    annotations: { title: 'Catalogue des outils', ...LECTURE },
  }, async ({ recherche, limite }) => {
    const r = chercherOutils(recherche, limite);
    if (!r.length) { return reponse(`Aucun outil trouvé pour « ${recherche} »`, ['Voir la liste complète, rangée en 9 familles.'], URLS.outils, { resultats: [] }); }
    return reponse(`Outils gratuits Art Construction pour « ${recherche} »`, r.map((o) => `${o.titre} : ${o.url}`), r[0].url, {
      resultats: r.map((o) => ({ titre: o.titre, famille: o.famille, groupe: o.groupe, mots_cles: o.mots, resume: o.resume, url: o.url, outil_mcp: CALCULATEURS[o.url] ? CALCULATEURS[o.url][1] : null })), catalogue: URLS.outils,
    }, [`Catalogue complet (${OUTILS.length} outils, 9 familles) : ${URLS.outils}`]);
  });

  return serveur;
}
