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
var escapeHtml = require('./lib/html.js').escapeHtml;
var cookies = require('./lib/cookies.js');
var crypto = require('crypto');
var zlib = require('zlib');

var PORT = 8080;
var tva = 0.196;           // pareil mais en decimal (ne pas toucher)
// sans mot de passe dans l'environnement, l'administration est desactivee
var ADMIN_PASS = process.env.ADMIN_PASSWORD || '';
var ESSAIS_MAX = 5;                    // echecs admin toleres par adresse IP
var DUREE_BLOCAGE = 15 * 60 * 1000;    // puis attente de 15 minutes
var echecsAdmin = new Map();
var formatMontant = require('./lib/format').formatMontant;
var DUREE_SESSION = 60 * 60 * 1000;    // une heure
var sessions = new Map();              // perdues au redemarrage du serveur
var EURO_EN_FRANCS = 6.55957;
var MESSAGES_PROMO = new Map([
  ['ok', 'Code promo applique.'],
  ['inconnu', 'Code promo inconnu.'],
  ['deja', 'Ce code promo est deja applique.']
]);
var nb_visites = 0;

try {
  nb_visites = parseInt(fs.readFileSync('data/compteur.txt'));
} catch (e) {
  nb_visites = 0;
}

// ----------------------------------------------------------
//  FONCTIONS (on les a mises en haut c'est plus facile)
// ----------------------------------------------------------
function lireProduits() {
  return stockage.readJson('data/produits.json');
}

function ecrireProduits(p) {
  stockage.writeJson('data/produits.json', p);
}

function lireCommandes() {
  return stockage.readJson('data/commandes.json');
}

function prochainId(cmds) {
  return cmds.reduce(function (max, c) { return Math.max(max, Number(c.id) || 0); }, 0) + 1;
}

function ecrireCommandes(c) {
  stockage.writeJson('data/commandes.json', c);
}

function lireLivreDor() {
  return stockage.readJson('data/livredor.json');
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

function francs(euros) {
  return euros * EURO_EN_FRANCS;
}

// parametres d'une URL ou d'un formulaire ; en cas de doublon, le premier gagne
function lireParametres(texte) {
  var params = Object.create(null);
  new URLSearchParams(texte).forEach(function (valeur, nom) {
    if (!(nom in params)) { params[nom] = valeur; }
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
      var l = lignes[i].split(':');
      panier.push({ id: l[0], qte: l[1] });
    }
  }
  return panier;
}

function panierEnCookie(panier) {
  var s = '';
  for (var i = 0; i < panier.length; i++) {
    if (i > 0) { s = s + '|'; }
    s = s + panier[i].id + ':' + panier[i].qte;
  }
  return 'panier=' + encodeURIComponent(s) + '; path=/';
}

// comparaison en temps constant : on compare des empreintes de meme longueur
function memeSecret(saisie, attendu) {
  if (typeof saisie != 'string') { return false; }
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
  if (!e || e.nb < ESSAIS_MAX) { return 0; }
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

function envoyer(res, html, entetes, statut) {
  var e = { 'Content-Type': 'text/html; charset=iso-8859-1' };
  if (entetes) {
    for (var k in entetes) { e[k] = entetes[k]; }
  }
  res.writeHead(statut || 200, e);
  res.end(Buffer.from(html, 'latin1'));
}

function messagesStock(cart) {
  var h = '';
  for (var i = 0; i < cart.missing.length; i++) {
    var p = cart.missing[i].product;
    h = h + '<FONT COLOR=#FF0000>Stock insuffisant pour ' + escapeHtml(p.nom) + ' : ' + availableStock(p) + ' disponible(s).</FONT><BR>\n';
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
  h = h + '<FONT SIZE=3 COLOR=#FF0000><B>Erreur 404 - Page introuvable</B></FONT><BR><BR><A HREF="/?page=accueil">Retour a l\'accueil</A>\n';
  h = h + bas();
  envoyer(res, h, null, 404);
}

function rediriger(res, adresse, cookies) {
  var e = { 'Location': adresse };
  if (cookies) { e['Set-Cookie'] = cookies; }
  res.writeHead(302, e);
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
  css:  { type: 'text/css; charset=utf-8', cache: HEURE, texte: true },
  js:   { type: 'text/javascript; charset=utf-8', cache: HEURE, texte: true },
  html: { type: 'text/html; charset=iso-8859-1', cache: 'no-cache', texte: true },
  gif:  { type: 'image/gif', cache: SEMAINE },
  jpg:  { type: 'image/jpeg', cache: SEMAINE },
  png:  { type: 'image/png', cache: SEMAINE },
  webp: { type: 'image/webp', cache: SEMAINE },
  bmp:  { type: 'image/bmp', cache: SEMAINE }
};

// 'br', 'gzip' ou null selon l'en-tete Accept-Encoding (q=0 signifie refuse)
function choisirEncodage(accepte) {
  var acceptes = {};
  String(accepte || '').toLowerCase().split(',').forEach(function (element) {
    var morceaux = element.split(';');
    var q = /q=([0-9.]+)/.exec(morceaux[1] || '');
    acceptes[morceaux[0].trim()] = !q || Number(q[1]) > 0;
  });
  if (acceptes.br) { return 'br'; }
  if (acceptes.gzip) { return 'gzip'; }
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
    if (encodage) { e['Content-Encoding'] = encodage; }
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
  // meme encodage que l'en-tete HTTP (le passage en UTF-8 releve de #38)
  h = h + '<meta charset="iso-8859-1">\n';
  h = h + '<meta name="viewport" content="width=device-width, initial-scale=1">\n';
  h = h + '<TITLE>MEGASHOP 2000 - ' + titre + ' - L\'informatique PAS CHER !!!</TITLE>\n';
  h = h + '<META NAME="keywords" CONTENT="informatique, pas cher, ordinateur, pc, vente en ligne, promo, cd, cdr, disquette, modem, imprimante, souris, clavier, ecran, telephone, mp3, jeux, gratuit, gratuit, gratuit">\n';
  h = h + '<META NAME="description" CONTENT="vente de materiel informatique pas cher">\n';
  h = h + '<META NAME="GENERATOR" CONTENT="Notepad">\n';
  h = h + '<LINK REL="stylesheet" HREF="/css/style.css" TYPE="text/css">\n';
  h = h + '<STYLE>\n  TD { font-size: 12px; }\n  .rouge { color: red }\n</STYLE>\n';
  h = h + '<SCRIPT LANGUAGE="JavaScript" SRC="/js/scripts.js"></SCRIPT>\n';
  h = h + '</head>\n';
  h = h + '<body BGCOLOR="#000080" TEXT="#FFFFFF" LINK="#FFFF00" VLINK="#FF9900" ALINK="#FF0000" BACKGROUND="/img/bg.gif" onLoad="defile();">\n';
  h = h + '<DIV CLASS="site">\n';
  h = h + '<DIV CLASS="entete"><IMG SRC="/img/banniere.webp" WIDTH=780 HEIGHT=88 ALT="MEGASHOP 2000"></DIV>\n';
  h = h + '<DIV CLASS="bandeau"><MARQUEE BEHAVIOR=scroll SCROLLAMOUNT=4 WIDTH=100%><FONT FACE="Arial" SIZE=2 COLOR=#FFFF00><B>*** PROMO NOEL : -10% avec le code NOEL10 *** Livraison GRATUITE des ' + cartLib.SEUIL_GRATUIT + ' euros d\'achat *** Paiement par cheque accepte *** Nouveaux produits toutes les semaines ***</B></FONT></MARQUEE></DIV>\n';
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
  h = h + '<MAIN CLASS="contenu">\n';
  h = h + '<FONT FACE="Comic Sans MS" SIZE=4 COLOR=#FFFF00><B><BLINK>&gt;&gt;</BLINK> ' + titre + '</B></FONT><HR COLOR=#FF0000 WIDTH=100%>\n';
  return h;
}

// ----------------------------------------------------------
//  HTML : le bas de page
// ----------------------------------------------------------
function bas() {
  var h = '';
  h = h + '</MAIN>\n';
  // ---- encarts ----
  h = h + '<ASIDE CLASS="encarts">\n';
  h = h + '<DIV CLASS="promo-jour"><FONT COLOR=#FFFFFF SIZE=2><B>PROMO DU JOUR</B></FONT><BR><IMG SRC="/img/new.gif" WIDTH=32 HEIGHT=16><BR><FONT COLOR=#FFFF00 SIZE=2>Modem 56K externe<BR>a saisir !!!</FONT><BR><A HREF="/?page=produit&id=8"><FONT SIZE=1>cliquez ici</FONT></A></DIV>\n';
  h = h + '<FONT SIZE=2 COLOR=#00FF00>Vous etes le visiteur n&deg;<BR><B>' + nb_visites + '</B></FONT><BR><BR>\n';
  h = h + '<SCRIPT LANGUAGE="JavaScript">document.write("<FONT SIZE=1>Nous sommes le " + dateDuJour() + "</FONT>");</SCRIPT><BR><BR>\n';
  h = h + '<A HREF="#" onClick="this.style.behavior=\'url(#default#homepage)\';this.setHomePage(\'http://www.megashop2000.fr\');return false;"><FONT SIZE=1>Definir comme page d\'accueil</FONT></A><BR>\n';
  h = h + '<A HREF="javascript:favoris()"><FONT SIZE=1>Ajouter aux favoris</FONT></A><BR><BR>\n';
  h = h + '<IMG SRC="/img/travaux.gif" WIDTH=60 HEIGHT=60><BR><FONT SIZE=1 COLOR=#FFFF00>Site en constuction<BR>(certaines pages<BR>peuvent ne pas marcher)</FONT><BR><BR>\n';
  h = h + '<IMG SRC="/img/ie.gif" WIDTH=88 HEIGHT=31 LOADING=lazy><BR><IMG SRC="/img/res800.gif" WIDTH=88 HEIGHT=31 LOADING=lazy><BR><IMG SRC="/img/notepad.gif" WIDTH=88 HEIGHT=31 LOADING=lazy><BR>\n';
  h = h + '</ASIDE>\n';
  h = h + '</DIV>\n';
  h = h + '<FOOTER CLASS="pied"><FONT SIZE=1 COLOR=#999999>(c) 1999-2004 MEGASHOP 2000 - Tous droits reserves - <A HREF="/?page=mentions">Mentions legales</A> - <A HREF="/?page=admin">.</A></FONT></FOOTER>\n';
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
    if (refuse) { return; }
    taille = taille + d.length;
    if (taille > 10000) {
      refuse = true;
      morceaux = [];
      res.writeHead(413, { 'Content-Type': 'text/plain', 'Connection': 'close' });
      res.end('Formulaire trop grand');
      return;
    }
    morceaux.push(d);
  });
  req.on('end', function () {
    if (!refuse) { suite(lireParametres(Buffer.concat(morceaux).toString('utf8'))); }
  });
}

function envoyerAdmin(res, contenu, statut, entetes) {
  var e = { 'Cache-Control': 'no-store' };
  for (var k in entetes) { e[k] = entetes[k]; }
  envoyer(res, haut('Administration') + contenu + bas(), e, statut);
}

function formulaireConnexion(message) {
  return (message ? '<FONT SIZE=2 COLOR=#FF0000>' + message + '</FONT><BR>\n' : '')
    + '<FORM ACTION="/?page=admin" METHOD=POST ACCEPT-CHARSET="UTF-8"><FONT SIZE=2>Mot de passe : </FONT><INPUT TYPE=password NAME=pass SIZE=10> <INPUT TYPE=submit VALUE="OK"></FORM>\n';
}

function connexion(req, res, f) {
  var ip = req.socket.remoteAddress;
  var attente = attenteAdmin(ip);
  if (attente > 0) {
    envoyerAdmin(res, '<FONT SIZE=2>Trop de tentatives. Reessayez plus tard.</FONT>\n', 429, { 'Retry-After': String(attente) });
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
    envoyerAdmin(res, '<FONT SIZE=2>Action refusee : session expiree ou jeton invalide. <A HREF="/?page=admin">Retour</A></FONT>\n', 403);
    return;
  }
  if (f.action == 'deconnexion') {
    sessions.delete(session.id);
    rediriger(res, '/?page=admin', cookieAdmin('', 0));
    return;
  }
  if (f.action == 'supprimer') {
    ecrireCommandes(lireCommandes().filter(function (c) { return c.id != f.id; }));
  } else if (f.action == 'stock') {
    var valeur = parseStock(f.val);
    if (valeur == null) {
      envoyerAdmin(res, '<FONT COLOR=#FF0000>Stock invalide : entier positif ou nul attendu.</FONT> <A HREF="/?page=admin">Retour</A>\n', 400);
      return;
    }
    var produits = lireProduits();
    for (var j = 0; j < produits.length; j++) {
      if (produits[j].id == f.id) { produits[j].stock = valeur; }
    }
    ecrireProduits(produits);
  }
  rediriger(res, '/?page=admin');
}

function tableauDeBord(session) {
  var cmds = lireCommandes();
  var produits = lireProduits();
  // debut commun a tous les formulaires d'action, avec le jeton anti-CSRF
  var form = '<FORM ACTION="/?page=admin" METHOD=POST ACCEPT-CHARSET="UTF-8"><INPUT TYPE=hidden NAME=csrf VALUE=' + session.csrf + '>';
  var h = '';
  h = h + '<FONT SIZE=3><B>Commandes</B></FONT><BR>\n';
  h = h + '<DIV CLASS="tableau"><TABLE WIDTH=100% BORDER=1 CELLSPACING=0 CELLPADDING=3><TR BGCOLOR=#000066><TD><FONT SIZE=1>N&deg;</FONT></TD><TD><FONT SIZE=1>Date</FONT></TD><TD><FONT SIZE=1>Client</FONT></TD><TD><FONT SIZE=1>Total</FONT></TD><TD><FONT SIZE=1>Statut</FONT></TD><TD>&nbsp;</TD></TR>\n';
  for (var i = 0; i < cmds.length; i++) {
    h = h + '<TR><TD><FONT SIZE=1>' + escapeHtml(cmds[i].id) + '</FONT></TD><TD><FONT SIZE=1>' + escapeHtml(cmds[i].date) + '</FONT></TD><TD><FONT SIZE=1>' + escapeHtml(cmds[i].nom) + ' (' + escapeHtml(cmds[i].email) + ')</FONT></TD><TD><FONT SIZE=1>' + escapeHtml(formatMontant(cmds[i].total)) + ' &euro;</FONT></TD><TD><FONT SIZE=1>' + escapeHtml(cmds[i].statut) + '</FONT></TD><TD>' + form + '<INPUT TYPE=hidden NAME=action VALUE=supprimer><INPUT TYPE=hidden NAME=id VALUE=' + cmds[i].id + '><INPUT TYPE=submit VALUE="X" onClick="return confirm(\'Supprimer ??\')"></FORM></TD></TR>\n';
  }
  h = h + '</TABLE></DIV><BR>\n';
  h = h + '<FONT SIZE=3><B>Stock</B></FONT><BR>\n';
  h = h + '<DIV CLASS="tableau"><TABLE WIDTH=100% BORDER=1 CELLSPACING=0 CELLPADDING=3>\n';
  for (var j = 0; j < produits.length; j++) {
    h = h + '<TR><TD><FONT SIZE=1>' + escapeHtml(produits[j].nom) + '</FONT></TD><TD><FONT SIZE=1>' + escapeHtml(produits[j].stock) + '</FONT></TD><TD>' + form + '<INPUT TYPE=hidden NAME=action VALUE=stock><INPUT TYPE=hidden NAME=id VALUE=' + produits[j].id + '><INPUT TYPE=text NAME=val SIZE=3><INPUT TYPE=submit VALUE="ok"></FORM></TD></TR>\n';
  }
  h = h + '</TABLE></DIV><BR>\n';
  h = h + form + '<INPUT TYPE=hidden NAME=action VALUE=deconnexion><INPUT TYPE=submit VALUE="Se deconnecter"></FORM>\n';
  return h;
}

function pageAdmin(req, res, q) {
  if (!ADMIN_PASS) {
    envoyerAdmin(res, '<FONT SIZE=2>Administration desactivee : la variable ADMIN_PASSWORD n\'est pas definie.</FONT>\n', 503);
    return;
  }
  if (req.method == 'POST') {
    lireFormulaire(req, res, function (f) {
      // session relue une fois le corps recu : une deconnexion pendant l'envoi annule l'action
      if (f.pass !== undefined) { connexion(req, res, f); } else { actionAdmin(res, lireSession(req), f); }
    });
    return;
  }
  var session = lireSession(req);
  if (q.action !== undefined) {
    envoyerAdmin(res, '<FONT SIZE=2>Les actions d\'administration se font en POST.</FONT>\n', 405, { 'Allow': 'POST' });
    return;
  }
  envoyerAdmin(res, session ? tableauDeBord(session) : formulaireConnexion());
}

// ----------------------------------------------------------
//  LE SERVEUR
// ----------------------------------------------------------
function traiter(req, res) {
  var u = lireAdresse(req.url);
  if (u === null) {
    res.writeHead(400, { 'Content-Type': 'text/plain' });
    res.end('Requete invalide');
    return;
  }
  var pathname = u.pathname;
  var q = lireParametres(u.search);

  nb_visites++;
  fs.writeFileSync('data/compteur.txt', '' + nb_visites);
  // pas de query string dans les logs : elle peut contenir des donnees sensibles
  console.log(new Date() + ' ' + req.method + ' ' + pathname + (q.page ? ' page=' + encodeURIComponent(q.page) : ''));

  // ---- fichiers statiques (css, js, images...) ----
  if (pathname != '/' && pathname != '/index.html') {
    if (pathname.indexOf('..') != -1) {   // securite
      res.writeHead(403);
      res.end('Interdit');
      return;
    }
    var fichier = 'public' + pathname;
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
      h = h + '<CENTER><FONT FACE="Comic Sans MS" SIZE=5 COLOR=#00FF00><B>Bienvenue sur MEGASHOP 2000 !!!</B></FONT><BR>\n';
      h = h + '<FONT SIZE=2>Le site N&deg;1 de l\'informatique pas chere</FONT> <IMG SRC="/img/new.gif" WIDTH=32 HEIGHT=16></CENTER><BR>\n';
      h = h + '<FONT SIZE=2>Vous cherchez du materiel <B>PAS CHER</B> ? Vous etes au bon endroit !!! Plus de 10 produits en stock, livres chez vous en 48h (sauf week-end et jours feries). Paiement par cheque.</FONT><BR><BR>\n';
      h = h + '<CENTER><FONT COLOR=#FFFF00 SIZE=3><B>- Nos produits vedettes -</B></FONT></CENTER><BR>\n';
      h = h + '<DIV CLASS="vedettes">\n';
      for (var i = 0; i < 3; i++) {
        h = h + '<DIV><A HREF="/?page=produit&id=' + p[i].id + '"><IMG SRC="/img/produits/' + p[i].image + '" WIDTH=120 HEIGHT=90 BORDER=2></A><BR><FONT SIZE=2>' + p[i].nom + '</FONT><BR><FONT COLOR=#00FF00 SIZE=2><B>' + formatMontant(ttc(p[i].prix)) + ' &euro; TTC</B></FONT></DIV>\n';
      }
      h = h + '</DIV><BR>\n';
      h = h + '<CENTER><A HREF="/old/frames.html"><FONT SIZE=1>Version a frames (ancienne version du site)</FONT></A></CENTER>\n';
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
      h = h + '<FONT SIZE=2>Trier par : <A HREF="/?page=catalogue">defaut</A> | <A HREF="/?page=catalogue&tri=prix">prix</A> &nbsp;&nbsp; Categorie : <A HREF="/?page=catalogue&cat=stockage">stockage</A> | <A HREF="/?page=catalogue&cat=peripheriques">peripheriques</A> | <A HREF="/?page=catalogue&cat=reseau">reseau</A> | <A HREF="/?page=catalogue&cat=consommables">consommables</A></FONT><BR><BR>\n';
      h = h + '<UL CLASS="liste-produits">\n';
      var affiches = 0;
      for (var i = 0; i < p.length; i++) {
        if (p[i].cat == q.cat || q.cat == undefined) {
          h = h + '<LI CLASS="article"><A HREF="/?page=produit&id=' + p[i].id + '"><IMG SRC="/img/produits/' + p[i].image + '" WIDTH=100 HEIGHT=75 BORDER=0' + differe(affiches++) + '></A>';
          h = h + '<DIV CLASS="article-texte"><FONT SIZE=2><B><A HREF="/?page=produit&id=' + p[i].id + '">' + p[i].nom + '</A></B><BR>' + p[i].desc + '</FONT></DIV>';
          h = h + '<DIV CLASS="article-prix"><FONT COLOR=#00FF00 SIZE=2><B>' + formatMontant(ttc(p[i].prix)) + ' &euro;</B></FONT><BR><FONT SIZE=1>(' + formatMontant(francs(ttc(p[i].prix))) + ' F)</FONT><BR><A HREF="/?page=ajout&id=' + p[i].id + '&qte=1"><FONT SIZE=1>Ajouter</FONT></A></DIV></LI>\n';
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
        h = h + '<FONT COLOR=#FF0000>Produit inconnu !!!</FONT>\n';
      } else {
        h = h + '<DIV CLASS="fiche"><DIV><IMG SRC="/img/produits/' + p.image + '" WIDTH=200 HEIGHT=150 BORDER=3></DIV>\n';
        h = h + '<DIV CLASS="fiche-texte"><FONT SIZE=3><B>' + p.nom + '</B></FONT><BR><BR><FONT SIZE=2>' + p.desc + '</FONT><BR><BR>\n';
        h = h + '<FONT COLOR=#00FF00 SIZE=4><B>' + formatMontant(ttc(p.prix)) + ' &euro; TTC</B></FONT><BR><FONT SIZE=1>soit ' + formatMontant(francs(ttc(p.prix))) + ' F</FONT><BR><BR>\n';
        if (availableStock(p) > 0) {
          h = h + '<FONT COLOR=#00FF00 SIZE=2><B>EN STOCK</B> (' + availableStock(p) + ' disponibles)</FONT><BR><BR>\n';
        } else {
          h = h + '<FONT COLOR=#FF0000 SIZE=2><B>RUPTURE DE STOCK</B></FONT><BR><BR>\n';
        }
        h = h + '<FORM ACTION="/" METHOD=GET><INPUT TYPE=hidden NAME=page VALUE=ajout><INPUT TYPE=hidden NAME=id VALUE=' + p.id + '>Quantite : <INPUT TYPE=text NAME=qte VALUE=1 SIZE=2> <INPUT TYPE=submit VALUE="Ajouter au panier"></FORM>\n';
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
        h = h + '<FONT COLOR=#FF0000>Produit inconnu !!!</FONT>\n';
        h = h + bas();
        envoyer(res, h, null, 404);
        return;
      }
      var ligne = null;
      for (var i = 0; i < panier.length; i++) {
        if (panier[i].id == p.id) { ligne = panier[i]; }
      }
      if (ligne == null) {
        ligne = { id: p.id, qte: 0 };
        panier.push(ligne);
      }
      var ajout = parseQuantity(q.qte);
      ligne.qte = (parseQuantity(ligne.qte) || 0) + ajout;
      if (ajout == null || parseQuantity(ligne.qte) == null) {
        var h = haut('Erreur');
        h = h + '<FONT COLOR=#FF0000>Quantite invalide : entier positif attendu.</FONT>\n';
        h = h + bas();
        envoyer(res, h, null, 400);
        return;
      }
      if (ligne.qte > availableStock(p)) {
        var h = haut('Erreur');
        h = h + '<FONT COLOR=#FF0000>Stock insuffisant : ' + availableStock(p) + ' disponible(s).</FONT>\n';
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
        h = h + '<FONT SIZE=2 COLOR=#FFFF00>' + MESSAGES_PROMO.get(q.promo) + '</FONT><BR><BR>\n';
      }
      if (cart.lines.length == 0) {
        h = h + '<FONT SIZE=2>Votre panier est vide. <A HREF="/?page=catalogue">Retour au catalogue</A></FONT>\n';
      } else {
        h = h + '<DIV CLASS="tableau"><TABLE WIDTH=100% BORDER=1 BORDERCOLOR=#FFFF00 CELLSPACING=0 CELLPADDING=3><TR BGCOLOR=#000066><TD><FONT SIZE=2><B>Produit</B></FONT></TD><TD><FONT SIZE=2><B>Prix</B></FONT></TD><TD><FONT SIZE=2><B>Qte</B></FONT></TD><TD><FONT SIZE=2><B>Total</B></FONT></TD><TD>&nbsp;</TD></TR>\n';
        for (var i = 0; i < cart.lines.length; i++) {
          var l = cart.lines[i];
          h = h + '<TR><TD><FONT SIZE=2>' + escapeHtml(l.product.nom) + '</FONT></TD><TD><FONT SIZE=2>' + formatMontant(l.prix) + ' &euro;</FONT></TD><TD><FONT SIZE=2>' + escapeHtml(l.qte) + '</FONT></TD><TD><FONT SIZE=2>' + formatMontant(l.subtotal) + ' &euro;</FONT></TD><TD><A HREF="/?page=suppr&id=' + escapeHtml(l.id) + '" onClick="return confirm(\'Etes vous sur ??\')"><FONT SIZE=1>supprimer</FONT></A></TD></TR>\n';
        }
        h = h + '</TABLE></DIV><BR>\n';
        h = h + messagesStock(cart);
        h = h + '<FONT SIZE=2>Sous-total : ' + formatMontant(cart.subtotal) + ' &euro;<BR>Remise : ' + cart.discount + ' %<BR>Frais de port : ' + formatMontant(cart.shipping) + ' &euro;<BR></FONT><FONT COLOR=#00FF00 SIZE=3><B>TOTAL A PAYER : ' + formatMontant(cart.total) + ' &euro;</B></FONT><BR><FONT SIZE=1>(soit ' + formatMontant(francs(cart.total)) + ' F)</FONT><BR><BR>\n';
        h = h + '<FORM ACTION="/" METHOD=GET><INPUT TYPE=hidden NAME=page VALUE=code><FONT SIZE=2>Code promo : </FONT><INPUT TYPE=text NAME=code SIZE=10> <INPUT TYPE=submit VALUE="OK"></FORM><BR>\n';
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
        rediriger(res, '/?page=panier&promo=ok', 'remise=' + q.code + '; path=/');
      }

    // ===================== COMMANDE ==========================
    } else if (page == 'commande') {
      var h = haut('Commander');
      h = h + '<FONT SIZE=2>Remplissez le formulaire ci-dessous. Paiement par cheque a l\'ordre de MEGASHOP 2000 sous 8 jours.</FONT><BR><BR>\n';
      h = h + '<FORM ACTION="/?page=valider" METHOD=POST onSubmit="return verif(this)">\n';
      h = h + '<DIV CLASS="champs"><LABEL FOR=nom><FONT SIZE=2>Nom :</FONT></LABEL><INPUT TYPE=text ID=nom NAME=nom SIZE=30>\n';
      h = h + '<LABEL FOR=email><FONT SIZE=2>Email :</FONT></LABEL><INPUT TYPE=text ID=email NAME=email SIZE=30>\n';
      h = h + '<LABEL FOR=adresse><FONT SIZE=2>Adresse :</FONT></LABEL><INPUT TYPE=text ID=adresse NAME=adresse SIZE=30>\n';
      h = h + '<LABEL FOR=cp><FONT SIZE=2>Code postal :</FONT></LABEL><INPUT TYPE=text ID=cp NAME=cp SIZE=6>\n';
      h = h + '<LABEL FOR=ville><FONT SIZE=2>Ville :</FONT></LABEL><INPUT TYPE=text ID=ville NAME=ville SIZE=20>\n';
      h = h + '<INPUT TYPE=submit VALUE="Valider la commande"></DIV></FORM>\n';
      h = h + bas();
      envoyer(res, h);

    // ================= VALIDATION COMMANDE ===================
    } else if (page == 'valider') {
      var corps = '';
      req.on('data', function (d) { corps = corps + d; });
      req.on('end', function () { proteger(res, function () {
        var f = lireParametres(corps);
        var panier = lirePanier(req);
        var c = lireCookies(req);
        var cmds = lireCommandes();
        var produits = lireProduits();
        var cart = computeCart(panier, produits, c.remise);
        if (cart.missing.length > 0) {
          envoyer(res, haut('Erreur') + messagesStock(cart) + '<A HREF="/?page=panier">Retour au panier</A>\n' + bas(), null, 409);
          return;
        }
        for (var i = 0; i < cart.lines.length; i++) {
          cart.lines[i].product.stock = cart.lines[i].product.stock - cart.lines[i].qte;
        }
        var d = new Date();
        var cmd = {
          id: prochainId(cmds),
          date: d.getDate() + '/' + d.getMonth() + '/' + d.getFullYear(),
          nom: f.nom,
          email: f.email,
          adresse: f.adresse,
          cp: f.cp,
          ville: f.ville,
          lignes: cart.lines.map(function (l) { return { id: l.id, qte: l.qte, prix: l.prix }; }),
          total: cart.total,
          statut: 'nouvelle'
        };
        cmds.push(cmd);
        ecrireCommandes(cmds);
        ecrireProduits(produits);
        // TODO envoyer un mail de confirmation (marche pas sur le serveur de l'ecole)
        var h = haut('Commande enregistree');
        h = h + '<FONT SIZE=3 COLOR=#00FF00><B>Merci ' + escapeHtml(f.nom) + ' !</B></FONT><BR><BR>\n';
        h = h + '<FONT SIZE=2>Votre commande n&deg;' + cmd.id + ' du ' + cmd.date + ' a bien ete enregistree.<BR>Montant : <B>' + formatMontant(cart.total) + ' &euro;</B><BR>Envoyez votre cheque a : MEGASHOP 2000, 12 rue des Lilas, 59000 LILLE.</FONT><BR>\n';
        h = h + bas();
        envoyer(res, h, { 'Set-Cookie': ['panier=; path=/', 'remise=0; path=/'] });
      }); });

    // ===================== RECHERCHE =========================
    } else if (page == 'recherche') {
      var h = haut('Recherche');
      h = h + '<FORM ACTION="/" METHOD=GET><INPUT TYPE=hidden NAME=page VALUE=recherche><INPUT TYPE=text NAME=mot SIZE=25> <INPUT TYPE=submit VALUE="Chercher"></FORM><BR>\n';
      var mot = q.mot;
      if (mot) {
        var re = new RegExp(mot);
        var p = lireProduits();
        h = h + '<FONT SIZE=2>Resultats pour : <B>' + escapeHtml(mot) + '</B></FONT><BR><BR>\n';
        var nb = 0;
        var liste = '';
        for (var i = 0; i < p.length; i++) {
          if (re.test(p[i].nom)) {
            liste = liste + '<LI CLASS="article"><A HREF="/?page=produit&id=' + p[i].id + '"><IMG SRC="/img/produits/' + p[i].image + '" WIDTH=100 HEIGHT=75 BORDER=0' + differe(nb++) + '></A>';
            liste = liste + '<DIV CLASS="article-texte"><FONT SIZE=2><B><A HREF="/?page=produit&id=' + p[i].id + '">' + p[i].nom + '</A></B><BR>' + p[i].desc + '</FONT></DIV>';
            liste = liste + '<DIV CLASS="article-prix"><FONT COLOR=#00FF00 SIZE=2><B>' + formatMontant(ttc(p[i].prix)) + ' &euro;</B></FONT></DIV></LI>\n';
          }
        }
        if (nb > 0) { h = h + '<UL CLASS="liste-produits">\n' + liste + '</UL>\n'; }
        if (nb == 0) { h = h + '<FONT SIZE=2>Aucun resultat.</FONT>\n'; }
      }
      h = h + bas();
      envoyer(res, h);

    // ==================== LIVRE D'OR =========================
    } else if (page == 'livredor') {
      var m = lireLivreDor();
      var h = haut('Livre d\'or');
      h = h + '<FONT SIZE=2>Laissez-nous un petit mot !</FONT><BR><BR>\n';
      h = h + '<FORM ACTION="/?page=livredor_ajout" METHOD=POST><FONT SIZE=2>Nom : </FONT><INPUT TYPE=text NAME=nom SIZE=20><BR><TEXTAREA NAME=message COLS=40 ROWS=4></TEXTAREA><BR><INPUT TYPE=submit VALUE="Envoyer"></FORM><BR>\n';
      for (var i = m.length - 1; i >= 0; i--) {
        h = h + '<DIV CLASS="message"><DIV CLASS="message-titre"><FONT SIZE=1>' + escapeHtml(m[i].nom) + ' - ' + escapeHtml(m[i].date) + '</FONT></DIV><DIV><FONT SIZE=2>' + escapeHtml(m[i].message) + '</FONT></DIV></DIV>\n';
      }
      h = h + bas();
      envoyer(res, h);

    } else if (page == 'livredor_ajout') {
      var corps = '';
      req.on('data', function (d) { corps = corps + d; });
      req.on('end', function () { proteger(res, function () {
        var f = lireParametres(corps);
        var m = lireLivreDor();
        var d = new Date();
        m.push({ nom: f.nom, message: f.message, date: d.getDate() + '/' + d.getMonth() + '/' + d.getFullYear() });
        stockage.writeJson('data/livredor.json', m);
        rediriger(res, '/?page=livredor');
      }); });

    // ====================== CONTACT ==========================
    } else if (page == 'contact') {
      var h = haut('Contact');
      h = h + '<FONT SIZE=2>MEGASHOP 2000<BR>12 rue des Lilas<BR>59000 LILLE<BR>Tel : 03 20 00 00 00 (de 9h a 12h)<BR>Email : <A HREF="mailto:jm@megashop2000.fr">jm@megashop2000.fr</A></FONT><BR><BR>\n';
      h = h + '<FORM ACTION="/cgi-bin/formmail.pl" METHOD=POST><FONT SIZE=2>Votre email : </FONT><INPUT TYPE=text NAME=email SIZE=25><BR><TEXTAREA NAME=message COLS=40 ROWS=5></TEXTAREA><BR><INPUT TYPE=submit VALUE="Envoyer"></FORM>\n';
      h = h + bas();
      envoyer(res, h);

    // ================== MENTIONS LEGALES =====================
    } else if (page == 'mentions') {
      var h = haut('Mentions legales');
      h = h + '<FONT SIZE=2>MEGASHOP 2000 - SARL au capital de 7 622 euros - RCS Lille B 123 456 789.<BR>Directeur de la publication : Jean-Michel D.<BR>Hebergeur : le PC du salon.<BR>Les prix sont indiques TTC (TVA a 20 %). Les photos ne sont pas contractuelles.<BR>Conformement a la loi Informatique et Libertes, vous disposez d\'un droit d\'acces a vos donnees (declaration CNIL en cours).</FONT>\n';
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
  proteger(res, function () { traiter(req, res); });
});

try {
  stockage.checkList('data/produits.json');
  stockage.checkList('data/commandes.json');
  stockage.checkList('data/livredor.json');
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
server.listen(PORT);
console.log('MEGASHOP 2000 demarre sur le port ' + PORT);
