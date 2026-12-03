// Validation des formulaires : renvoie les valeurs nettoyees (texte, espaces
// de bord retires) et la liste des erreurs, vide si tout est bon.
var EMAIL = /^[^\s@<>"'(),;:\\]+@[^\s@<>"'(),;:\\]+\.[^\s@<>"'(),;:\\]+$/;
var CODE_POSTAL = /^[0-9]{5}$/;

var CHAMPS_COMMANDE = [
  { nom: 'nom', libelle: 'Nom', max: 100 },
  { nom: 'email', libelle: 'Email', max: 254, format: EMAIL, message: 'adresse e-mail invalide' },
  { nom: 'adresse', libelle: 'Adresse', max: 200 },
  { nom: 'cp', libelle: 'Code postal', max: 5, format: CODE_POSTAL, message: '5 chiffres attendus' },
  { nom: 'ville', libelle: 'Ville', max: 100 },
];

function texte(valeur) {
  if (Array.isArray(valeur)) {
    valeur = valeur[0];
  }
  if (valeur === undefined || valeur === null) {
    return '';
  }
  // un saut de ligne arrive en CRLF : on le compte et on le stocke comme un seul caractere
  return String(valeur).replace(/\r\n?/g, '\n').trim();
}

function valider(champs, f) {
  var valeurs = {};
  var erreurs = [];
  for (var i = 0; i < champs.length; i++) {
    var c = champs[i];
    var v = texte(f[c.nom]);
    valeurs[c.nom] = v;
    if (v === '') {
      erreurs.push({ champ: c.nom, message: c.libelle + ' : champ obligatoire' });
    } else if (v.length > c.max) {
      erreurs.push({ champ: c.nom, message: c.libelle + ' : ' + c.max + ' caracteres maximum' });
    } else if (c.format && !c.format.test(v)) {
      erreurs.push({ champ: c.nom, message: c.libelle + ' : ' + c.message });
    }
  }
  return { valeurs: valeurs, erreurs: erreurs };
}

var CHAMPS_MESSAGE = [
  { nom: 'nom', libelle: 'Nom', max: 50 },
  { nom: 'message', libelle: 'Message', max: 1000 },
];

function validerMessage(f) {
  return valider(CHAMPS_MESSAGE, f);
}

function validerCommande(f) {
  return valider(CHAMPS_COMMANDE, f);
}

module.exports = { validerCommande: validerCommande, validerMessage: validerMessage, valider: valider, texte: texte };
