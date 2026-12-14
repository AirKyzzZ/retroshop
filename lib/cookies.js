// Lecture de l'en-tete Cookie : "a=1; b=x=y" -> { a: '1', b: 'x=y' }

// un cookie mal encode est garde tel quel au lieu de faire tomber le serveur
function decoder(valeur) {
  try {
    return decodeURIComponent(valeur);
  } catch (e) {
    return valeur;
  }
}

function lireCookies(entete) {
  var c = {};
  if (!entete) {
    return c;
  }
  var parts = entete.split(';');
  for (var i = 0; i < parts.length; i++) {
    // seul le premier "=" separe le nom de la valeur
    var egal = parts[i].indexOf('=');
    if (egal == -1) {
      continue;
    }
    c[parts[i].slice(0, egal).trim()] = decoder(parts[i].slice(egal + 1).trim());
  }
  return c;
}

module.exports = { lireCookies: lireCookies };
