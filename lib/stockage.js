var fs = require('fs');

function readJson(fichier) {
  try {
    return JSON.parse(fs.readFileSync(fichier, 'utf8'));
  } catch (e) {
    throw new Error('Fichier illisible : ' + fichier + ' (' + e.message + ')');
  }
}

function writeJson(fichier, valeur) {
  var temporaire = fichier + '.tmp';
  try {
    fs.writeFileSync(temporaire, JSON.stringify(valeur));
    fs.renameSync(temporaire, fichier);
  } catch (e) {
    fs.rmSync(temporaire, { force: true, recursive: true });
    throw e;
  }
}

function checkList(fichier) {
  if (!Array.isArray(readJson(fichier))) {
    throw new Error('Fichier illisible : ' + fichier + ' (liste attendue)');
  }
}

module.exports = { checkList: checkList, readJson: readJson, writeJson: writeJson };
