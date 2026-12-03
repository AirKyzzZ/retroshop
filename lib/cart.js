// valeurs dans lib/config.js (#45)
var config = require('./config.js');
var TVA = config.TVA;
var FRAIS_PORT = config.FRAIS_PORT;
var SEUIL_GRATUIT = config.SEUIL_GRATUIT;
var QTE_MAX = 99;

function ttc(prix_ht) {
  return prix_ht * (1 + TVA / 100);
}

function parseQuantity(qte) {
  if (!/^[0-9]+$/.test(qte)) {
    return null;
  }
  var n = Number(qte);
  return n >= 1 && n <= QTE_MAX ? n : null;
}

function shippingFor(subtotal) {
  return subtotal > SEUIL_GRATUIT ? 0 : FRAIS_PORT;
}

function findProduct(products, id) {
  for (var i = 0; i < products.length; i++) {
    if (products[i].id == id) {
      return products[i];
    }
  }
  return null;
}

function findLine(detail, product) {
  for (var i = 0; i < detail.length; i++) {
    if (detail[i].product === product) {
      return detail[i];
    }
  }
  return null;
}

function computeCart(lines, products, promo) {
  var subtotal = 0;
  var detail = [];
  for (var i = 0; i < lines.length; i++) {
    var product = findProduct(products, lines[i].id);
    var qte = parseQuantity(lines[i].qte);
    if (product == null || qte == null) {
      continue;
    }
    var line = findLine(detail, product);
    if (line == null) {
      line = { id: String(product.id), qte: 0, prix: ttc(product.prix), product: product, subtotal: 0 };
      detail.push(line);
    }
    if (line.qte + qte > QTE_MAX) {
      continue;
    }
    line.qte = line.qte + qte;
    line.subtotal = line.prix * line.qte;
  }
  for (var j = 0; j < detail.length; j++) {
    subtotal = subtotal + detail[j].subtotal;
  }
  var discount = promo ? parseInt(promo) : 0;
  var shipping = shippingFor(subtotal);
  return {
    lines: detail,
    subtotal: subtotal,
    discount: discount,
    shipping: shipping,
    total: subtotal - (subtotal * discount) / 100 + shipping,
  };
}

module.exports = { computeCart: computeCart, parseQuantity: parseQuantity, shippingFor: shippingFor, ttc: ttc };
