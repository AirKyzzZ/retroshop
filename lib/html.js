// Echappement HTML : toute donnee venant de l'exterieur (formulaire, fichier
// de donnees, URL) passe par escapeHtml avant d'etre inseree dans une page.
var REMPLACEMENTS = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function escapeHtml(valeur) {
  if (valeur === undefined || valeur === null) {
    return '';
  }
  return String(valeur).replace(/[&<>"']/g, function (c) {
    return REMPLACEMENTS[c];
  });
}

module.exports = { escapeHtml: escapeHtml };
