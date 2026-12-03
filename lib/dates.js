// Dates : stockees en ISO 8601 (AAAA-MM-JJ, date locale du serveur),
// affichees en JJ/MM/AAAA.

function deuxChiffres(n) {
  return (n < 10 ? '0' : '') + n;
}

// date du jour (ou de d) au format ISO 8601 AAAA-MM-JJ
function dateIso(d) {
  d = d || new Date();
  return d.getFullYear() + '-' + deuxChiffres(d.getMonth() + 1) + '-' + deuxChiffres(d.getDate());
}

// AAAA-MM-JJ -> JJ/MM/AAAA. Les anciennes dates du site (J/M/A avec le mois
// de 0 a 11 et l'annee moins 1900, ex. 15/9/104) sont converties aussi.
// Une valeur inconnue est rendue telle quelle.
function afficherDate(valeur) {
  var s = String(valeur === undefined || valeur === null ? '' : valeur);
  var iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (iso) {
    return iso[3] + '/' + iso[2] + '/' + iso[1];
  }
  var ancien = /^(\d{1,2})\/(\d{1,2})\/(\d{2,3})$/.exec(s);
  if (ancien) {
    return (
      deuxChiffres(Number(ancien[1])) + '/' + deuxChiffres(Number(ancien[2]) + 1) + '/' + (Number(ancien[3]) + 1900)
    );
  }
  return s;
}

module.exports = { dateIso: dateIso, afficherDate: afficherDate };
