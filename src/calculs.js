/* Art Construction : calculs du serveur MCP (fonctions pures, sans réseau, sans état).
   Chaque formule est reprise À L'IDENTIQUE des calculateurs publics de https://art-construction.ch/outils/ :
   - outils-contrats.js   (outils 3.1 délais des défauts, 3.2 hypothèque légale, 3.3 variation de quantité)
   - outils-contrats-b.js (outil 3.10 retenue de garantie et cautionnement)
   - outils-gestion.js    (outil 4.3 situation d'acompte, retenue et TVA arrondie aux 5 centimes)
   - outils-ingenierie.js (outil 5.1 surfaces et volumes SIA 416)
   Les paramètres (taux, seuils, délais) viennent de donnees/parametres.json, copiés des mêmes pages.
   Licence MIT. */

/* ------------------------------------------------------------------ nombres */

/** Arrondi commercial (demi vers l'extérieur) ; la tolérance relative corrige les produits de décimaux « juste en dessous » d'un demi-centime. */
export function arrondi(x, d) {
  const f = Math.pow(10, d || 0), s = x < 0 ? -1 : 1;
  return s * Math.round(Math.abs(x) * f * (1 + 1e-13) + 1e-9) / f;
}

/** Arrondi aux 5 centimes : round(valeur x 20) / 20, demi vers l'extérieur (règle de l'outil 4.3 pour la TVA). */
export function r5(v) {
  return (v < 0 ? -1 : 1) * arrondi(Math.abs(v) * 20, 0) / 20;
}

/** Montant au format suisse : 1'234'567.50 */
export function chf(n, d) {
  d = d == null ? 2 : d;
  const p = arrondi(Math.abs(n), d).toFixed(d).split('.');
  p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, "'");
  return (n < 0 && arrondi(Math.abs(n), d) !== 0 ? '−' : '') + p.join('.');
}

/* ------------------------------------------------------------------ dates (à midi, comme sur le site) */

const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

function date(y, m, j) { return new Date(y, m, j, 12, 0, 0); }
export function lire(texte) { const p = String(texte).split('-'); return date(+p[0], +p[1] - 1, +p[2]); }
export function iso(d) { const z = (n) => (n < 10 ? '0' : '') + n; return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()); }
export function longue(d) { return JOURS[d.getDay()] + ' ' + (d.getDate() === 1 ? '1er' : d.getDate()) + ' ' + MOIS[d.getMonth()] + ' ' + d.getFullYear(); }
export function ajouterJours(d, n) { const r = new Date(d.getTime()); r.setDate(r.getDate() + n); return r; }
/** quantième à quantième : le 31 octobre + 4 mois = le dernier jour de février */
export function ajouterMois(d, n) { const y = d.getFullYear(), m = d.getMonth() + n, fin = new Date(y, m + 1, 0).getDate(); return date(y, m, Math.min(d.getDate(), fin)); }
export function ajouterAns(d, n) { return ajouterMois(d, 12 * n); }
export function ajouterOuvrables(d, n) { let r = d, c = 0; while (c < n) { r = ajouterJours(r, 1); if (r.getDay() !== 0 && r.getDay() !== 6) { c++; } } return r; }
/** jours de a à b */
export function ecart(a, b) { return Math.round((b.getTime() - a.getTime()) / 86400000); }

/** La date existe-t-elle vraiment (AAAA-MM-JJ) ? */
export function dateValide(texte) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(texte))) { return false; }
  const d = lire(texte);
  return iso(d) === texte;
}

/* ------------------------------------------------------------------ TVA (outil 4.3) */

/** TVA suisse. mode 'ht' : le montant est hors TVA (formule de l'outil 4.3 : TVA = arrondi aux 5 centimes de HT x taux, TTC = HT + TVA) ;
    mode 'ttc' : TVA comprise (conversion inverse avec la même règle d'arrondi : TVA = arrondi aux 5 centimes de TTC x taux / (100 + taux)). */
export function tva(montant, mode, taux) {
  if (mode === 'ttc') {
    const ttc = arrondi(montant, 2), tv = r5(ttc * taux / (100 + taux));
    return { ht: arrondi(ttc - tv, 2), tva: tv, ttc };
  }
  const ht = arrondi(montant, 2), tv = r5(ht * taux / 100);
  return { ht, tva: tv, ttc: arrondi(ht + tv, 2) };
}

/** art. 150 SIA 118 (outil 4.3) : 10 % ; au-delà de 500'000 CHF, 5 % mais au moins 50'000 ; au plus 2'000'000 */
export function retenueSia(S, net) {
  const s = S.retenue; if (!(net > 0)) { return 0; }
  const v = net <= s.seuil ? net * s.taux / 100 : Math.max(net * s.taux_haut / 100, s.minimum);
  return arrondi(Math.min(v, s.plafond), 2);
}

/** Situation d'acompte cumulée (outil 4.3). S = parametres.situation ; p : regime (sia|co), contrat, brut, rabais, prorata, escompte, acomptes, tauxCo, final, etranger */
export function situation(S, p) {
  const brut = Math.max(0, p.brut);
  const net = arrondi(brut * (1 - p.rabais / 100), 2);
  const retenue = p.regime === 'sia' ? retenueSia(S, net) : arrondi(net * (p.tauxCo || 0) / 100, 2);
  const prorata = arrondi(net * p.prorata / 100, 2), escompte = arrondi(net * p.escompte / 100, 2);
  const retDeduite = p.final ? 0 : retenue;      // au décompte final, l'impôt porte sur le montant AVANT la retenue (brochure AFC no 4, ch. 8.4)
  const netHt = arrondi(net - retDeduite - prorata - escompte - p.acomptes, 2);
  const tv = p.etranger ? 0 : r5(netHt * S.tva / 100), impotAcq = p.etranger ? r5(netHt * S.tva / 100) : 0;
  return {
    net, retenue, retDeduite, prorata, escompte, netHt, tva: tv, impotAcq, ttc: arrondi(netHt + tv, 2),
    avancement: p.contrat > 0 ? arrondi(brut / p.contrat * 100, 1) : null,
    retFinale: p.regime === 'sia' ? retenueSia(S, p.contrat) : arrondi(p.contrat * (p.tauxCo || 0) / 100, 2),
  };
}

/* ------------------------------------------------------------------ 3.10 : retenue et cautionnement SIA 118 */

/** art. 150 SIA 118 : 10 % ; si la contre-valeur dépasse 500'000 CHF, 5 % mais au moins 50'000 ; au plus 2'000'000 (sauf convention contraire) */
export function retenue(T, montant) {
  const s = T.retenue; if (!(montant > 0)) { return 0; }
  const v = montant <= s.seuil ? montant * s.taux / 100 : Math.max(montant * s.taux_haut / 100, s.minimum);
  return arrondi(Math.min(v, s.plafond), 2);
}

/** art. 181 al. 2 SIA 118 : 10 % de la somme totale ; au-delà de 300'000 CHF, 5 % de la somme totale (pas par tranches), au moins 30'000 et au plus 2'000'000 */
export function cautionnement(T, montant) {
  const s = T.caution; if (!(montant > 0)) { return 0; }
  const v = montant <= s.seuil ? montant * s.taux / 100 : Math.min(Math.max(montant * s.taux_haut / 100, s.minimum), s.plafond);
  return arrondi(v, 2);
}

/* ------------------------------------------------------------------ 3.1 : avis des défauts et prescription */

/** D = parametres.contrats ; p : regime (co|sia), conclusion (ancien|nouveau), nature (cache|apparent), reception, decouverte (AAAA-MM-JJ), montant, aujourdhui (facultatif) */
export function garantie(D, p) {
  const rec = lire(p.reception), dec = lire(p.decouverte), sia = p.regime === 'sia', nouveau = p.conclusion === 'nouveau';
  const fin2 = ajouterAns(rec, D.sia.denonciation_ans), presc = ajouterAns(rec, D.sia.prescription_ans), presc10 = ajouterAns(rec, D.sia.prescription_dissimule_ans);
  const out = { finDenonciation: sia ? fin2 : null, prescription: presc, prescription10: sia ? presc10 : null, alertes: [], statut: 'ok' };
  if (dec.getTime() < rec.getTime()) { out.alertes.push('avant_reception'); }
  const jours = D.reforme.jours_avis;
  let avis;
  if (dec.getTime() > presc.getTime()) { out.statut = 'prescrit'; }
  const dans2 = dec.getTime() <= fin2.getTime();
  if (sia) {
    if (dans2) {
      const c60 = ajouterJours(dec, jours);
      if (nouveau && c60.getTime() > fin2.getTime()) { avis = { type: '60j', date: c60, art: 'art. 367 al. 1bis et 370 al. 4 CO (nouveau droit)', note: 'le délai de 60 jours dépasse la fin des 2 ans : le plus long des deux délais s\'applique' }; }
      else { avis = { type: 'libre', date: fin2, art: 'art. 172 et 173 SIA 118', note: 'avis libre pendant les 2 ans suivant la réception' }; }
    } else if (nouveau) { avis = { type: '60j', date: ajouterJours(dec, jours), art: 'art. 179 al. 2 SIA 118 et art. 367 al. 1bis, 370 al. 4 CO (nouveau droit)', note: 'défaut caché découvert après les 2 ans : 60 jours dès la découverte' }; }
    else { avis = { type: 'immediat', date: null, art: 'art. 179 al. 2 SIA 118', note: 'défaut caché découvert après les 2 ans : avis aussitôt après la découverte' }; }
  } else if (nouveau) {
    avis = p.nature === 'apparent'
      ? { type: '60j', date: ajouterJours(rec, jours), art: 'art. 367 al. 1bis CO (nouveau droit)', note: 'défaut apparent : 60 jours' }
      : { type: '60j', date: ajouterJours(dec, jours), art: 'art. 370 al. 4 CO (nouveau droit)', note: 'défaut caché : 60 jours dès la découverte' };
  } else { avis = { type: 'immediat', date: null, art: 'art. 367 al. 1 et 370 al. 3 CO (ancien droit)', note: 'avis immédiat dès la découverte' }; }
  if (avis.type === 'immediat') {
    avis.fenetre = [ajouterOuvrables(dec, D.ancien_co.avis_min_ouvrables), ajouterOuvrables(dec, D.ancien_co.avis_max_ouvrables)];
  }
  out.avis = avis;
  out.preuve = (sia && dans2) ? 'entrepreneur' : 'client';
  out.retenue = sia ? retenue(D.sia, p.montant) : null;
  out.cautionnement = sia ? cautionnement(D.sia, p.montant) : null;
  if (p.aujourdhui) {
    const j = lire(p.aujourdhui), ref = avis.date || avis.fenetre[1];
    out.restant = ecart(j, ref);
  }
  return out;
}

/* ------------------------------------------------------------------ 3.2 : hypothèque légale des artisans et entrepreneurs (art. 839 CC) */

/** D = parametres.contrats ; p : achevement, nature (essentiel|retouche), montant (TTC), exigibilite, aujourdhui */
export function hypotheque(D, p) {
  const a = lire(p.achevement), but = ajouterMois(a, D.hypotheque.mois), j = but.getDay();
  const surete = j === 6 ? ajouterJours(but, -1) : (j === 0 ? ajouterJours(but, -2) : but);
  const jal = D.hypotheque.jalons.map((n) => ({ jours: n, date: ajouterJours(but, -n) }));
  const out = { butoir: but, surete, jalons: jal, retouche: p.nature === 'retouche', weekend: surete.getTime() !== but.getTime() };
  const auj = p.aujourdhui ? lire(p.aujourdhui) : null;
  if (auj) { out.restant = ecart(auj, but); }
  const m = Math.max(0, +p.montant || 0);
  if (p.exigibilite) {
    const ex = lire(p.exigibilite), tx = D.hypotheque.interet / 100;
    out.interetsButoir = ecart(ex, but) > 0 ? arrondi(m * tx * ecart(ex, but) / 365, 2) : 0;
    out.interetsAujourdhui = auj && ecart(ex, auj) > 0 ? arrondi(m * tx * ecart(ex, auj) / 365, 2) : 0;
    out.joursRetard = auj ? Math.max(0, ecart(ex, auj)) : 0;
  }
  return out;
}

/* ------------------------------------------------------------------ 3.3 : variation de quantité (art. 86 SIA 118) */

/** D = parametres.contrats ; p : q0, q1, pu0, partFixe (en %), puExcedent (facultatif : prix complémentaire convenu au-delà de 120 %) */
export function variation(D, p) {
  const V = D.variation, q0 = p.q0, q1 = p.q1, pu0 = p.pu0, part = p.partFixe / 100;
  const bas = q0 * V.seuil_bas, haut = q0 * V.seuil_haut;
  const ff = pu0 * part, cv = pu0 * (1 - part);
  const r = { seuilBas: bas, seuilHaut: haut, fraisFixesUnit: ff, coutVariableUnit: cv, cas: 1 };
  if (q1 < bas - 1e-9) {
    r.cas = 2; r.fraisFixesNonAmortis = arrondi((bas - q1) * ff, 2);
    r.puCompense = q1 > 0 ? arrondi(pu0 + r.fraisFixesNonAmortis / q1, 2) : null;
    r.montantBase = arrondi(q1 * pu0, 2); r.total = arrondi(r.montantBase + r.fraisFixesNonAmortis, 2);
  } else if (q1 > haut + 1e-9) {
    r.cas = 3; r.tranche1 = arrondi(haut * pu0, 2); r.excedent = arrondi(q1 - haut, 6);
    r.puExcedent = p.puExcedent != null ? p.puExcedent : arrondi(cv, 2);
    r.tranche2 = arrondi(r.excedent * r.puExcedent, 2); r.total = arrondi(r.tranche1 + r.tranche2, 2); r.sansAvenant = arrondi(q1 * pu0, 2);
  } else { r.cas = 1; r.total = arrondi(q1 * pu0, 2); }
  r.ecartTotal = arrondi(r.total - q1 * pu0, 2);
  return r;
}

/* ------------------------------------------------------------------ 5.1 : surfaces et volumes (SIA 416, SRE SIA 380/1, IBUS, cube SIA 116) */

/** C = parametres.surfaces ; p : terrain, emprise, hs, ss, hauteur, rSi, rDeg, prix */
export function surfaces(C, p) {
  const hs = Math.max(0, p.hs), ss = Math.max(0, p.ss);
  const sp = arrondi(p.emprise * (hs + ss), 2), si = arrondi(sp * p.rSi / 100, 2), sn = arrondi(sp - si, 2), su = arrondi(sn * (1 - p.rDeg / 100), 2);
  const volume = arrondi(sp * p.hauteur, 2), c = C.cube116;
  return {
    sp, si, sn, su, sd: arrondi(sn - su, 2), sre: arrondi(p.emprise * hs, 2), ibus: p.terrain > 0 ? arrondi(p.emprise * hs / p.terrain, 3) : null,
    volume, v116bas: arrondi(volume * (1 + c.bas / 100), 2), v116haut: arrondi(volume * (1 + c.haut / 100), 2), v116: arrondi(volume * (1 + c.milieu / 100), 2),
    cout: arrondi(volume * p.prix, 2), prix116bas: arrondi(p.prix / (1 + c.haut / 100), 2), prix116haut: arrondi(p.prix / (1 + c.bas / 100), 2),
  };
}

/* ------------------------------------------------------------------ recherche de texte */

/** minuscules, sans accents ni ponctuation */
export function normaliser(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9.]+/g, ' ').trim();
}
