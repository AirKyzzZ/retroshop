// Fichiers statiques : traduit le chemin d'une URL en fichier sous la racine
// (public/), ou null si le chemin est refuse.
var path = require('path');

function cheminStatique(racine, cheminUrl) {
  var decode;
  try {
    decode = decodeURIComponent(cheminUrl);
  } catch (e) {
    return null; // encodage invalide (%, %E0%A4%A...)
  }
  if (decode.indexOf('\0') != -1) {
    return null;
  }
  var segments = decode.split(/[\\/]+/);
  for (var i = 0; i < segments.length; i++) {
    // fichiers et dossiers caches (.DS_Store, .git...), et donc aussi ".."
    if (segments[i].charAt(0) == '.' && segments[i] != '.') {
      return null;
    }
  }
  var fichier = path.resolve(racine, '.' + path.sep + decode);
  if (fichier.indexOf(racine + path.sep) != 0) {
    return null;
  }
  return fichier;
}

module.exports = { cheminStatique: cheminStatique };
