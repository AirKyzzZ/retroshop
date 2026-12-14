// valeurs dans lib/config.js (#45)
var config = require('./config.js');
var TVA = config.TVA;
var FRAIS_PORT = config.FRAIS_PORT;
var SEUIL_GRATUIT = config.SEUIL_GRATUIT;
var CODES_PROMO = new Map(Object.entries(config.CODES_PROMO));

function ttc(prix_ht) {
  return prix_ht * (1 + TVA / 100);
}

function discountFor(code) {
  return CODES_PROMO.get(code) || 0;
}

function parseStock(valeur) {
  return /^[0-9]{1,6}$/.test(valeur) ? Number(valeur) : null;
}

function parseQuantity(qte) {
  return parseStock(qte) || null;
}

function availableStock(product) {
  return parseStock(product.stock) || 0;
}

function shippingFor(montant) {
  return Math.round(montant * 100) >= SEUIL_GRATUIT * 100 ? 0 : FRAIS_PORT;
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
    line.qte = line.qte + qte;
    line.subtotal = line.prix * line.qte;
  }
  for (var j = 0; j < detail.length; j++) {
    subtotal = subtotal + detail[j].subtotal;
  }
  var missing = detail.filter(function (l) {
    return l.qte > availableStock(l.product);
  });
  var discount = discountFor(promo);
  var discounted = subtotal - (subtotal * discount) / 100;
  var shipping = shippingFor(discounted);
  return {
    lines: detail,
    missing: missing,
    subtotal: subtotal,
    discount: discount,
    shipping: shipping,
    total: discounted + shipping,
  };
}

module.exports = {
  SEUIL_GRATUIT: SEUIL_GRATUIT,
  availableStock: availableStock,
  parseStock: parseStock,
  computeCart: computeCart,
  discountFor: discountFor,
  parseQuantity: parseQuantity,
  shippingFor: shippingFor,
  ttc: ttc,
};
