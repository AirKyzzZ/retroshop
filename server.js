// ==========================================================
//  MEGASHOP 2000  -  serveur de la boutique
//  (c) 2004 Jean-Michel D.  -  NE PAS MODIFIER SANS ME PREVENIR !!!
//  derniere modif : voir CVS (enfin... voir le dossier OLD)
// ==========================================================
var http = require('http');
var fs = require('fs');
var url = require('url');
var querystring = require('querystring');
var computeCart = require('./lib/cart').computeCart;
var path = require('path');
var crypto = require('crypto');
var escapeHtml = require('./lib/html.js').escapeHtml;
var validerCommande = require('./lib/validation.js').validerCommande;
var validerMessage = require('./lib/validation.js').validerMessage;
var dates = require('./lib/dates.js');
var cheminStatique = require('./lib/statique.js').cheminStatique;
var config = require('./lib/config.js');

// valeurs dans lib/config.js
var PORT = config.PORT;
var TVA = config.TVA;
var ADMIN_PASS = 'admin123';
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

function ttc(prix_ht) {
  return prix_ht * (1 + TVA / 100);
}

// texte sans accents et en minuscules, pour comparer une recherche
function normaliser(texte) {
  return String(texte)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function lireCookies(req) {
  var c = {};
  var h = req.headers.cookie;
  if (h) {
    var parts = h.split(';');
    for (var i = 0; i < parts.length; i++) {
      var kv = parts[i].split('=');
      c[kv[0].replace(' ', '')] = unescape(kv[1]);
    }
  }
  return c;
}

// le panier est stocke dans un cookie : id:qte:prix|id:qte:prix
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
      panier.push({ id: l[0], qte: l[1], prix: l[2] });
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
    s = s + panier[i].id + ':' + panier[i].qte + ':' + panier[i].prix;
  }
  return cookie('panier', escape(s));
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

// ----------------------------------------------------------
//  HTML : le haut de page
// ----------------------------------------------------------
function haut(titre) {
  var h = '';
  h = h + '<HTML LANG="fr">\n<HEAD>\n';
  h = h + '<TITLE>MEGASHOP 2000 - ' + titre + " - L'informatique PAS CHER !!!</TITLE>\n";
  h =
    h +
    '<META NAME="keywords" CONTENT="informatique, pas cher, ordinateur, pc, vente en ligne, promo, cd, cdr, disquette, modem, imprimante, souris, clavier, ecran, telephone, mp3, jeux, gratuit, gratuit, gratuit">\n';
  h = h + '<META NAME="description" CONTENT="vente de materiel informatique pas cher">\n';
  h = h + '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=utf-8">\n';
  h = h + '<META NAME="GENERATOR" CONTENT="Notepad">\n';
  h = h + '<LINK REL="stylesheet" HREF="/css/style.css" TYPE="text/css">\n';
  h = h + '</HEAD>\n';
  h =
    h +
    '<BODY BGCOLOR="#000080" TEXT="#FFFFFF" LINK="#FFFF00" VLINK="#FF9900" ALINK="#FF0000" BACKGROUND="/img/bg.gif" LEFTMARGIN=0 TOPMARGIN=0 MARGINWIDTH=0 MARGINHEIGHT=0>\n';
  h = h + '<A HREF="#contenu" CLASS="evitement">Aller au contenu</A>\n';
  h = h + '<DIV CLASS="centre">\n';
  h = h + '<TABLE WIDTH=780 BORDER=0 CELLSPACING=0 CELLPADDING=0 BGCOLOR=#000080>\n';
  h =
    h + '<TR><TD COLSPAN=3><IMG SRC="/img/banniere.png" WIDTH=780 HEIGHT=88 BORDER=0 ALT="MEGASHOP 2000"></TD></TR>\n';
  h =
    h +
    '<TR><TD COLSPAN=3 BGCOLOR=#B00000 ALIGN=center><DIV CLASS="bandeau"><B>*** PROMO NOEL : -10% avec le code NOEL10 *** Livraison GRATUITE des 40 euros d\'achat *** Paiement par cheque accepte *** Nouveaux produits toutes les semaines ***</B></DIV></TD></TR>\n';
  h = h + '<TR>\n';
  // ---- colonne de gauche (menu) ----
  h = h + '<TD WIDTH=140 VALIGN=top BGCOLOR=#000066 ALIGN=center><BR>\n';
  h =
    h +
    '<A HREF="/?page=accueil"><IMG SRC="/img/nav_accueil.gif" WIDTH=120 HEIGHT=28 BORDER=0 ALT="Accueil"></A><BR><IMG SRC="/img/spacer.gif" WIDTH=1 HEIGHT=6 ALT=""><BR>\n';
  h =
    h +
    '<A HREF="/?page=catalogue"><IMG SRC="/img/nav_catalogue.gif" WIDTH=120 HEIGHT=28 BORDER=0 ALT="Catalogue"></A><BR><IMG SRC="/img/spacer.gif" WIDTH=1 HEIGHT=6 ALT=""><BR>\n';
  h =
    h +
    '<A HREF="/?page=panier"><IMG SRC="/img/nav_panier.gif" WIDTH=120 HEIGHT=28 BORDER=0 ALT="Mon panier"></A><BR><IMG SRC="/img/spacer.gif" WIDTH=1 HEIGHT=6 ALT=""><BR>\n';
  h =
    h +
    '<A HREF="/?page=recherche"><IMG SRC="/img/nav_recherche.gif" WIDTH=120 HEIGHT=28 BORDER=0 ALT="Recherche"></A><BR><IMG SRC="/img/spacer.gif" WIDTH=1 HEIGHT=6 ALT=""><BR>\n';
  h =
    h +
    '<A HREF="/?page=livredor"><IMG SRC="/img/nav_livredor.gif" WIDTH=120 HEIGHT=28 BORDER=0 ALT="Livre d\'or"></A><BR><IMG SRC="/img/spacer.gif" WIDTH=1 HEIGHT=6 ALT=""><BR>\n';
  h =
    h +
    '<A HREF="/?page=contact"><IMG SRC="/img/nav_contact.gif" WIDTH=120 HEIGHT=28 BORDER=0 ALT="Contact"></A><BR><BR>\n';
  h =
    h +
    '<IMG SRC="/img/travaux.gif" WIDTH=60 HEIGHT=60 ALT=""><BR><SPAN CLASS="petit jaune">Site en constuction<BR>(certaines pages<BR>peuvent ne pas marcher)</SPAN><BR><BR>\n';
  h = h + '</TD>\n';
  // ---- colonne du milieu : debut ----
  h = h + '<TD WIDTH=470 VALIGN=top BGCOLOR=#003399><TABLE WIDTH=100% CELLPADDING=8><TR><TD ID="contenu">\n';
  h = h + '<SPAN CLASS="grand jaune"><B>&gt;&gt; ' + titre + '</B></SPAN><HR COLOR=#FF0000 WIDTH=100%>\n';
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
    '<TABLE CLASS="promo" BORDER=3 BORDERCOLOR=#FFFF00 CELLPADDING=4 BGCOLOR=#B00000 WIDTH=150><TR><TD ALIGN=center><SPAN CLASS="blanc"><B>PROMO DU JOUR</B></SPAN><BR><IMG SRC="/img/new.gif" WIDTH=32 HEIGHT=16 ALT="Nouveau"><BR><SPAN CLASS="jaune">Modem 56K externe<BR>a saisir !!!</SPAN><BR><A HREF="/?page=produit&id=8"><SPAN CLASS="petit">cliquez ici</SPAN></A></TD></TR></TABLE><BR>\n';
  h = h + '<SPAN CLASS="vert">Vous etes le visiteur n&deg;<BR><B>' + (nb_visites + 1) + '</B></SPAN><BR><BR>\n';
  h = h + '<SPAN CLASS="petit">Nous sommes le ' + dates.dateLongue() + '</SPAN><BR><BR>\n';
  h =
    h +
    '<IMG SRC="/img/ie.gif" WIDTH=88 HEIGHT=31 ALT="Best viewed with IE 6.0"><BR><IMG SRC="/img/res800.gif" WIDTH=88 HEIGHT=31 ALT="Optimise 800 x 600"><BR><IMG SRC="/img/notepad.gif" WIDTH=88 HEIGHT=31 ALT="Made with Notepad"><BR>\n';
  h = h + '</TD></TR>\n';
  h =
    h +
    '<TR><TD COLSPAN=3 BGCOLOR=#000066 ALIGN=center><SPAN CLASS="petit gris">(c) 1999-2004 MEGASHOP 2000 - Tous droits reserves - Site optimise pour Internet Explorer 6 en 800x600 - <A HREF="/?page=mentions">Mentions legales</A> - <A HREF="/?page=admin">.</A></SPAN></TD></TR>\n';
  h = h + '</TABLE>\n</DIV>\n</BODY>\n</HTML>\n';
  return h;
}

// ----------------------------------------------------------
//  HTML : le formulaire de commande, avec la saisie et les erreurs
// ----------------------------------------------------------
function pageCommande(valeurs, erreurs) {
  // controles HTML5 : le navigateur verifie avant l'envoi, le serveur reverifie
  function champ(libelle, nom, taille, attributs) {
    return (
      '<TR><TD><LABEL FOR="champ-' +
      nom +
      '">' +
      libelle +
      ' :</LABEL></TD><TD><INPUT ' +
      attributs +
      ' ID="champ-' +
      nom +
      '" NAME=' +
      nom +
      ' SIZE=' +
      taille +
      ' REQUIRED VALUE="' +
      escapeHtml(valeurs[nom]) +
      '"></TD></TR>\n'
    );
  }
  var h = haut('Commander');
  h = h + listeErreurs("La commande n'a pas ete enregistree", erreurs);
  h =
    h +
    "<SPAN>Remplissez le formulaire ci-dessous. Paiement par cheque a l'ordre de MEGASHOP 2000 sous 8 jours.</SPAN><BR><BR>\n";
  h = h + '<FORM ACTION="/?page=valider" METHOD=POST>\n';
  h = h + '<INPUT TYPE=hidden NAME=jeton VALUE="' + nouveauJeton(formulaires, {}) + '">\n';
  h = h + '<TABLE CELLPADDING=3>' + champ('Nom', 'nom', 30, 'TYPE=text MAXLENGTH=100');
  h = h + champ('Email', 'email', 30, 'TYPE=email MAXLENGTH=254');
  h = h + champ('Adresse', 'adresse', 30, 'TYPE=text MAXLENGTH=200');
  h = h + champ('Code postal', 'cp', 6, 'TYPE=text MAXLENGTH=5 PATTERN="[0-9]{5}" INPUTMODE=numeric');
  h = h + champ('Ville', 'ville', 20, 'TYPE=text MAXLENGTH=100');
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
      '<TABLE WIDTH=100% BORDER=1 BORDERCOLOR=#FFFF00 CELLSPACING=0 CELLPADDING=4><TR><TD BGCOLOR=#000066><SPAN CLASS="petit">' +
      escapeHtml(m[i].nom) +
      ' - ' +
      escapeHtml(dates.afficherDate(m[i].date)) +
      '</SPAN></TD></TR><TR><TD><SPAN>' +
      escapeHtml(m[i].message) +
      '</SPAN></TD></TR></TABLE><BR>\n';
  }
  h = h + bas();
  return h;
}

// ----------------------------------------------------------
//  LE SERVEUR
// ----------------------------------------------------------
var server = http.createServer(function (req, res) {
  for (var nom in ENTETES_SECURITE) {
    res.setHeader(nom, ENTETES_SECURITE[nom]);
  }
  var u = url.parse(req.url, true);
  var pathname = u.pathname;
  var q = u.query;

  console.log(new Date() + ' ' + req.method + ' ' + req.url);
  // console.log('DEBUG cookies = ' + req.headers.cookie);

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
      var ext = path.extname(fichier).substring(1).toLowerCase();
      var type = 'text/plain';
      if (ext == 'css') {
        type = 'text/css';
      } else if (ext == 'js') {
        type = 'text/javascript';
      } else if (ext == 'gif') {
        type = 'image/gif';
      } else if (ext == 'jpg') {
        type = 'image/jpeg';
      } else if (ext == 'png') {
        type = 'image/png';
      } else if (ext == 'bmp') {
        type = 'image/bmp';
      } else if (ext == 'html') {
        type = 'text/html';
      }
      res.writeHead(200, { 'Content-Type': type });
      res.end(fs.readFileSync(fichier));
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
      h = h + '<TABLE WIDTH=100% BORDER=0><TR>\n';
      for (var i = 0; i < 3 && i < p.length; i++) {
        h =
          h +
          '<TD ALIGN=center VALIGN=top WIDTH=33%><A HREF="/?page=produit&id=' +
          p[i].id +
          '"><IMG SRC="/img/produits/' +
          p[i].image +
          '" WIDTH=120 HEIGHT=90 BORDER=2 ALT="' +
          escapeHtml(p[i].nom) +
          '"></A><BR><SPAN>' +
          p[i].nom +
          '</SPAN><BR><SPAN CLASS="vert"><B>' +
          ttc(p[i].prix) +
          ' &euro; TTC</B></SPAN></TD>\n';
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
        'Trier par : <A HREF="/?page=catalogue">defaut</A> | <A HREF="/?page=catalogue&tri=prix">prix</A> &nbsp;&nbsp; Categorie : <A HREF="/?page=catalogue&cat=stockage">stockage</A> | <A HREF="/?page=catalogue&cat=peripheriques">peripheriques</A> | <A HREF="/?page=catalogue&cat=reseau">reseau</A> | <A HREF="/?page=catalogue&cat=consommables">consommables</A><BR><BR>\n';
      h = h + '<TABLE WIDTH=100% BORDER=1 BORDERCOLOR=#FFFF00 CELLSPACING=0 CELLPADDING=4>\n';
      for (var i = 0; i < p.length; i++) {
        if (p[i].cat == q.cat || q.cat == undefined) {
          h =
            h +
            '<TR><TD WIDTH=110 ALIGN=center><A HREF="/?page=produit&id=' +
            p[i].id +
            '"><IMG SRC="/img/produits/' +
            p[i].image +
            '" WIDTH=100 HEIGHT=75 BORDER=0 ALT="' +
            escapeHtml(p[i].nom) +
            '"></A></TD>';
          h =
            h +
            '<TD VALIGN=top><SPAN><B><A HREF="/?page=produit&id=' +
            p[i].id +
            '">' +
            p[i].nom +
            '</A></B><BR>' +
            p[i].desc +
            '</SPAN></TD>';
          h =
            h +
            '<TD ALIGN=center WIDTH=90><SPAN CLASS="vert"><B>' +
            ttc(p[i].prix) +
            ' &euro;</B></SPAN><BR><A HREF="/?page=ajout&id=' +
            p[i].id +
            '&qte=1"><SPAN CLASS="petit">Ajouter</SPAN></A></TD></TR>\n';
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
        h = h + '<SPAN CLASS="rouge">Produit inconnu !!!</SPAN>\n';
      } else {
        h =
          h +
          '<TABLE WIDTH=100%><TR><TD WIDTH=210 VALIGN=top><IMG SRC="/img/produits/' +
          p.image +
          '" WIDTH=200 HEIGHT=150 BORDER=3 ALT="' +
          escapeHtml(p.nom) +
          '"></TD>\n';
        h =
          h +
          '<TD VALIGN=top><SPAN CLASS="moyen"><B>' +
          p.nom +
          '</B></SPAN><BR><BR><SPAN>' +
          p.desc +
          '</SPAN><BR><BR>\n';
        h = h + '<SPAN CLASS="grand vert"><B>' + ttc(p.prix) + ' &euro; TTC</B></SPAN><BR><BR>\n';
        if (p.stock != 0) {
          h = h + '<SPAN CLASS="vert"><B>EN STOCK</B> (' + escapeHtml(p.stock) + ' disponibles)</SPAN><BR><BR>\n';
        } else {
          h = h + '<SPAN CLASS="rouge"><B>RUPTURE DE STOCK</B></SPAN><BR><BR>\n';
        }
        h =
          h +
          '<FORM ACTION="/" METHOD=GET><INPUT TYPE=hidden NAME=page VALUE=ajout><INPUT TYPE=hidden NAME=id VALUE=' +
          p.id +
          '><LABEL FOR="quantite">Quantite : </LABEL><INPUT TYPE=text ID="quantite" NAME=qte VALUE=1 SIZE=2> <INPUT TYPE=submit VALUE="Ajouter au panier"></FORM>\n';
        h = h + '</TD></TR></TABLE>\n';
      }
      h = h + bas();
      envoyer(res, h);

      // ================== AJOUT AU PANIER ======================
    } else if (page == 'ajout') {
      var panier = lirePanier(req);
      var p = getProduit(q.id);
      var trouve = 0;
      for (var i = 0; i < panier.length; i++) {
        if (panier[i].id == q.id) {
          panier[i].qte = panier[i].qte + q.qte;
          trouve = 1;
        }
      }
      if (trouve == 0) {
        panier.push({ id: q.id, qte: q.qte, prix: ttc(p.prix) });
      }
      console.log('DEBUG panier = ' + JSON.stringify(panier));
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
      var h = haut('Mon panier');
      if (panier.length == 0) {
        h = h + 'Votre panier est vide. <A HREF="/?page=catalogue">Retour au catalogue</A>\n';
      } else {
        h =
          h +
          '<TABLE WIDTH=100% BORDER=1 BORDERCOLOR=#FFFF00 CELLSPACING=0 CELLPADDING=3><TR BGCOLOR=#000066><TD><B>Produit</B></TD><TD><B>Prix</B></TD><TD><B>Qte</B></TD><TD><B>Total</B></TD><TD>&nbsp;</TD></TR>\n';
        var cart = computeCart(panier, lireProduits(), c.remise);
        for (var i = 0; i < cart.lines.length; i++) {
          var l = cart.lines[i];
          h =
            h +
            '<TR><TD>' +
            l.product.nom +
            '</TD><TD>' +
            l.prix +
            '</TD><TD>' +
            l.qte +
            '</TD><TD>' +
            l.subtotal +
            '</TD><TD><A HREF="/?page=suppr&id=' +
            l.id +
            '" onClick="return confirm(\'Etes vous sur ??\')"><SPAN CLASS="petit">supprimer</SPAN></A></TD></TR>\n';
        }
        h = h + '</TABLE><BR>\n';
        h =
          h +
          '<SPAN>Sous-total : ' +
          cart.subtotal +
          ' &euro;<BR>Remise : ' +
          cart.discount +
          ' %<BR>Frais de port : ' +
          cart.shipping +
          ' &euro;<BR></SPAN><SPAN CLASS="moyen vert"><B>TOTAL A PAYER : ' +
          cart.total +
          ' &euro;</B></SPAN><BR><BR>\n';
        h =
          h +
          '<FORM ACTION="/" METHOD=GET><INPUT TYPE=hidden NAME=page VALUE=code><LABEL FOR="code-promo">Code promo : </LABEL><INPUT TYPE=text ID="code-promo" NAME=code SIZE=10> <INPUT TYPE=submit VALUE="OK"></FORM><BR>\n';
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
        var champs = querystring.parse(corps);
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
        if (panier.length == 0) {
          var vide = [{ champ: 'panier', message: 'Votre panier est vide : ajoutez un produit avant de commander' }];
          envoyer(res, pageCommande(saisie.valeurs, vide), null, 400);
          return;
        }
        var c = lireCookies(req);
        var cmds = lireCommandes();
        var produits = lireProduits();
        var cart = computeCart(panier, produits, c.remise);
        for (var i = 0; i < panier.length; i++) {
          for (var j = 0; j < produits.length; j++) {
            if (produits[j].id == panier[i].id) {
              produits[j].stock = produits[j].stock - panier[i].qte;
            }
          }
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
          lignes: panier,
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
          escapeHtml(cmd.total) +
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
        for (var i = 0; i < p.length; i++) {
          if (cherche != '' && normaliser(p[i].nom).indexOf(cherche) != -1) {
            nb++;
            h =
              h +
              '<TABLE WIDTH=100% BORDER=1 BORDERCOLOR=#FFFF00 CELLSPACING=0 CELLPADDING=4><TR><TD WIDTH=110 ALIGN=center><A HREF="/?page=produit&id=' +
              p[i].id +
              '"><IMG SRC="/img/produits/' +
              p[i].image +
              '" WIDTH=100 HEIGHT=75 BORDER=0 ALT="' +
              escapeHtml(p[i].nom) +
              '"></A></TD>';
            h =
              h +
              '<TD VALIGN=top><SPAN><B><A HREF="/?page=produit&id=' +
              p[i].id +
              '">' +
              p[i].nom +
              '</A></B><BR>' +
              p[i].desc +
              '</SPAN></TD>';
            h =
              h +
              '<TD ALIGN=center WIDTH=90><SPAN CLASS="vert"><B>' +
              p[i].prix +
              ' &euro;</B></SPAN></TD></TR></TABLE>\n';
          }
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
        var saisie = validerMessage(querystring.parse(corps));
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
        "<SPAN>MEGASHOP 2000 - SARL au capital de 7 622 euros - RCS Lille B 123 456 789.<BR>Directeur de la publication : Jean-Michel D.<BR>Hebergeur : le PC du salon.<BR>Les prix sont indiques TTC (TVA a 19,6 %). Les photos ne sont pas contractuelles.<BR>Conformement a la loi Informatique et Libertes, vous disposez d'un droit d'acces a vos donnees (declaration CNIL en cours).</SPAN>\n";
      h = h + bas();
      envoyer(res, h);

      // ======================= ADMIN ===========================
    } else if (page == 'admin') {
      var h = haut('Administration');
      if (q.pass != ADMIN_PASS) {
        h =
          h +
          '<FORM ACTION="/" METHOD=GET><INPUT TYPE=hidden NAME=page VALUE=admin><LABEL FOR="admin-pass">Mot de passe : </LABEL><INPUT TYPE=text ID="admin-pass" NAME=pass SIZE=10> <INPUT TYPE=submit VALUE="OK"></FORM>\n';
      } else {
        var cmds = lireCommandes();
        var produits = lireProduits();
        if (q.action == 'supprimer') {
          for (var i = 0; i < cmds.length; i++) {
            if (cmds[i].id == q.id) {
              cmds.splice(i, 1);
            }
          }
          ecrireCommandes(cmds);
        }
        if (q.action == 'stock') {
          for (var i = 0; i < produits.length; i++) {
            if (produits[i].id == q.id) {
              produits[i].stock = q.val;
            }
          }
          ecrireProduits(produits);
        }
        h = h + '<SPAN CLASS="moyen"><B>Commandes</B></SPAN><BR>\n';
        h =
          h +
          '<TABLE WIDTH=100% BORDER=1 CELLSPACING=0 CELLPADDING=3><TR BGCOLOR=#000066><TD><SPAN CLASS="petit">N&deg;</SPAN></TD><TD><SPAN CLASS="petit">Date</SPAN></TD><TD><SPAN CLASS="petit">Client</SPAN></TD><TD><SPAN CLASS="petit">Total</SPAN></TD><TD><SPAN CLASS="petit">Statut</SPAN></TD><TD>&nbsp;</TD></TR>\n';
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
            escapeHtml(cmds[i].total) +
            '</SPAN></TD><TD><SPAN CLASS="petit">' +
            escapeHtml(cmds[i].statut) +
            '</SPAN></TD><TD><A HREF="/?page=admin&pass=' +
            q.pass +
            '&action=supprimer&id=' +
            encodeURIComponent(cmds[i].id) +
            '" onClick="return confirm(\'Supprimer ??\')"><SPAN CLASS="petit">X</SPAN></A></TD></TR>\n';
        }
        h = h + '</TABLE><BR>\n';
        h = h + '<SPAN CLASS="moyen"><B>Stock</B></SPAN><BR>\n';
        h = h + '<TABLE WIDTH=100% BORDER=1 CELLSPACING=0 CELLPADDING=3>\n';
        for (var i = 0; i < produits.length; i++) {
          h =
            h +
            '<TR><TD><SPAN CLASS="petit">' +
            escapeHtml(produits[i].nom) +
            '</SPAN></TD><TD><SPAN CLASS="petit">' +
            escapeHtml(produits[i].stock) +
            '</SPAN></TD><TD><FORM ACTION="/" METHOD=GET><INPUT TYPE=hidden NAME=page VALUE=admin><INPUT TYPE=hidden NAME=pass VALUE=' +
            q.pass +
            '><INPUT TYPE=hidden NAME=action VALUE=stock><INPUT TYPE=hidden NAME=id VALUE=' +
            produits[i].id +
            '><LABEL FOR="stock-' +
            produits[i].id +
            '" CLASS="invisible">Nouveau stock pour ' +
            escapeHtml(produits[i].nom) +
            '</LABEL><INPUT TYPE=text ID="stock-' +
            produits[i].id +
            '" NAME=val SIZE=3><INPUT TYPE=submit VALUE="ok"></FORM></TD></TR>\n';
        }
        h = h + '</TABLE>\n';
      }
      h = h + bas();
      envoyer(res, h);

      // ======================== 404 ============================
    } else {
      pageIntrouvable(res);
    }
  } else {
    pageIntrouvable(res);
  }
});

server.listen(PORT);
console.log('MEGASHOP 2000 demarre sur le port ' + PORT);
