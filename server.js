// ==========================================================
//  MEGASHOP 2000  -  serveur de la boutique
//  (c) 2004 Jean-Michel D.  -  NE PAS MODIFIER SANS ME PREVENIR !!!
//  derniere modif : voir CVS (enfin... voir le dossier OLD)
// ==========================================================
var http = require('http');
var fs = require('fs');
var cartLib = require('./lib/cart');
var computeCart = cartLib.computeCart;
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
var DUREE_SESSION = 60 * 60 * 1000; // une heure
var sessions = new Map(); // perdues au redemarrage du serveur
var RACINE_STATIQUE = config.PUBLIC_DIR;
var CORPS_MAX = config.CORPS_MAX;
var RECHERCHE_MAX = config.RECHERCHE_MAX;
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
  var contenu = fs.readFileSync(fichierDonnees('produits.json'), 'utf8');
  return JSON.parse(contenu);
}

function ecrireProduits(p) {
  fs.writeFileSync(fichierDonnees('produits.json'), JSON.stringify(p));
}

function lireCommandes() {
  var contenu = fs.readFileSync(fichierDonnees('commandes.json'), 'utf8');
  return JSON.parse(contenu);
}

function ecrireCommandes(c) {
  fs.writeFileSync(fichierDonnees('commandes.json'), JSON.stringify(c));
}

function lireLivreDor() {
  var contenu = fs.readFileSync(fichierDonnees('livredor.json'), 'utf8');
  return JSON.parse(contenu);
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
    '<FONT SIZE=3 COLOR=#FF0000><B>Erreur 404 - Page introuvable</B></FONT><BR><BR><A HREF="/?page=accueil">Retour a l\'accueil</A>\n';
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
  h = h + '<SCRIPT LANGUAGE="JavaScript" SRC="/js/scripts.js"></SCRIPT>\n';
  h = h + '</head>\n';
  h =
    h +
    '<body BGCOLOR="#000080" TEXT="#FFFFFF" LINK="#FFFF00" VLINK="#FF9900" ALINK="#FF0000" BACKGROUND="/img/bg.gif" onLoad="MM_preloadImages(\'/img/nav_accueil_over.gif\',\'/img/nav_catalogue_over.gif\',\'/img/nav_panier_over.gif\',\'/img/nav_recherche_over.gif\',\'/img/nav_livredor_over.gif\',\'/img/nav_contact_over.gif\');defile();" LEFTMARGIN=0 TOPMARGIN=0 MARGINWIDTH=0 MARGINHEIGHT=0>\n';
  h = h + '<CENTER>\n';
  h = h + '<TABLE WIDTH=780 BORDER=0 CELLSPACING=0 CELLPADDING=0 BGCOLOR=#000080>\n';
  h =
    h + '<TR><TD COLSPAN=3><IMG SRC="/img/banniere.webp" WIDTH=780 HEIGHT=88 BORDER=0 ALT="MEGASHOP 2000"></TD></TR>\n';
  h =
    h +
    '<TR><TD COLSPAN=3 BGCOLOR=#FF0000 ALIGN=center><MARQUEE BEHAVIOR=scroll SCROLLAMOUNT=4 WIDTH=770><FONT FACE="Arial" SIZE=2 COLOR=#FFFF00><B>*** PROMO NOEL : -10% avec le code NOEL10 *** Livraison GRATUITE des 40 euros d\'achat *** Paiement par cheque accepte *** Nouveaux produits toutes les semaines ***</B></FONT></MARQUEE></TD></TR>\n';
  h = h + '<TR>\n';
  // ---- colonne de gauche (menu) ----
  h = h + '<TD WIDTH=140 VALIGN=top BGCOLOR=#000066 ALIGN=center><BR>\n';
  h =
    h +
    '<A HREF="/?page=accueil" onMouseOut="MM_swapImgRestore()" onMouseOver="MM_swapImage(\'Image1\',\'\',\'/img/nav_accueil_over.gif\',1)"><IMG SRC="/img/nav_accueil.gif" NAME="Image1" WIDTH=120 HEIGHT=28 BORDER=0></A><BR><IMG SRC="/img/spacer.gif" WIDTH=1 HEIGHT=6><BR>\n';
  h =
    h +
    '<A HREF="/?page=catalogue" onMouseOut="MM_swapImgRestore()" onMouseOver="MM_swapImage(\'Image2\',\'\',\'/img/nav_catalogue_over.gif\',1)"><IMG SRC="/img/nav_catalogue.gif" NAME="Image2" WIDTH=120 HEIGHT=28 BORDER=0></A><BR><IMG SRC="/img/spacer.gif" WIDTH=1 HEIGHT=6><BR>\n';
  h =
    h +
    '<A HREF="/?page=panier" onMouseOut="MM_swapImgRestore()" onMouseOver="MM_swapImage(\'Image3\',\'\',\'/img/nav_panier_over.gif\',1)"><IMG SRC="/img/nav_panier.gif" NAME="Image3" WIDTH=120 HEIGHT=28 BORDER=0></A><BR><IMG SRC="/img/spacer.gif" WIDTH=1 HEIGHT=6><BR>\n';
  h =
    h +
    '<A HREF="/?page=recherche" onMouseOut="MM_swapImgRestore()" onMouseOver="MM_swapImage(\'Image4\',\'\',\'/img/nav_recherche_over.gif\',1)"><IMG SRC="/img/nav_recherche.gif" NAME="Image4" WIDTH=120 HEIGHT=28 BORDER=0></A><BR><IMG SRC="/img/spacer.gif" WIDTH=1 HEIGHT=6><BR>\n';
  h =
    h +
    '<A HREF="/?page=livredor" onMouseOut="MM_swapImgRestore()" onMouseOver="MM_swapImage(\'Image5\',\'\',\'/img/nav_livredor_over.gif\',1)"><IMG SRC="/img/nav_livredor.gif" NAME="Image5" WIDTH=120 HEIGHT=28 BORDER=0></A><BR><IMG SRC="/img/spacer.gif" WIDTH=1 HEIGHT=6><BR>\n';
  h =
    h +
    '<A HREF="/?page=contact" onMouseOut="MM_swapImgRestore()" onMouseOver="MM_swapImage(\'Image6\',\'\',\'/img/nav_contact_over.gif\',1)"><IMG SRC="/img/nav_contact.gif" NAME="Image6" WIDTH=120 HEIGHT=28 BORDER=0></A><BR><BR>\n';
  h =
    h +
    '<IMG SRC="/img/travaux.gif" WIDTH=60 HEIGHT=60><BR><FONT SIZE=1 COLOR=#FFFF00>Site en constuction<BR>(certaines pages<BR>peuvent ne pas marcher)</FONT><BR><BR>\n';
  h = h + '</TD>\n';
  // ---- colonne du milieu : debut ----
  h = h + '<TD WIDTH=470 VALIGN=top BGCOLOR=#003399><TABLE WIDTH=100% CELLPADDING=8><TR><TD>\n';
  h =
    h +
    '<FONT FACE="Comic Sans MS" SIZE=4 COLOR=#FFFF00><B><BLINK>&gt;&gt;</BLINK> ' +
    titre +
    '</B></FONT><HR COLOR=#FF0000 WIDTH=100%>\n';
  return h;
}

// ----------------------------------------------------------
//  HTML : le bas de page
// ----------------------------------------------------------
function bas() {
  // la page en cours sera comptee par envoyer() : le visiteur voit son propre numero
  var h = '';
  h = h + '</TD></TR></TABLE></TD>\n';
  // ---- colonne de droite ----
  h = h + '<TD WIDTH=170 VALIGN=top BGCOLOR=#000066 ALIGN=center><BR>\n';
  h =
    h +
    '<TABLE BORDER=3 BORDERCOLOR=#FFFF00 CELLPADDING=4 BGCOLOR=#FF0000 WIDTH=150><TR><TD ALIGN=center><FONT COLOR=#FFFFFF SIZE=2><B>PROMO DU JOUR</B></FONT><BR><IMG SRC="/img/new.gif" WIDTH=32 HEIGHT=16><BR><FONT COLOR=#FFFF00 SIZE=2>Modem 56K externe<BR>a saisir !!!</FONT><BR><A HREF="/?page=produit&id=8"><FONT SIZE=1>cliquez ici</FONT></A></TD></TR></TABLE><BR>\n';
  h = h + '<FONT SIZE=2 COLOR=#00FF00>Vous etes le visiteur n&deg;<BR><B>' + (nb_visites + 1) + '</B></FONT><BR><BR>\n';
  h =
    h +
    '<SCRIPT LANGUAGE="JavaScript">document.write("<FONT SIZE=1>Nous sommes le " + dateDuJour() + "</FONT>");</SCRIPT><BR><BR>\n';
  h =
    h +
    "<A HREF=\"#\" onClick=\"this.style.behavior='url(#default#homepage)';this.setHomePage('http://www.megashop2000.fr');return false;\"><FONT SIZE=1>Definir comme page d'accueil</FONT></A><BR>\n";
  h = h + '<A HREF="javascript:favoris()"><FONT SIZE=1>Ajouter aux favoris</FONT></A><BR><BR>\n';
  h =
    h +
    '<IMG SRC="/img/ie.gif" WIDTH=88 HEIGHT=31 LOADING=lazy><BR><IMG SRC="/img/res800.gif" WIDTH=88 HEIGHT=31 LOADING=lazy><BR><IMG SRC="/img/notepad.gif" WIDTH=88 HEIGHT=31 LOADING=lazy><BR>\n';
  h = h + '</TD></TR>\n';
  h =
    h +
    '<TR><TD COLSPAN=3 BGCOLOR=#000066 ALIGN=center><FONT SIZE=1 COLOR=#999999>(c) 1999-2004 MEGASHOP 2000 - Tous droits reserves - Site optimise pour Internet Explorer 6 en 800x600 - <A HREF="/?page=mentions">Mentions legales</A> - <A HREF="/?page=admin">.</A></FONT></TD></TR>\n';
  h = h + '</TABLE>\n</CENTER>\n</body>\n</html>\n';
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
    (message ? '<FONT SIZE=2 COLOR=#FF0000>' + message + '</FONT><BR>\n' : '') +
    '<FORM ACTION="/?page=admin" METHOD=POST ACCEPT-CHARSET="UTF-8"><FONT SIZE=2>Mot de passe : </FONT><INPUT TYPE=password NAME=pass SIZE=10> <INPUT TYPE=submit VALUE="OK"></FORM>\n'
  );
}

function connexion(req, res, f) {
  var ip = req.socket.remoteAddress;
  var attente = attenteAdmin(ip);
  if (attente > 0) {
    envoyerAdmin(res, '<FONT SIZE=2>Trop de tentatives. Reessayez plus tard.</FONT>\n', 429, {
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
      '<FONT SIZE=2>Action refusee : session expiree ou jeton invalide. <A HREF="/?page=admin">Retour</A></FONT>\n',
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
    var cmds = lireCommandes();
    for (var i = 0; i < cmds.length; i++) {
      if (cmds[i].id == f.id) {
        cmds.splice(i, 1);
      }
    }
    ecrireCommandes(cmds);
  } else if (f.action == 'stock') {
    var produits = lireProduits();
    for (var j = 0; j < produits.length; j++) {
      if (produits[j].id == f.id) {
        produits[j].stock = f.val;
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
  h = h + '<FONT SIZE=3><B>Commandes</B></FONT><BR>\n';
  h =
    h +
    '<TABLE WIDTH=100% BORDER=1 CELLSPACING=0 CELLPADDING=3><TR BGCOLOR=#000066><TD><FONT SIZE=1>N&deg;</FONT></TD><TD><FONT SIZE=1>Date</FONT></TD><TD><FONT SIZE=1>Client</FONT></TD><TD><FONT SIZE=1>Total</FONT></TD><TD><FONT SIZE=1>Statut</FONT></TD><TD>&nbsp;</TD></TR>\n';
  for (var i = 0; i < cmds.length; i++) {
    h =
      h +
      '<TR><TD><FONT SIZE=1>' +
      escapeHtml(cmds[i].id) +
      '</FONT></TD><TD><FONT SIZE=1>' +
      escapeHtml(dates.afficherDate(cmds[i].date)) +
      '</FONT></TD><TD><FONT SIZE=1>' +
      escapeHtml(cmds[i].nom) +
      ' (' +
      escapeHtml(cmds[i].email) +
      ')</FONT></TD><TD><FONT SIZE=1>' +
      escapeHtml(cmds[i].total) +
      '</FONT></TD><TD><FONT SIZE=1>' +
      escapeHtml(cmds[i].statut) +
      '</FONT></TD><TD>' +
      form +
      '<INPUT TYPE=hidden NAME=action VALUE=supprimer><INPUT TYPE=hidden NAME=id VALUE=' +
      cmds[i].id +
      '><INPUT TYPE=submit VALUE="X" onClick="return confirm(\'Supprimer ??\')"></FORM></TD></TR>\n';
  }
  h = h + '</TABLE><BR>\n';
  h = h + '<FONT SIZE=3><B>Stock</B></FONT><BR>\n';
  h = h + '<TABLE WIDTH=100% BORDER=1 CELLSPACING=0 CELLPADDING=3>\n';
  for (var j = 0; j < produits.length; j++) {
    h =
      h +
      '<TR><TD><FONT SIZE=1>' +
      escapeHtml(produits[j].nom) +
      '</FONT></TD><TD><FONT SIZE=1>' +
      escapeHtml(produits[j].stock) +
      '</FONT></TD><TD>' +
      form +
      '<INPUT TYPE=hidden NAME=action VALUE=stock><INPUT TYPE=hidden NAME=id VALUE=' +
      produits[j].id +
      '><INPUT TYPE=text NAME=val SIZE=3><INPUT TYPE=submit VALUE="ok"></FORM></TD></TR>\n';
  }
  h = h + '</TABLE><BR>\n';
  h = h + form + '<INPUT TYPE=hidden NAME=action VALUE=deconnexion><INPUT TYPE=submit VALUE="Se deconnecter"></FORM>\n';
  return h;
}

function pageAdmin(req, res, q) {
  if (!ADMIN_PASS) {
    envoyerAdmin(
      res,
      "<FONT SIZE=2>Administration desactivee : la variable ADMIN_PASSWORD n'est pas definie.</FONT>\n",
      503,
    );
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
    envoyerAdmin(res, "<FONT SIZE=2>Les actions d'administration se font en POST.</FONT>\n", 405, { Allow: 'POST' });
    return;
  }
  envoyerAdmin(res, session ? tableauDeBord(session) : formulaireConnexion());
}

// ----------------------------------------------------------
//  HTML : le formulaire de commande, avec la saisie et les erreurs
// ----------------------------------------------------------
function pageCommande(valeurs, erreurs) {
  function champ(libelle, nom, taille) {
    return (
      '<TR><TD><FONT SIZE=2>' +
      libelle +
      ' :</FONT></TD><TD><INPUT TYPE=text NAME=' +
      nom +
      ' SIZE=' +
      taille +
      ' VALUE="' +
      escapeHtml(valeurs[nom]) +
      '"></TD></TR>\n'
    );
  }
  var h = haut('Commander');
  h = h + listeErreurs("La commande n'a pas ete enregistree", erreurs);
  h =
    h +
    "<FONT SIZE=2>Remplissez le formulaire ci-dessous. Paiement par cheque a l'ordre de MEGASHOP 2000 sous 8 jours.</FONT><BR><BR>\n";
  h = h + '<FORM ACTION="/?page=valider" METHOD=POST onSubmit="return verif(this)">\n';
  h = h + '<INPUT TYPE=hidden NAME=jeton VALUE="' + nouveauJeton(formulaires, {}) + '">\n';
  h = h + '<TABLE CELLPADDING=3>' + champ('Nom', 'nom', 30);
  h = h + champ('Email', 'email', 30);
  h = h + champ('Adresse', 'adresse', 30);
  h = h + champ('Code postal', 'cp', 6);
  h = h + champ('Ville', 'ville', 20);
  h = h + '<TR><TD COLSPAN=2 ALIGN=center><INPUT TYPE=submit VALUE="Valider la commande"></TD></TR></TABLE></FORM>\n';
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
  var h = '<FONT SIZE=2 COLOR=#FF0000><B>' + titre + ' :</B></FONT><UL>\n';
  for (var i = 0; i < erreurs.length; i++) {
    h = h + '<LI><FONT SIZE=2 COLOR=#FF0000>' + escapeHtml(erreurs[i].message) + '</FONT></LI>\n';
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
  h = h + '<FONT SIZE=2>Laissez-nous un petit mot !</FONT><BR><BR>\n';
  h =
    h +
    '<FORM ACTION="/?page=livredor_ajout" METHOD=POST><FONT SIZE=2>Nom : </FONT><INPUT TYPE=text NAME=nom SIZE=20 MAXLENGTH=50 VALUE="' +
    escapeHtml(valeurs.nom) +
    '"><BR><TEXTAREA NAME=message COLS=40 ROWS=4 MAXLENGTH=1000>' +
    escapeHtml(valeurs.message) +
    '</TEXTAREA><BR><INPUT TYPE=submit VALUE="Envoyer"></FORM><BR>\n';
  for (var i = m.length - 1; i >= 0; i--) {
    h =
      h +
      '<TABLE WIDTH=100% BORDER=1 BORDERCOLOR=#FFFF00 CELLSPACING=0 CELLPADDING=4><TR><TD BGCOLOR=#000066><FONT SIZE=1>' +
      escapeHtml(m[i].nom) +
      ' - ' +
      escapeHtml(dates.afficherDate(m[i].date)) +
      '</FONT></TD></TR><TR><TD><FONT SIZE=2>' +
      escapeHtml(m[i].message) +
      '</FONT></TD></TR></TABLE><BR>\n';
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
      h =
        h +
        '<CENTER><FONT FACE="Comic Sans MS" SIZE=5 COLOR=#00FF00><B>Bienvenue sur MEGASHOP 2000 !!!</B></FONT><BR>\n';
      h =
        h +
        '<FONT SIZE=2>Le site N&deg;1 de l\'informatique pas chere</FONT> <IMG SRC="/img/new.gif" WIDTH=32 HEIGHT=16></CENTER><BR>\n';
      h =
        h +
        '<FONT SIZE=2>Vous cherchez du materiel <B>PAS CHER</B> ? Vous etes au bon endroit !!! Plus de 10 produits en stock, livres chez vous en 48h (sauf week-end et jours feries). Paiement par cheque.</FONT><BR><BR>\n';
      h = h + '<CENTER><FONT COLOR=#FFFF00 SIZE=3><B>- Nos produits vedettes -</B></FONT></CENTER><BR>\n';
      if (p.length == 0) {
        h = h + '<CENTER><FONT SIZE=2>Aucun produit pour le moment, revenez bientot !</FONT></CENTER>\n';
      }
      h = h + '<TABLE WIDTH=100% BORDER=0><TR>\n';
      for (var i = 0; i < 3 && i < p.length; i++) {
        h =
          h +
          '<TD ALIGN=center VALIGN=top WIDTH=33%><A HREF="/?page=produit&id=' +
          p[i].id +
          '"><IMG SRC="/img/produits/' +
          p[i].image +
          '" WIDTH=120 HEIGHT=90 BORDER=2></A><BR><FONT SIZE=2>' +
          p[i].nom +
          '</FONT><BR><FONT COLOR=#00FF00 SIZE=2><B>' +
          ttc(p[i].prix) +
          ' &euro; TTC</B></FONT></TD>\n';
      }
      h = h + '</TR></TABLE><BR>\n';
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
        '<FONT SIZE=2>Trier par : <A HREF="/?page=catalogue">defaut</A> | <A HREF="/?page=catalogue&tri=prix">prix</A> &nbsp;&nbsp; Categorie : <A HREF="/?page=catalogue&cat=stockage">stockage</A> | <A HREF="/?page=catalogue&cat=peripheriques">peripheriques</A> | <A HREF="/?page=catalogue&cat=reseau">reseau</A> | <A HREF="/?page=catalogue&cat=consommables">consommables</A></FONT><BR><BR>\n';
      h = h + '<TABLE WIDTH=100% BORDER=1 BORDERCOLOR=#FFFF00 CELLSPACING=0 CELLPADDING=4>\n';
      var affiches = 0;
      for (var i = 0; i < p.length; i++) {
        if (p[i].cat == q.cat || q.cat == undefined) {
          h =
            h +
            '<TR><TD WIDTH=110 ALIGN=center><A HREF="/?page=produit&id=' +
            p[i].id +
            '"><IMG SRC="/img/produits/' +
            p[i].image +
            '" WIDTH=100 HEIGHT=75 BORDER=0' +
            differe(affiches++) +
            '></A></TD>';
          h =
            h +
            '<TD VALIGN=top><FONT SIZE=2><B><A HREF="/?page=produit&id=' +
            p[i].id +
            '">' +
            p[i].nom +
            '</A></B><BR>' +
            p[i].desc +
            '</FONT></TD>';
          h =
            h +
            '<TD ALIGN=center WIDTH=90><FONT COLOR=#00FF00 SIZE=2><B>' +
            ttc(p[i].prix) +
            ' &euro;</B></FONT><BR><A HREF="/?page=ajout&id=' +
            p[i].id +
            '&qte=1"><FONT SIZE=1>Ajouter</FONT></A></TD></TR>\n';
        }
      }
      h = h + '</TABLE>\n';
      h = h + bas();
      envoyer(res, h);

      // ====================== PRODUIT ==========================
    } else if (page == 'produit') {
      var p = getProduit(q.id);
      var h = haut('Fiche produit');
      if (p == null) {
        h = h + '<FONT COLOR=#FF0000>Produit inconnu !!!</FONT>\n';
      } else {
        h =
          h +
          '<TABLE WIDTH=100%><TR><TD WIDTH=210 VALIGN=top><IMG SRC="/img/produits/' +
          p.image +
          '" WIDTH=200 HEIGHT=150 BORDER=3></TD>\n';
        h =
          h +
          '<TD VALIGN=top><FONT SIZE=3><B>' +
          p.nom +
          '</B></FONT><BR><BR><FONT SIZE=2>' +
          p.desc +
          '</FONT><BR><BR>\n';
        h = h + '<FONT COLOR=#00FF00 SIZE=4><B>' + ttc(p.prix) + ' &euro; TTC</B></FONT><BR><BR>\n';
        if (p.stock != 0) {
          h =
            h + '<FONT COLOR=#00FF00 SIZE=2><B>EN STOCK</B> (' + escapeHtml(p.stock) + ' disponibles)</FONT><BR><BR>\n';
        } else {
          h = h + '<FONT COLOR=#FF0000 SIZE=2><B>RUPTURE DE STOCK</B></FONT><BR><BR>\n';
        }
        h =
          h +
          '<FORM ACTION="/" METHOD=GET><INPUT TYPE=hidden NAME=page VALUE=ajout><INPUT TYPE=hidden NAME=id VALUE=' +
          p.id +
          '>Quantite : <INPUT TYPE=text NAME=qte VALUE=1 SIZE=2> <INPUT TYPE=submit VALUE="Ajouter au panier"></FORM>\n';
        h = h + '</TD></TR></TABLE>\n';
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
        h = h + '<FONT COLOR=#FF0000>Quantite invalide : entre 1 et 99.</FONT>\n';
        h = h + bas();
        envoyer(res, h, null, 400);
        return;
      }
      rediriger(res, '/?page=panier', panierEnCookie(panier));

      // =================== SUPPRIMER UNE LIGNE =================
    } else if (page == 'suppr') {
      var panier = lirePanier(req);
      var nouveau = [];
      for (var i = 0; i < panier.length; i++) {
        if (panier[i].id != q.id) {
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
      if (cart.lines.length == 0) {
        h = h + '<FONT SIZE=2>Votre panier est vide. <A HREF="/?page=catalogue">Retour au catalogue</A></FONT>\n';
      } else {
        h =
          h +
          '<TABLE WIDTH=100% BORDER=1 BORDERCOLOR=#FFFF00 CELLSPACING=0 CELLPADDING=3><TR BGCOLOR=#000066><TD><FONT SIZE=2><B>Produit</B></FONT></TD><TD><FONT SIZE=2><B>Prix</B></FONT></TD><TD><FONT SIZE=2><B>Qte</B></FONT></TD><TD><FONT SIZE=2><B>Total</B></FONT></TD><TD>&nbsp;</TD></TR>\n';
        for (var i = 0; i < cart.lines.length; i++) {
          var l = cart.lines[i];
          h =
            h +
            '<TR><TD><FONT SIZE=2>' +
            l.product.nom +
            '</FONT></TD><TD><FONT SIZE=2>' +
            l.prix +
            '</FONT></TD><TD><FONT SIZE=2>' +
            l.qte +
            '</FONT></TD><TD><FONT SIZE=2>' +
            l.subtotal +
            '</FONT></TD><TD><A HREF="/?page=suppr&id=' +
            l.id +
            '" onClick="return confirm(\'Etes vous sur ??\')"><FONT SIZE=1>supprimer</FONT></A></TD></TR>\n';
        }
        h = h + '</TABLE><BR>\n';
        h =
          h +
          '<FONT SIZE=2>Sous-total : ' +
          cart.subtotal +
          ' &euro;<BR>Remise : ' +
          cart.discount +
          ' %<BR>Frais de port : ' +
          cart.shipping +
          ' &euro;<BR></FONT><FONT COLOR=#00FF00 SIZE=3><B>TOTAL A PAYER : ' +
          cart.total +
          ' &euro;</B></FONT><BR><BR>\n';
        h =
          h +
          '<FORM ACTION="/" METHOD=GET><INPUT TYPE=hidden NAME=page VALUE=code><FONT SIZE=2>Code promo : </FONT><INPUT TYPE=text NAME=code SIZE=10> <INPUT TYPE=submit VALUE="OK"></FORM><BR>\n';
        h =
          h +
          '<A HREF="/?page=commande"><IMG SRC="/img/nav_commander.gif" WIDTH=120 HEIGHT=28 BORDER=0 ALT="Commander"></A>\n';
      }
      h = h + bas();
      envoyer(res, h);

      // ===================== CODE PROMO ========================
    } else if (page == 'code') {
      var c = lireCookies(req);
      var remise = 0;
      if (c.remise) {
        remise = parseInt(c.remise);
      }
      if (typeof q.code == 'string' && Object.prototype.hasOwnProperty.call(config.CODES_PROMO, q.code)) {
        remise = remise + config.CODES_PROMO[q.code];
      } else {
        // code invalide : on dit rien
      }
      rediriger(res, '/?page=panier', cookie('remise', remise));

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
          var cmds = lireCommandes();
          for (var i = 0; i < cart.lines.length; i++) {
            cart.lines[i].product.stock = cart.lines[i].product.stock - cart.lines[i].qte;
          }
          ecrireProduits(produits);
          var cmd = {
            id: cmds.length + 1,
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
        h = h + '<FONT SIZE=2>Aucune commande recente. <A HREF="/?page=catalogue">Retour au catalogue</A></FONT>\n';
      } else {
        h = h + '<FONT SIZE=3 COLOR=#00FF00><B>Merci ' + escapeHtml(cmd.nom) + ' !</B></FONT><BR><BR>\n';
        h =
          h +
          '<FONT SIZE=2>Votre commande n&deg;' +
          escapeHtml(cmd.id) +
          ' du ' +
          escapeHtml(dates.afficherDate(cmd.date)) +
          ' a bien ete enregistree.<BR>Montant : <B>' +
          escapeHtml(cmd.total) +
          ' &euro;</B><BR>Envoyez votre cheque a : MEGASHOP 2000, 12 rue des Lilas, 59000 LILLE.</FONT><BR>\n';
      }
      h = h + bas();
      envoyer(res, h);

      // ===================== RECHERCHE =========================
    } else if (page == 'recherche') {
      var h = haut('Recherche');
      h =
        h +
        '<FORM ACTION="/" METHOD=GET><INPUT TYPE=hidden NAME=page VALUE=recherche><INPUT TYPE=text NAME=mot SIZE=25> <INPUT TYPE=submit VALUE="Chercher"></FORM><BR>\n';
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
        h = h + '<FONT SIZE=2>Resultats pour : <B>' + escapeHtml(mot) + '</B></FONT><BR><BR>\n';
        var nb = 0;
        for (var i = 0; i < p.length; i++) {
          if (cherche != '' && normaliser(p[i].nom).indexOf(cherche) != -1) {
            h =
              h +
              '<TABLE WIDTH=100% BORDER=1 BORDERCOLOR=#FFFF00 CELLSPACING=0 CELLPADDING=4><TR><TD WIDTH=110 ALIGN=center><A HREF="/?page=produit&id=' +
              p[i].id +
              '"><IMG SRC="/img/produits/' +
              p[i].image +
              '" WIDTH=100 HEIGHT=75 BORDER=0' +
              differe(nb++) +
              '></A></TD>';
            h =
              h +
              '<TD VALIGN=top><FONT SIZE=2><B><A HREF="/?page=produit&id=' +
              p[i].id +
              '">' +
              p[i].nom +
              '</A></B><BR>' +
              p[i].desc +
              '</FONT></TD>';
            h =
              h +
              '<TD ALIGN=center WIDTH=90><FONT COLOR=#00FF00 SIZE=2><B>' +
              p[i].prix +
              ' &euro;</B></FONT></TD></TR></TABLE>\n';
          }
        }
        if (nb == 0) {
          h = h + '<FONT SIZE=2>Aucun resultat.</FONT>\n';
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
          fs.writeFileSync(fichierDonnees('livredor.json'), JSON.stringify(m));
          rediriger(res, '/?page=livredor');
        });
      });

      // ====================== CONTACT ==========================
    } else if (page == 'contact') {
      var h = haut('Contact');
      h =
        h +
        '<FONT SIZE=2>MEGASHOP 2000<BR>12 rue des Lilas<BR>59000 LILLE<BR>Tel : 03 20 00 00 00 (de 9h a 12h)<BR>Email : <A HREF="mailto:jm@megashop2000.fr">jm@megashop2000.fr</A></FONT><BR><BR>\n';
      // l'ancien formulaire postait vers /cgi-bin/formmail.pl, qui n'a jamais existe (#41)
      h =
        h +
        '<FONT SIZE=2>Pour nous ecrire, envoyez un e-mail a <A HREF="mailto:jm@megashop2000.fr">jm@megashop2000.fr</A>.</FONT>\n';
      h = h + bas();
      envoyer(res, h);

      // ================== MENTIONS LEGALES =====================
    } else if (page == 'mentions') {
      var h = haut('Mentions legales');
      h =
        h +
        "<FONT SIZE=2>MEGASHOP 2000 - SARL au capital de 7 622 euros - RCS Lille B 123 456 789.<BR>Directeur de la publication : Jean-Michel D.<BR>Hebergeur : le PC du salon.<BR>Les prix sont indiques TTC (TVA a 19,6 %). Les photos ne sont pas contractuelles.<BR>Conformement a la loi Informatique et Libertes, vous disposez d'un droit d'acces a vos donnees (declaration CNIL en cours).</FONT>\n";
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

server.listen(PORT);
console.log('MEGASHOP 2000 demarre sur le port ' + PORT);
