// ===================================================
//  scripts.js - MEGASHOP 2000
//  (une partie vient de Dreamweaver, ne pas toucher)
// ===================================================

// ---- Dreamweaver : rollovers ----
function MM_swapImgRestore() {
  //v3.0
  var i,
    x,
    a = document.MM_sr;
  for (i = 0; a && i < a.length && (x = a[i]) && x.oSrc; i++) x.src = x.oSrc;
}

function MM_preloadImages() {
  //v3.0
  var d = document;
  if (d.images) {
    if (!d.MM_p) d.MM_p = new Array();
    var i,
      j = d.MM_p.length,
      a = MM_preloadImages.arguments;
    for (i = 0; i < a.length; i++)
      if (a[i].indexOf('#') != 0) {
        d.MM_p[j] = new Image();
        d.MM_p[j++].src = a[i];
      }
  }
}

function MM_findObj(n, d) {
  //v4.01
  var p, i, x;
  if (!d) d = document;
  if ((p = n.indexOf('?')) > 0 && parent.frames.length) {
    d = parent.frames[n.substring(p + 1)].document;
    n = n.substring(0, p);
  }
  if (!(x = d[n]) && d.all) x = d.all[n];
  for (i = 0; !x && i < d.forms.length; i++) x = d.forms[i][n];
  for (i = 0; !x && d.layers && i < d.layers.length; i++) x = MM_findObj(n, d.layers[i].document);
  if (!x && d.getElementById) x = d.getElementById(n);
  return x;
}

function MM_swapImage() {
  //v3.0
  var i,
    j = 0,
    x,
    a = MM_swapImage.arguments;
  document.MM_sr = new Array();
  for (i = 0; i < a.length - 2; i += 3)
    if ((x = MM_findObj(a[i])) != null) {
      document.MM_sr[j++] = x;
      if (!x.oSrc) x.oSrc = x.src;
      x.src = a[i + 2];
    }
}

// ---- texte defilant dans la barre d'etat ----
var texte = "   *** Bienvenue sur MEGASHOP 2000 *** Le N1 de l'informatique pas chere *** Livraison gratuite *** ";
var pos = 0;
function defile() {
  window.status = texte.substring(pos, texte.length) + texte.substring(0, pos);
  pos = pos + 1;
  if (pos > texte.length) pos = 0;
  setTimeout('defile()', 150);
}

// ---- date du jour ----
function dateDuJour() {
  var d = new Date();
  var jours = new Array('dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi');
  var mois = new Array(
    'janvier',
    'fevrier',
    'mars',
    'avril',
    'mai',
    'juin',
    'juillet',
    'aout',
    'septembre',
    'octobre',
    'novembre',
    'decembre'
  );
  return jours[d.getDay()] + ' ' + d.getDate() + ' ' + mois[d.getMonth()] + ' ' + d.getFullYear();
}

// ---- favoris (IE seulement) ----
function favoris() {
  if (navigator.appName == 'Microsoft Internet Explorer' && parseInt(navigator.appVersion) >= 4) {
    window.external.AddFavorite('http://www.megashop2000.fr', 'MEGASHOP 2000');
  } else {
    alert('Faites CTRL+D pour ajouter ce site a vos favoris');
  }
}

// ---- verification du formulaire de commande ----
function verif(f) {
  if (f.nom.value == '') {
    alert('Vous devez remplir le champ NOM !!!');
    f.nom.focus();
    return false;
  }
  if (f.email.value.indexOf('@') == -1) {
    alert('Adresse email invalide !!!');
    f.email.focus();
    return false;
  }
  if (f.adresse.value == '') {
    alert('Vous devez remplir le champ ADRESSE !!!');
    return false;
  }
  if (f.cp.value.length != 5) {
    alert('Code postal invalide !!!');
    return false;
  }
  return true;
}

// ---- pas de clic droit (pour proteger nos images !!!) ----
function pasdeclicdroit() {
  alert('Clic droit interdit !!! Les images sont protegees.');
  return false;
}
document.oncontextmenu = pasdeclicdroit;

// ---- netscape 4 : on recharge si on redimensionne ----
if (document.layers) {
  window.onresize = function () {
    location.reload();
  };
}

// TODO: accents du livre d or (normalement corriges)
