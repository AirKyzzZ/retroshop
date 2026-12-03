// Configuration du site : chemins construits depuis le dossier du site (pas
// depuis le dossier courant), PORT et DATA_DIR surchargeables par variable
// d'environnement, constantes metier regroupees ici.
var path = require('path');

var RACINE = path.join(__dirname, '..');

// un port TCP valide (entier de 1 a 65535, chiffres seulement), sinon le defaut
function port(valeur, defaut) {
  if (!/^[0-9]+$/.test(String(valeur))) { return defaut; }
  var n = Number(valeur);
  return n >= 1 && n <= 65535 ? n : defaut;
}

module.exports = {
  PORT: port(process.env.PORT, 8080),
  DATA_DIR: process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(RACINE, 'data'),
  PUBLIC_DIR: path.join(RACINE, 'public'),

  // metier
  TVA: 19.6,                 // taux de TVA en %
  FRAIS_PORT: 5.9,           // euros
  SEUIL_GRATUIT: 50,         // port offert au-dela (euros)
  EURO_EN_FRANCS: 6.55957,
  CODES_PROMO: { NOEL10: 10, BIENVENUE5: 5 },   // code -> remise en %

  // limites
  CORPS_MAX: 10 * 1024,      // taille max d'un corps POST (octets)
  RECHERCHE_MAX: 50          // longueur max du terme de recherche
};
