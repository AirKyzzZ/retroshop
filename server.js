// ==========================================================
//  MEGASHOP 2000  -  serveur de la boutique
//  (c) 2004 Jean-Michel D.  -  NE PAS MODIFIER SANS ME PREVENIR !!!
//  derniere modif : voir CVS (enfin... voir le dossier OLD)
// ==========================================================
var http = require('http');
var fs = require('fs');
var stockage = require('./lib/stockage');
var cartLib = require('./lib/cart');
var computeCart = cartLib.computeCart;
var availableStock = cartLib.availableStock;
var parseStock = cartLib.parseStock;
var discountFor = cartLib.discountFor;
var parseQuantity = cartLib.parseQuantity;
var ttc = cartLib.ttc;
var path = require('path');
var escapeHtml = require('./lib/html.js').escapeHtml;
var cookies = require('./lib/cookies.js');
var crypto = require('crypto');
var zlib = require('zlib');
var validerCommande = require('./lib/validation.js').validerCommande;
var validerMessage = require('./lib/validation.js').validerMessage;
var dates = require('./lib/dates.js');
var cheminStatique = require('./lib/statique.js').cheminStatique;
var config = require('./lib/config.js');

// valeurs dans lib/config.js
var PORT = config.PORT;
// sans mot de passe dans l'environnement, l'administration est desactivee
var ADMIN_PASS = process.env.ADMIN_PASSWORD || '';
var ESSAIS_MAX = 5; // echecs admin toleres par adresse IP
var DUREE_BLOCAGE = 15 * 60 * 1000; // puis attente de 15 minutes
var echecsAdmin = new Map();
var formatMontant = require('./lib/format').formatMontant;
var DUREE_SESSION = 60 * 60 * 1000; // une heure
var sessions = new Map(); // perdues au redemarrage du serveur
var RACINE_STATIQUE = config.PUBLIC_DIR;
var CORPS_MAX = config.CORPS_MAX;
var RECHERCHE_MAX = config.RECHERCHE_MAX;
var MESSAGES_PROMO = new Map([
  ['ok', 'Code promo applique.'],
  ['inconnu', 'Code promo inconnu.'],
  ['deja', 'Ce code promo est deja applique.'],
]);
var nb_visites = 0;
// En memoire seulement : apres un redemarrage, les deux tables sont vides.
// confirmations : jeton aleatoire (cookie du client) -> copie de sa commande, pour que
// la page ne depende pas d'un numero qui peut etre reutilise.
var confirmations = {};
// formulaires de commande distribues et pas encore envoyes : jeton -> date de creation.
// Chaque jeton ne sert qu'une fois : un double clic ou un F5 ne cree pas deux commandes.
var formulaires = {};
var JETON_DUREE = 2 * 60 * 60 * 1000; // un jeton vit 2 heures
var JETONS_MAX = 10000; // au-dela, on oublie les plus anciens

// retire les jetons trop vieux, puis les plus anciens si la table est pleine
function purger(table) {
  var limite = Date.now() - JETON_DUREE;
  var cles = Object.keys(table);
  for (var i = 0; i < cles.length; i++) {
    if (table[cles[i]].cree < limite || cles.length - i > JETONS_MAX) {
      delete table[cles[i]];
    }
  }
}

function nouveauJeton(table, valeur) {
  purger(table);
  var jeton = crypto.randomBytes(16).toString('hex');
  valeur.cree = Date.now();
  table[jeton] = valeur;
  return jeton;
}

// vrai si le jeton etait valide ; il ne pourra plus servir
function consommerJeton(table, jeton) {
  if (typeof jeton != 'string' || !Object.prototype.hasOwnProperty.call(table, jeton)) {
    return false;
  }
  var valide = table[jeton].cree >= Date.now() - JETON_DUREE;
  delete table[jeton];
  return valide;
}

// chemin d'un fichier de donnees (data/ ou DATA_DIR)
function fichierDonnees(nom) {
  return path.join(config.DATA_DIR, nom);
}

// fichier absent, vide ou corrompu : on repart de 0
try {
  nb_visites = parseInt(fs.readFileSync(fichierDonnees('compteur.txt'), 'utf8'), 10);
} catch (e) {
  nb_visites = 0;
}
if (!(nb_visites >= 0)) {
  nb_visites = 0;
}

// une visite = une page HTML envoyee (pas les images, CSS, JS ni les redirections)
function compterVisite() {
  nb_visites++;
  try {
    fs.writeFileSync(fichierDonnees('compteur.txt'), '' + nb_visites);
  } catch (e) {
    // le compteur n'est pas vital : on garde la valeur en memoire et on sert la page
    console.error('compteur de visites non enregistre : ' + e.message);
  }
}

// ----------------------------------------------------------
//  FONCTIONS (on les a mises en haut c'est plus facile)
// ----------------------------------------------------------
function lireProduits() {
  return stockage.readJson(fichierDonnees('produits.json'));
}

function ecrireProduits(p) {
  stockage.writeJson(fichierDonnees('produits.json'), p);
}

function lireCommandes() {
  return stockage.readJson(fichierDonnees('commandes.json'));
}

function prochainId(cmds) {
  return (
    cmds.reduce(function (max, c) {
      return Math.max(max, Number(c.id) || 0);
    }, 0) + 1
  );
}

function ecrireCommandes(c) {
  stockage.writeJson(fichierDonnees('commandes.json'), c);
}

function lireLivreDor() {
  return stockage.readJson(fichierDonnees('livredor.json'));
}

function getProduit(id) {
  var p = lireProduits();
  for (var i = 0; i < p.length; i++) {
    if (p[i].id == id) {
      return p[i];
    }
  }
  return null;
}

// texte sans accents et en minuscules, pour comparer une recherche
function normaliser(texte) {
  return String(texte).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

// parametres d'une URL ou d'un formulaire ; en cas de doublon, le premier gagne
function lireParametres(texte) {
  var params = Object.create(null);
  new URLSearchParams(texte).forEach(function (valeur, nom) {
    if (!(nom in params)) {
      params[nom] = valeur;
    }
  });
  return params;
}

// req.url est le plus souvent un chemin : on le colle a une origine fictive pour
// que "//x" ne soit pas pris pour un nom d'hote. Une URL complete ("http://...")
// est lue telle quelle. Tout le reste donne null.
function lireAdresse(cible) {
  if (cible.charAt(0) == '/') {
    cible = 'http://localhost' + cible;
  } else if (!/^https?:/i.test(cible)) {
    return null;
  }
  try {
    return new URL(cible);
  } catch (e) {
    return null;
  }
}

function lireCookies(req) {
  return cookies.lireCookies(req.headers.cookie);
}

// le panier est stocke dans un cookie : id:qte|id:qte
function lirePanier(req) {
  var c = lireCookies(req);
  var panier = [];
  if (c.panier && c.panier != '') {
    var lignes = c.panier.split('|');
    for (var i = 0; i < lignes.length; i++) {
      if (lignes[i] == '') {
        continue;
      } // "panier=|" ne contient aucune ligne
      var l = lignes[i].split(':');
      panier.push({ id: l[0], qte: l[1] });
    }
  }
  return panier;
}

// cookie illisible par JavaScript (HttpOnly) et non envoye par les requetes
// venant d'autres sites, sauf navigation simple (SameSite=Lax)
function cookie(nom, valeur) {
  return nom + '=' + valeur + '; Path=/; HttpOnly; SameSite=Lax';
}

// en-tetes ajoutes a toutes les reponses
var ENTETES_SECURITE = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
  'Content-Security-Policy': "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'",
};

function panierEnCookie(panier) {
  var s = '';
  for (var i = 0; i < panier.length; i++) {
    if (i > 0) {
      s = s + '|';
    }
    s = s + panier[i].id + ':' + panier[i].qte;
  }
  return cookie('panier', encodeURIComponent(s));
}

// comparaison en temps constant : on compare des empreintes de meme longueur
function memeSecret(saisie, attendu) {
  if (typeof saisie != 'string') {
    return false;
  }
  var a = crypto.createHash('sha256').update(saisie).digest();
  var b = crypto.createHash('sha256').update(attendu).digest();
  return crypto.timingSafeEqual(a, b);
}

function motDePasseValide(saisie) {
  return ADMIN_PASS !== '' && memeSecret(saisie, ADMIN_PASS);
}

// secondes d'attente restantes pour cette adresse (0 si elle peut essayer)
function attenteAdmin(ip) {
  var e = echecsAdmin.get(ip);
  if (!e || e.nb < ESSAIS_MAX) {
    return 0;
  }
  var reste = e.dernier + DUREE_BLOCAGE - Date.now();
  if (reste <= 0) {
    echecsAdmin.delete(ip);
    return 0;
  }
  return Math.ceil(reste / 1000);
}

function noterEchecAdmin(ip) {
  var e = echecsAdmin.get(ip) || { nb: 0 };
  e.nb++;
  e.dernier = Date.now();
  echecsAdmin.set(ip, e);
}

// envoie une page HTML et compte une visite
function envoyer(res, html, entetes, statut) {
  // compte avant d'envoyer : le fichier est a jour quand le client recoit la page
  compterVisite();
  repondre(res, html, entetes, statut);
}

// envoie une page HTML sans compter de visite (page introuvable, fichier absent)
function repondre(res, html, entetes, statut) {
  var e = { 'Content-Type': 'text/html; charset=utf-8' };
  if (entetes) {
    for (var k in entetes) {
      e[k] = entetes[k];
    }
  }
  res.writeHead(statut || 200, e);
  res.end(Buffer.from(html, 'utf8'));
}

function messagesStock(cart) {
  var h = '';
  for (var i = 0; i < cart.missing.length; i++) {
    var p = cart.missing[i].product;
    h =
      h +
      '<SPAN CLASS="rouge">Stock insuffisant pour ' +
      escapeHtml(p.nom) +
      ' : ' +
      availableStock(p) +
      ' disponible(s).</SPAN><BR>\n';
  }
  return h;
}

function proteger(res, traitement) {
  try {
    traitement();
  } catch (e) {
    console.error(e);
    if (res.headersSent) {
      res.end();
      return;
    }
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Erreur interne du serveur');
  }
}

function pageIntrouvable(res) {
  var h = haut('Erreur');
  h =
    h +
    '<SPAN CLASS="moyen rouge"><B>Erreur 404 - Page introuvable</B></SPAN><BR><BR><A HREF="/?page=accueil">Retour a l\'accueil</A>\n';
  h = h + bas();
  // une page introuvable (fichier absent, favicon) ne compte pas de visite (#34)
  repondre(res, h, null, 404);
}

// lit le corps d'un POST ; au-dela de CORPS_MAX octets, repond 413 et
// n'appelle pas suite
function lireCorps(req, res, suite) {
  var morceaux = [];
  var taille = 0;
  var trop = false;
  req.on('data', function (d) {
    if (trop) {
      return;
    }
    taille = taille + d.length;
    if (taille > CORPS_MAX) {
      trop = true;
      morceaux = [];
      res.writeHead(413, { 'Content-Type': 'text/plain; charset=utf-8', Connection: 'close' });
      res.end('Requete trop volumineuse');
      req.resume();
      return;
    }
    morceaux.push(d);
  });
  req.on('end', function () {
    if (!trop) {
      suite(Buffer.concat(morceaux).toString());
    }
  });
}

function rediriger(res, adresse, cookies, statut) {
  var e = { Location: adresse };
  if (cookies) {
    e['Set-Cookie'] = cookies;
  }
  res.writeHead(statut || 302, e);
  res.end();
}

// attribut a ajouter aux images d'une liste, a partir de la 4e (hors ecran)
function differe(rang) {
  return rang >= 3 ? ' LOADING=lazy' : '';
}

// ----------------------------------------------------------
//  FICHIERS STATIQUES
// ----------------------------------------------------------
// les noms de fichiers ne changent pas avec leur contenu : durees de cache moderees
var SEMAINE = 'public, max-age=604800';
var HEURE = 'public, max-age=3600';
var TYPES = {
  css: { type: 'text/css; charset=utf-8', cache: HEURE, texte: true },
  js: { type: 'text/javascript; charset=utf-8', cache: HEURE, texte: true },
  html: { type: 'text/html; charset=utf-8', cache: 'no-cache', texte: true },
  gif: { type: 'image/gif', cache: SEMAINE },
  jpg: { type: 'image/jpeg', cache: SEMAINE },
  png: { type: 'image/png', cache: SEMAINE },
  webp: { type: 'image/webp', cache: SEMAINE },
  bmp: { type: 'image/bmp', cache: SEMAINE },
};

// 'br', 'gzip' ou null selon l'en-tete Accept-Encoding (q=0 signifie refuse)
function choisirEncodage(accepte) {
  var acceptes = {};
  String(accepte || '')
    .toLowerCase()
    .split(',')
    .forEach(function (element) {
      var morceaux = element.split(';');
      var q = /q=([0-9.]+)/.exec(morceaux[1] || '');
      acceptes[morceaux[0].trim()] = !q || Number(q[1]) > 0;
    });
  if (acceptes.br) {
    return 'br';
  }
  if (acceptes.gzip) {
    return 'gzip';
  }
  return null;
}

function servirFichier(req, res, fichier) {
  var ext = fichier.substring(fichier.lastIndexOf('.') + 1).toLowerCase();
  var t = TYPES[ext] || { type: 'application/octet-stream', cache: 'no-cache' };
  var contenu = fs.readFileSync(fichier);
  var e = { 'Content-Type': t.type, 'Cache-Control': t.cache };
  if (t.texte) {
    e['Vary'] = 'Accept-Encoding';
    var encodage = choisirEncodage(req.headers['accept-encoding']);
    if (encodage == 'br') {
      contenu = zlib.brotliCompressSync(contenu, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } });
    } else if (encodage == 'gzip') {
      contenu = zlib.gzipSync(contenu);
    }
    if (encodage) {
      e['Content-Encoding'] = encodage;
    }
  }
  e['Content-Length'] = contenu.length;
  res.writeHead(200, e);
  res.end(contenu);
}

// ----------------------------------------------------------
//  HTML : le haut de page
// ----------------------------------------------------------
function haut(titre) {
  var h = '';
  h = h + '<!doctype html>\n<html lang="fr">\n<head>\n';
  // meme encodage que l'en-tete HTTP
  h = h + '<meta charset="utf-8">\n';
  h = h + '<meta name="viewport" content="width=device-width, initial-scale=1">\n';
  h = h + '<TITLE>MEGASHOP 2000 - ' + titre + " - L'informatique PAS CHER !!!</TITLE>\n";
  h =
    h +
    '<META NAME="keywords" CONTENT="informatique, pas cher, ordinateur, pc, vente en ligne, promo, cd, cdr, disquette, modem, imprimante, souris, clavier, ecran, telephone, mp3, jeux, gratuit, gratuit, gratuit">\n';
  h = h + '<META NAME="description" CONTENT="vente de materiel informatique pas cher">\n';
  h = h + '<META NAME="GENERATOR" CONTENT="Notepad">\n';
  h = h + '<LINK REL="stylesheet" HREF="/css/style.css" TYPE="text/css">\n';
  h = h + '</head>\n';
  h =
    h +
    '<body BGCOLOR="#000080" TEXT="#FFFFFF" LINK="#FFFF00" VLINK="#FF9900" ALINK="#FF0000" BACKGROUND="/img/bg.gif">\n';
  h = h + '<A HREF="#contenu" CLASS="evitement">Aller au contenu</A>\n';
  h = h + '<DIV CLASS="site">\n';
  h = h + '<DIV CLASS="entete"><IMG SRC="/img/banniere.webp" WIDTH=780 HEIGHT=88 ALT="MEGASHOP 2000"></DIV>\n';
  h =
    h +
    '<DIV CLASS="bandeau"><B>*** PROMO NOEL : -10% avec le code NOEL10 *** Livraison GRATUITE des ' +
    cartLib.SEUIL_GRATUIT +
    " euros d'achat *** Paiement par cheque accepte *** Nouveaux produits toutes les semaines ***</B></DIV>\n";
  h = h + '<DIV CLASS="colonnes">\n';
  // ---- menu ----
  h = h + '<NAV CLASS="nav-site">\n';
  h = h + '<A HREF="/?page=accueil">Accueil</A>\n';
  h = h + '<A HREF="/?page=catalogue">Catalogue</A>\n';
  h = h + '<A HREF="/?page=panier">Mon panier</A>\n';
  h = h + '<A HREF="/?page=recherche">Recherche</A>\n';
  h = h + '<A HREF="/?page=livredor">Livre d\'or</A>\n';
  h = h + '<A HREF="/?page=contact">Contact</A>\n';
  h = h + '</NAV>\n';
  // ---- contenu : debut ----
  h = h + '<MAIN CLASS="contenu" ID="contenu">\n';
  h = h + '<SPAN CLASS="grand jaune"><B>&gt;&gt; ' + titre + '</B></SPAN><HR COLOR=#FF0000 WIDTH=100%>\n';
  return h;
}

// ----------------------------------------------------------
//  HTML : le bas de page
// ----------------------------------------------------------
function bas() {
  // la page en cours sera comptee par envoyer() : le visiteur voit son propre numero
  var h = '';
  h = h + '</MAIN>\n';
  // ---- encarts ----
  h = h + '<ASIDE CLASS="encarts">\n';
  h =
    h +
    '<DIV CLASS="promo-jour promo"><SPAN CLASS="blanc"><B>PROMO DU JOUR</B></SPAN><BR><IMG SRC="/img/new.gif" WIDTH=32 HEIGHT=16 ALT="Nouveau"><BR><SPAN CLASS="jaune">Modem 56K externe<BR>a saisir !!!</SPAN><BR><A HREF="/?page=produit&id=8"><SPAN CLASS="petit">cliquez ici</SPAN></A></DIV>\n';
  h = h + '<SPAN CLASS="vert">Vous etes le visiteur n&deg;<BR><B>' + (nb_visites + 1) + '</B></SPAN><BR><BR>\n';
  h = h + '<SPAN CLASS="petit">Nous sommes le ' + dates.dateLongue() + '</SPAN><BR><BR>\n';
  h =
    h +
    '<IMG SRC="/img/travaux.gif" WIDTH=60 HEIGHT=60 ALT=""><BR><SPAN CLASS="petit jaune">Site en constuction<BR>(certaines pages<BR>peuvent ne pas marcher)</SPAN><BR><BR>\n';
  h =
    h +
    '<IMG SRC="/img/ie.gif" WIDTH=88 HEIGHT=31 ALT="Best viewed with IE 6.0" LOADING=lazy><BR><IMG SRC="/img/res800.gif" WIDTH=88 HEIGHT=31 ALT="Optimise 800 x 600" LOADING=lazy><BR><IMG SRC="/img/notepad.gif" WIDTH=88 HEIGHT=31 ALT="Made with Notepad" LOADING=lazy><BR>\n';
  h = h + '</ASIDE>\n';
  h = h + '</DIV>\n';
  h =
    h +
    '<FOOTER CLASS="pied"><SPAN CLASS="petit gris">(c) 1999-2004 MEGASHOP 2000 - Tous droits reserves - <A HREF="/?page=mentions">Mentions legales</A> - <A HREF="/?page=admin">.</A></SPAN></FOOTER>\n';
  h = h + '</DIV>\n</body>\n</html>\n';
  return h;
}

// ----------------------------------------------------------
//  ADMINISTRATION
// ----------------------------------------------------------
function lireSession(req) {
  var id = lireCookies(req).admin;
  var s = id ? sessions.get(id) : undefined;
  if (s && s.expire < Date.now()) {
    sessions.delete(id);
    return undefined;
  }
  return s ? { id: id, csrf: s.csrf } : undefined;
}

function creerSession() {
  var id = crypto.randomBytes(32).toString('hex');
  sessions.set(id, { csrf: crypto.randomBytes(32).toString('hex'), expire: Date.now() + DUREE_SESSION });
  return id;
}

function cookieAdmin(valeur, dureeSecondes) {
  return 'admin=' + valeur + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + dureeSecondes;
}

// formulaire de l'administration : corps limite a 10 Ko
function lireFormulaire(req, res, suite) {
  // la limite se compte en octets : un caractere accentue en prend deux en UTF-8
  var morceaux = [];
  var taille = 0;
  var refuse = false;
  req.on('data', function (d) {
    if (refuse) {
      return;
    }
    taille = taille + d.length;
    if (taille > 10000) {
      refuse = true;
      morceaux = [];
      res.writeHead(413, { 'Content-Type': 'text/plain', Connection: 'close' });
      res.end('Formulaire trop grand');
      return;
    }
    morceaux.push(d);
  });
  req.on('end', function () {
    if (!refuse) {
      suite(lireParametres(Buffer.concat(morceaux).toString('utf8')));
    }
  });
}

function envoyerAdmin(res, contenu, statut, entetes) {
  var e = { 'Cache-Control': 'no-store' };
  for (var k in entetes) {
    e[k] = entetes[k];
  }
  envoyer(res, haut('Administration') + contenu + bas(), e, statut);
}

function formulaireConnexion(message) {
  return (
    (message ? '<SPAN CLASS="rouge">' + message + '</SPAN><BR>\n' : '') +
    '<FORM ACTION="/?page=admin" METHOD=POST ACCEPT-CHARSET="UTF-8"><LABEL FOR="admin-pass">Mot de passe : </LABEL><INPUT TYPE=password NAME=pass ID="admin-pass" SIZE=10> <INPUT TYPE=submit VALUE="OK"></FORM>\n'
  );
}

function connexion(req, res, f) {
  var ip = req.socket.remoteAddress;
  var attente = attenteAdmin(ip);
  if (attente > 0) {
    envoyerAdmin(res, '<SPAN>Trop de tentatives. Reessayez plus tard.</SPAN>\n', 429, {
      'Retry-After': String(attente),
    });
    return;
  }
  if (!motDePasseValide(f.pass)) {
    noterEchecAdmin(ip);
    envoyerAdmin(res, formulaireConnexion('Mot de passe incorrect.'), 401);
    return;
  }
  echecsAdmin.delete(ip);
  rediriger(res, '/?page=admin', cookieAdmin(creerSession(), DUREE_SESSION / 1000));
}

function actionAdmin(res, session, f) {
  if (!session || !memeSecret(f.csrf, session.csrf)) {
    envoyerAdmin(
      res,
      '<SPAN>Action refusee : session expiree ou jeton invalide. <A HREF="/?page=admin">Retour</A></SPAN>\n',
      403,
    );
    return;
  }
  if (f.action == 'deconnexion') {
    sessions.delete(session.id);
    rediriger(res, '/?page=admin', cookieAdmin('', 0));
    return;
  }
  if (f.action == 'supprimer') {
    ecrireCommandes(
      lireCommandes().filter(function (c) {
        return c.id != f.id;
      }),
    );
  } else if (f.action == 'stock') {
    var valeur = parseStock(f.val);
    if (valeur == null) {
      envoyerAdmin(
        res,
        '<SPAN CLASS="rouge">Stock invalide : entier positif ou nul attendu.</SPAN> <A HREF="/?page=admin">Retour</A>\n',
        400,
      );
      return;
    }
    var produits = lireProduits();
    for (var j = 0; j < produits.length; j++) {
      if (produits[j].id == f.id) {
        produits[j].stock = valeur;
      }
    }
    ecrireProduits(produits);
  }
  rediriger(res, '/?page=admin');
}

function tableauDeBord(session) {
  var cmds = lireCommandes();
  var produits = lireProduits();
  // debut commun a tous les formulaires d'action, avec le jeton anti-CSRF
  var form =
    '<FORM ACTION="/?page=admin" METHOD=POST ACCEPT-CHARSET="UTF-8"><INPUT TYPE=hidden NAME=csrf VALUE=' +
    session.csrf +
    '>';
  var h = '';
  h = h + '<SPAN CLASS="moyen"><B>Commandes</B></SPAN><BR>\n';
  h =
    h +
    '<DIV CLASS="tableau"><TABLE WIDTH=100% BORDER=1 CELLSPACING=0 CELLPADDING=3><TR BGCOLOR=#000066><TD><SPAN CLASS="petit">N&deg;</SPAN></TD><TD><SPAN CLASS="petit">Date</SPAN></TD><TD><SPAN CLASS="petit">Client</SPAN></TD><TD><SPAN CLASS="petit">Total</SPAN></TD><TD><SPAN CLASS="petit">Statut</SPAN></TD><TD>&nbsp;</TD></TR>\n';
  for (var i = 0; i < cmds.length; i++) {
    h =
      h +
      '<TR><TD><SPAN CLASS="petit">' +
      escapeHtml(cmds[i].id) +
      '</SPAN></TD><TD><SPAN CLASS="petit">' +
      escapeHtml(dates.afficherDate(cmds[i].date)) +
      '</SPAN></TD><TD><SPAN CLASS="petit">' +
      escapeHtml(cmds[i].nom) +
      ' (' +
      escapeHtml(cmds[i].email) +
      ')</SPAN></TD><TD><SPAN CLASS="petit">' +
      escapeHtml(formatMontant(cmds[i].total)) +
      ' &euro;</SPAN></TD><TD><SPAN CLASS="petit">' +
      escapeHtml(cmds[i].statut) +
      '</SPAN></TD><TD>' +
      form +
      '<INPUT TYPE=hidden NAME=action VALUE=supprimer><INPUT TYPE=hidden NAME=id VALUE=' +
      cmds[i].id +
      '><INPUT TYPE=submit VALUE="X" onClick="return confirm(\'Supprimer ??\')"></FORM></TD></TR>\n';
  }
  h = h + '</TABLE></DIV><BR>\n';
  h = h + '<SPAN CLASS="moyen"><B>Stock</B></SPAN><BR>\n';
  h = h + '<DIV CLASS="tableau"><TABLE WIDTH=100% BORDER=1 CELLSPACING=0 CELLPADDING=3>\n';
  for (var j = 0; j < produits.length; j++) {
    h =
      h +
      '<TR><TD><SPAN CLASS="petit">' +
      escapeHtml(produits[j].nom) +
      '</SPAN></TD><TD><SPAN CLASS="petit">' +
      escapeHtml(produits[j].stock) +
      '</SPAN></TD><TD>' +
      form +
      '<INPUT TYPE=hidden NAME=action VALUE=stock><INPUT TYPE=hidden NAME=id VALUE=' +
      produits[j].id +
      '><LABEL FOR="stock-' +
      produits[j].id +
      '" CLASS="invisible">Nouveau stock pour ' +
      escapeHtml(produits[j].nom) +
      '</LABEL><INPUT TYPE=text ID="stock-' +
      produits[j].id +
      '" NAME=val SIZE=3><INPUT TYPE=submit VALUE="ok"></FORM></TD></TR>\n';
  }
  h = h + '</TABLE></DIV><BR>\n';
  h = h + form + '<INPUT TYPE=hidden NAME=action VALUE=deconnexion><INPUT TYPE=submit VALUE="Se deconnecter"></FORM>\n';
  return h;
}

function pageAdmin(req, res, q) {
  if (!ADMIN_PASS) {
    envoyerAdmin(res, "<SPAN>Administration desactivee : la variable ADMIN_PASSWORD n'est pas definie.</SPAN>\n", 503);
    return;
  }
  if (req.method == 'POST') {
    lireFormulaire(req, res, function (f) {
      // session relue une fois le corps recu : une deconnexion pendant l'envoi annule l'action
      if (f.pass !== undefined) {
        connexion(req, res, f);
      } else {
        actionAdmin(res, lireSession(req), f);
      }
    });
    return;
  }
  var session = lireSession(req);
  if (q.action !== undefined) {
    envoyerAdmin(res, "<SPAN>Les actions d'administration se font en POST.</SPAN>\n", 405, { Allow: 'POST' });
    return;
  }
  envoyerAdmin(res, session ? tableauDeBord(session) : formulaireConnexion());
}

// ----------------------------------------------------------
//  HTML : le formulaire de commande, avec la saisie et les erreurs
// ----------------------------------------------------------
function pageCommande(valeurs, erreurs) {
  // controles HTML5 : le navigateur verifie avant l'envoi, le serveur reverifie
  function champ(libelle, nom, taille, attributs) {
    return (
      '<LABEL FOR="champ-' +
      nom +
      '">' +
      libelle +
      ' :</LABEL><INPUT ' +
      attributs +
      ' ID="champ-' +
      nom +
      '" NAME=' +
      nom +
      ' SIZE=' +
      taille +
      ' REQUIRED VALUE="' +
      escapeHtml(valeurs[nom]) +
      '">\n'
    );
  }
  var h = haut('Commander');
  h = h + listeErreurs("La commande n'a pas ete enregistree", erreurs);
  h =
    h +
    "<SPAN>Remplissez le formulaire ci-dessous. Paiement par cheque a l'ordre de MEGASHOP 2000 sous 8 jours.</SPAN><BR><BR>\n";
  h = h + '<FORM ACTION="/?page=valider" METHOD=POST>\n';
  h = h + '<INPUT TYPE=hidden NAME=jeton VALUE="' + nouveauJeton(formulaires, {}) + '">\n';
  h = h + '<DIV CLASS="champs">' + champ('Nom', 'nom', 30, 'TYPE=text MAXLENGTH=100');
  h = h + champ('Email', 'email', 30, 'TYPE=email MAXLENGTH=254');
  h = h + champ('Adresse', 'adresse', 30, 'TYPE=text MAXLENGTH=200');
  h = h + champ('Code postal', 'cp', 6, 'TYPE=text MAXLENGTH=5 PATTERN="[0-9]{5}" INPUTMODE=numeric');
  h = h + champ('Ville', 'ville', 20, 'TYPE=text MAXLENGTH=100');
  h = h + '<INPUT TYPE=submit VALUE="Valider la commande"></DIV></FORM>\n';
  h = h + bas();
  return h;
}

// ----------------------------------------------------------
//  HTML : liste des erreurs d'un formulaire
// ----------------------------------------------------------
function listeErreurs(titre, erreurs) {
  if (erreurs.length == 0) {
    return '';
  }
  var h = '<SPAN CLASS="rouge"><B>' + titre + ' :</B></SPAN><UL>\n';
  for (var i = 0; i < erreurs.length; i++) {
    h = h + '<LI><SPAN CLASS="rouge">' + escapeHtml(erreurs[i].message) + '</SPAN></LI>\n';
  }
  return h + '</UL>\n';
}

// ----------------------------------------------------------
//  HTML : le livre d'or, avec la saisie et les erreurs
// ----------------------------------------------------------
function pageLivreDor(valeurs, erreurs) {
  var m = lireLivreDor();
  var h = haut("Livre d'or");
  h = h + listeErreurs("Votre message n'a pas ete enregistre", erreurs);
  h = h + 'Laissez-nous un petit mot !<BR><BR>\n';
  h =
    h +
    '<FORM ACTION="/?page=livredor_ajout" METHOD=POST><LABEL FOR="livredor-nom">Nom : </LABEL><INPUT TYPE=text ID="livredor-nom" NAME=nom SIZE=20 MAXLENGTH=50 VALUE="' +
    escapeHtml(valeurs.nom) +
    '"><BR><LABEL FOR="livredor-message">Message :</LABEL><BR><TEXTAREA ID="livredor-message" NAME=message COLS=40 ROWS=4 MAXLENGTH=1000>' +
    escapeHtml(valeurs.message) +
    '</TEXTAREA><BR><INPUT TYPE=submit VALUE="Envoyer"></FORM><BR>\n';
  for (var i = m.length - 1; i >= 0; i--) {
    h =
      h +
      '<DIV CLASS="message"><DIV CLASS="message-titre"><SPAN CLASS="petit">' +
      escapeHtml(m[i].nom) +
      ' - ' +
      escapeHtml(dates.afficherDate(m[i].date)) +
      '</SPAN></DIV><DIV><SPAN>' +
      escapeHtml(m[i].message) +
      '</SPAN></DIV></DIV>\n';
  }
  h = h + bas();
  return h;
}

// ----------------------------------------------------------
//  LE SERVEUR
// ----------------------------------------------------------
function traiter(req, res) {
  for (var nom in ENTETES_SECURITE) {
    res.setHeader(nom, ENTETES_SECURITE[nom]);
  }
  var u = lireAdresse(req.url);
  if (u === null) {
    res.writeHead(400, { 'Content-Type': 'text/plain' });
    res.end('Requete invalide');
    return;
  }
  var pathname = u.pathname;
  var q = lireParametres(u.search);

  // pas de query string dans les logs : elle peut contenir des donnees sensibles
  console.log(new Date() + ' ' + req.method + ' ' + pathname + (q.page ? ' page=' + encodeURIComponent(q.page) : ''));

  // ---- fichiers statiques (css, js, images...) ----
  if (pathname != '/' && pathname != '/index.html') {
    // chemin decode puis resolu sous public/ ; "..", fichiers caches et
    // encodages invalides sont refuses
    var fichier = cheminStatique(RACINE_STATIQUE, pathname);
    if (fichier == null) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Interdit');
      return;
    }
    if (fs.existsSync(fichier) && fs.statSync(fichier).isFile()) {
      servirFichier(req, res, fichier);
      return;
    }
  }

  var page = q.page || 'accueil';

  // ======================= ACCUEIL =========================
  if (pathname == '/' || pathname == '/index.html') {
    if (page == 'accueil') {
      var p = lireProduits();
      var h = haut('Accueil');
      h = h + '<DIV CLASS="centre"><SPAN CLASS="titre vert"><B>Bienvenue sur MEGASHOP 2000 !!!</B></SPAN><BR>\n';
      h =
        h +
        '<SPAN>Le site N&deg;1 de l\'informatique pas chere</SPAN> <IMG SRC="/img/new.gif" WIDTH=32 HEIGHT=16 ALT="Nouveau"></DIV><BR>\n';
      h =
        h +
        'Vous cherchez du materiel <B>PAS CHER</B> ? Vous etes au bon endroit !!! Plus de 10 produits en stock, livres chez vous en 48h (sauf week-end et jours feries). Paiement par cheque.<BR><BR>\n';
      h = h + '<DIV CLASS="centre"><SPAN CLASS="moyen jaune"><B>- Nos produits vedettes -</B></SPAN></DIV><BR>\n';
      if (p.length == 0) {
        h = h + '<DIV CLASS="centre">Aucun produit pour le moment, revenez bientot !</DIV>\n';
      }
      h = h + '<DIV CLASS="vedettes">\n';
      for (var i = 0; i < 3 && i < p.length; i++) {
        h =
          h +
          '<DIV><A HREF="/?page=produit&id=' +
          p[i].id +
          '"><IMG SRC="/img/produits/' +
          p[i].image +
          '" WIDTH=120 HEIGHT=90 BORDER=2 ALT="' +
          escapeHtml(p[i].nom) +
          '"></A><BR><SPAN>' +
          p[i].nom +
          '</SPAN><BR><SPAN CLASS="vert"><B>' +
          formatMontant(ttc(p[i].prix)) +
          ' &euro; TTC</B></SPAN></DIV>\n';
      }
      h = h + '</DIV><BR>\n';
      h = h + bas();
      envoyer(res, h);

      // ===================== CATALOGUE =========================
    } else if (page == 'catalogue') {
      var p = lireProduits();
      if (q.tri == 'prix') {
        p.sort(function (a, b) {
          return Number(a.prix) - Number(b.prix);
        });
      }
      var h = haut('Catalogue');
      h =
        h +
        'Trier par : <A HREF="/?page=catalogue">defaut</A> | <A HREF="/?page=catalogue&tri=prix">prix</A> &nbsp;&nbsp; Categorie : <A HREF="/?page=catalogue&cat=stockage">stockage</A> | <A HREF="/?page=catalogue&cat=peripheriques">peripheriques</A> | <A HREF="/?page=catalogue&cat=reseau">reseau</A> | <A HREF="/?page=catalogue&cat=consommables">consommables</A><BR><BR>\n';
      h = h + '<UL CLASS="liste-produits">\n';
      var affiches = 0;
      for (var i = 0; i < p.length; i++) {
        if (p[i].cat == q.cat || q.cat == undefined) {
          h =
            h +
            '<LI CLASS="article"><A HREF="/?page=produit&id=' +
            p[i].id +
            '"><IMG SRC="/img/produits/' +
            p[i].image +
            '" WIDTH=100 HEIGHT=75 BORDER=0 ALT="' +
            escapeHtml(p[i].nom) +
            '"' +
            differe(affiches++) +
            '></A>';
          h =
            h +
            '<DIV CLASS="article-texte"><SPAN><B><A HREF="/?page=produit&id=' +
            p[i].id +
            '">' +
            p[i].nom +
            '</A></B><BR>' +
            p[i].desc +
            '</SPAN></DIV>';
          h =
            h +
            '<DIV CLASS="article-prix"><SPAN CLASS="vert"><B>' +
            formatMontant(ttc(p[i].prix)) +
            ' &euro;</B></SPAN><BR><A HREF="/?page=ajout&id=' +
            p[i].id +
            '&qte=1"><SPAN CLASS="petit">Ajouter</SPAN></A></DIV></LI>\n';
        }
      }
      h = h + '</UL>\n';
      h = h + bas();
      envoyer(res, h);

      // ====================== PRODUIT ==========================
    } else if (page == 'produit') {
      var p = getProduit(q.id);
      var h = haut('Fiche produit');
      if (p == null) {
        h = h + '<SPAN CLASS="rouge">Produit inconnu !!!</SPAN>\n';
      } else {
        h =
          h +
          '<DIV CLASS="fiche"><DIV><IMG SRC="/img/produits/' +
          p.image +
          '" WIDTH=200 HEIGHT=150 BORDER=3 ALT="' +
          escapeHtml(p.nom) +
          '"></DIV>\n';
        h =
          h +
          '<DIV CLASS="fiche-texte"><SPAN CLASS="moyen"><B>' +
          p.nom +
          '</B></SPAN><BR><BR><SPAN>' +
          p.desc +
          '</SPAN><BR><BR>\n';
        h = h + '<SPAN CLASS="grand vert"><B>' + formatMontant(ttc(p.prix)) + ' &euro; TTC</B></SPAN><BR><BR>\n';
        if (availableStock(p) > 0) {
          h = h + '<SPAN CLASS="vert"><B>EN STOCK</B> (' + availableStock(p) + ' disponibles)</SPAN><BR><BR>\n';
        } else {
          h = h + '<SPAN CLASS="rouge"><B>RUPTURE DE STOCK</B></SPAN><BR><BR>\n';
        }
        h =
          h +
          '<FORM ACTION="/" METHOD=GET><INPUT TYPE=hidden NAME=page VALUE=ajout><INPUT TYPE=hidden NAME=id VALUE=' +
          p.id +
          '><LABEL FOR="quantite">Quantite : </LABEL><INPUT TYPE=text ID="quantite" NAME=qte VALUE=1 SIZE=2> <INPUT TYPE=submit VALUE="Ajouter au panier"></FORM>\n';
        h = h + '</DIV></DIV>\n';
      }
      h = h + bas();
      envoyer(res, h);

      // ================== AJOUT AU PANIER ======================
    } else if (page == 'ajout') {
      var panier = lirePanier(req);
      var p = getProduit(q.id);
      if (p == null) {
        var h = haut('Erreur');
        h = h + '<SPAN CLASS="rouge">Produit inconnu !!!</SPAN>\n';
        h = h + bas();
        envoyer(res, h, null, 404);
        return;
      }
      var ligne = null;
      for (var i = 0; i < panier.length; i++) {
        if (panier[i].id == p.id) {
          ligne = panier[i];
        }
      }
      if (ligne == null) {
        ligne = { id: p.id, qte: 0 };
        panier.push(ligne);
      }
      var ajout = parseQuantity(q.qte);
      ligne.qte = (parseQuantity(ligne.qte) || 0) + ajout;
      if (ajout == null || parseQuantity(ligne.qte) == null) {
        var h = haut('Erreur');
        h = h + '<SPAN CLASS="rouge">Quantite invalide : entier positif attendu.</SPAN>\n';
        h = h + bas();
        envoyer(res, h, null, 400);
        return;
      }
      if (ligne.qte > availableStock(p)) {
        var h = haut('Erreur');
        h = h + '<SPAN CLASS="rouge">Stock insuffisant : ' + availableStock(p) + ' disponible(s).</SPAN>\n';
        h = h + bas();
        envoyer(res, h, null, 409);
        return;
      }
      rediriger(res, '/?page=panier', panierEnCookie(panier));

      // =================== SUPPRIMER UNE LIGNE =================
    } else if (page == 'suppr') {
      var panier = lirePanier(req);
      var nouveau = [];
      for (var i = 0; i < panier.length; i++) {
        if (Number(panier[i].id) != Number(q.id)) {
          nouveau.push(panier[i]);
        }
      }
      rediriger(res, '/?page=panier', panierEnCookie(nouveau));

      // ======================= PANIER ==========================
    } else if (page == 'panier') {
      var panier = lirePanier(req);
      var c = lireCookies(req);
      var cart = computeCart(panier, lireProduits(), c.remise);
      var h = haut('Mon panier');
      if (MESSAGES_PROMO.has(q.promo)) {
        h = h + '<SPAN CLASS="jaune">' + MESSAGES_PROMO.get(q.promo) + '</SPAN><BR><BR>\n';
      }
      if (cart.lines.length == 0) {
        h = h + 'Votre panier est vide. <A HREF="/?page=catalogue">Retour au catalogue</A>\n';
      } else {
        h =
          h +
          '<DIV CLASS="tableau"><TABLE WIDTH=100% BORDER=1 BORDERCOLOR=#FFFF00 CELLSPACING=0 CELLPADDING=3><TR BGCOLOR=#000066><TD><B>Produit</B></TD><TD><B>Prix</B></TD><TD><B>Qte</B></TD><TD><B>Total</B></TD><TD>&nbsp;</TD></TR>\n';
        for (var i = 0; i < cart.lines.length; i++) {
          var l = cart.lines[i];
          h =
            h +
            '<TR><TD>' +
            escapeHtml(l.product.nom) +
            '</TD><TD>' +
            formatMontant(l.prix) +
            ' &euro;</TD><TD>' +
            escapeHtml(l.qte) +
            '</TD><TD>' +
            formatMontant(l.subtotal) +
            ' &euro;</TD><TD><A HREF="/?page=suppr&id=' +
            escapeHtml(l.id) +
            '" onClick="return confirm(\'Etes vous sur ??\')"><SPAN CLASS="petit">supprimer</SPAN></A></TD></TR>\n';
        }
        h = h + '</TABLE></DIV><BR>\n';
        h = h + messagesStock(cart);
        h =
          h +
          '<SPAN>Sous-total : ' +
          formatMontant(cart.subtotal) +
          ' &euro;<BR>Remise : ' +
          cart.discount +
          ' %<BR>Frais de port : ' +
          formatMontant(cart.shipping) +
          ' &euro;<BR></SPAN><SPAN CLASS="moyen vert"><B>TOTAL A PAYER : ' +
          formatMontant(cart.total) +
          ' &euro;</B></SPAN><BR><BR>\n';
        h =
          h +
          '<FORM ACTION="/" METHOD=GET><INPUT TYPE=hidden NAME=page VALUE=code><LABEL FOR="code-promo">Code promo : </LABEL><INPUT TYPE=text ID="code-promo" NAME=code SIZE=10> <INPUT TYPE=submit VALUE="OK"></FORM><BR>\n';
        h = h + '<A HREF="/?page=commande" CLASS="lien-commander">Commander</A>\n';
      }
      h = h + bas();
      envoyer(res, h);

      // ===================== CODE PROMO ========================
    } else if (page == 'code') {
      var c = lireCookies(req);
      if (discountFor(q.code) == 0) {
        rediriger(res, '/?page=panier&promo=inconnu');
      } else if (q.code === c.remise) {
        rediriger(res, '/?page=panier&promo=deja');
      } else {
        rediriger(res, '/?page=panier&promo=ok', cookie('remise', q.code));
      }

      // ===================== COMMANDE ==========================
    } else if (page == 'commande') {
      envoyer(res, pageCommande({}, []));

      // ================= VALIDATION COMMANDE ===================
    } else if (page == 'valider') {
      lireCorps(req, res, function (corps) {
        proteger(res, function () {
          var champs = lireParametres(corps);
          // le jeton est consomme avant tout traitement : un second envoi du meme
          // formulaire, meme simultane, est refuse (le traitement est synchrone)
          if (!consommerJeton(formulaires, champs.jeton)) {
            var deja = [
              {
                champ: 'jeton',
                message: 'Ce formulaire a deja ete envoye ou a expire : verifiez vos commandes avant de le renvoyer',
              },
            ];
            envoyer(res, pageCommande(validerCommande(champs).valeurs, deja), null, 409);
            return;
          }
          var saisie = validerCommande(champs);
          if (saisie.erreurs.length > 0) {
            envoyer(res, pageCommande(saisie.valeurs, saisie.erreurs), null, 400);
            return;
          }
          var f = saisie.valeurs;
          var panier = lirePanier(req);
          var c = lireCookies(req);
          var produits = lireProduits();
          var cart = computeCart(panier, produits, c.remise);
          // panier vide, ou dont aucune ligne n'est valide
          if (cart.lines.length == 0) {
            var vide = [{ champ: 'panier', message: 'Votre panier est vide : ajoutez un produit avant de commander' }];
            envoyer(res, pageCommande(saisie.valeurs, vide), null, 400);
            return;
          }
          if (cart.missing.length > 0) {
            envoyer(
              res,
              haut('Erreur') + messagesStock(cart) + '<A HREF="/?page=panier">Retour au panier</A>\n' + bas(),
              null,
              409,
            );
            return;
          }
          var cmds = lireCommandes();
          for (var i = 0; i < cart.lines.length; i++) {
            cart.lines[i].product.stock = cart.lines[i].product.stock - cart.lines[i].qte;
          }
          var cmd = {
            id: prochainId(cmds),
            date: dates.dateIso(),
            nom: f.nom,
            email: f.email,
            adresse: f.adresse,
            cp: f.cp,
            ville: f.ville,
            lignes: cart.lines.map(function (l) {
              return { id: l.id, qte: l.qte, prix: l.prix };
            }),
            total: cart.total,
            statut: 'nouvelle',
          };
          cmds.push(cmd);
          ecrireCommandes(cmds);
          ecrireProduits(produits);
          // TODO envoyer un mail de confirmation (marche pas sur le serveur de l'ecole)
          // Post/Redirect/Get : recharger la confirmation ne renvoie pas le formulaire
          var jeton = nouveauJeton(confirmations, { id: cmd.id, nom: cmd.nom, date: cmd.date, total: cmd.total });
          rediriger(
            res,
            '/?page=confirmation',
            [cookie('panier', ''), cookie('remise', 0), cookie('confirmation', jeton)],
            303,
          );
        });
      });

      // ================= CONFIRMATION COMMANDE =================
    } else if (page == 'confirmation') {
      var jeton = lireCookies(req).confirmation;
      var cmd = null;
      purger(confirmations);
      if (jeton && Object.prototype.hasOwnProperty.call(confirmations, jeton)) {
        cmd = confirmations[jeton];
      }
      var h = haut('Commande enregistree');
      if (cmd == null) {
        h = h + 'Aucune commande recente. <A HREF="/?page=catalogue">Retour au catalogue</A>\n';
      } else {
        h = h + '<SPAN CLASS="moyen vert"><B>Merci ' + escapeHtml(cmd.nom) + ' !</B></SPAN><BR><BR>\n';
        h =
          h +
          '<SPAN>Votre commande n&deg;' +
          escapeHtml(cmd.id) +
          ' du ' +
          escapeHtml(dates.afficherDate(cmd.date)) +
          ' a bien ete enregistree.<BR>Montant : <B>' +
          escapeHtml(formatMontant(cmd.total)) +
          ' &euro;</B><BR>Envoyez votre cheque a : MEGASHOP 2000, 12 rue des Lilas, 59000 LILLE.</SPAN><BR>\n';
      }
      h = h + bas();
      envoyer(res, h);

      // ===================== RECHERCHE =========================
    } else if (page == 'recherche') {
      var h = haut('Recherche');
      h =
        h +
        '<FORM ACTION="/" METHOD=GET><INPUT TYPE=hidden NAME=page VALUE=recherche><LABEL FOR="recherche-mot">Produit a chercher : </LABEL><INPUT TYPE=search ID="recherche-mot" NAME=mot SIZE=25> <INPUT TYPE=submit VALUE="Chercher"></FORM><BR>\n';
      var mot = q.mot;
      if (Array.isArray(mot)) {
        mot = mot[0];
      }
      if (mot) {
        // compte en caracteres, pas en unites UTF-16 : un emoji n'est jamais coupe en deux
        mot = Array.from(mot).slice(0, RECHERCHE_MAX).join('');
        // un accent seul ou des espaces donnent un terme vide, qui trouverait tout
        var cherche = normaliser(mot).trim();
        var p = lireProduits();
        h = h + '<SPAN>Resultats pour : <B>' + escapeHtml(mot) + '</B></SPAN><BR><BR>\n';
        var nb = 0;
        var liste = '';
        for (var i = 0; i < p.length; i++) {
          if (cherche != '' && normaliser(p[i].nom).indexOf(cherche) != -1) {
            liste =
              liste +
              '<LI CLASS="article"><A HREF="/?page=produit&id=' +
              p[i].id +
              '"><IMG SRC="/img/produits/' +
              p[i].image +
              '" WIDTH=100 HEIGHT=75 BORDER=0 ALT="' +
              escapeHtml(p[i].nom) +
              '"' +
              differe(nb++) +
              '></A>';
            liste =
              liste +
              '<DIV CLASS="article-texte"><SPAN><B><A HREF="/?page=produit&id=' +
              p[i].id +
              '">' +
              p[i].nom +
              '</A></B><BR>' +
              p[i].desc +
              '</SPAN></DIV>';
            liste =
              liste +
              '<DIV CLASS="article-prix"><SPAN CLASS="vert"><B>' +
              formatMontant(ttc(p[i].prix)) +
              ' &euro;</B></SPAN></DIV></LI>\n';
          }
        }
        if (nb > 0) {
          h = h + '<UL CLASS="liste-produits">\n' + liste + '</UL>\n';
        }
        if (nb == 0) {
          h = h + 'Aucun resultat.\n';
        }
      }
      h = h + bas();
      envoyer(res, h);

      // ==================== LIVRE D'OR =========================
    } else if (page == 'livredor') {
      envoyer(res, pageLivreDor({}, []));
    } else if (page == 'livredor_ajout') {
      lireCorps(req, res, function (corps) {
        proteger(res, function () {
          var saisie = validerMessage(lireParametres(corps));
          if (saisie.erreurs.length > 0) {
            envoyer(res, pageLivreDor(saisie.valeurs, saisie.erreurs), null, 400);
            return;
          }
          var f = saisie.valeurs;
          var m = lireLivreDor();
          m.push({ nom: f.nom, message: f.message, date: dates.dateIso() });
          stockage.writeJson(fichierDonnees('livredor.json'), m);
          rediriger(res, '/?page=livredor');
        });
      });

      // ====================== CONTACT ==========================
    } else if (page == 'contact') {
      var h = haut('Contact');
      h =
        h +
        'MEGASHOP 2000<BR>12 rue des Lilas<BR>59000 LILLE<BR>Tel : 03 20 00 00 00 (de 9h a 12h)<BR>Email : <A HREF="mailto:jm@megashop2000.fr">jm@megashop2000.fr</A><BR><BR>\n';
      // l'ancien formulaire postait vers /cgi-bin/formmail.pl, qui n'a jamais existe (#41)
      h = h + 'Pour nous ecrire, envoyez un e-mail a <A HREF="mailto:jm@megashop2000.fr">jm@megashop2000.fr</A>.\n';
      h = h + bas();
      envoyer(res, h);

      // ================== MENTIONS LEGALES =====================
    } else if (page == 'mentions') {
      var h = haut('Mentions legales');
      h =
        h +
        "<SPAN>MEGASHOP 2000 - SARL au capital de 7 622 euros - RCS Lille B 123 456 789.<BR>Directeur de la publication : Jean-Michel D.<BR>Hebergeur : le PC du salon.<BR>Les prix sont indiques TTC (TVA a 20 %). Les photos ne sont pas contractuelles.<BR>Conformement a la loi Informatique et Libertes, vous disposez d'un droit d'acces a vos donnees (declaration CNIL en cours).</SPAN>\n";
      h = h + bas();
      envoyer(res, h);

      // ======================= ADMIN ===========================
    } else if (page == 'admin') {
      pageAdmin(req, res, q);

      // ======================== 404 ============================
    } else {
      pageIntrouvable(res);
    }
  } else {
    pageIntrouvable(res);
  }
}

var server = http.createServer(function (req, res) {
  proteger(res, function () {
    traiter(req, res);
  });
});

try {
  stockage.checkList(fichierDonnees('produits.json'));
  stockage.checkList(fichierDonnees('commandes.json'));
  stockage.checkList(fichierDonnees('livredor.json'));
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
server.listen(PORT);
console.log('MEGASHOP 2000 demarre sur le port ' + PORT);
