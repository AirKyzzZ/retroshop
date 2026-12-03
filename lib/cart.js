var TVA = 19.6;
var FRAIS_PORT = 5.9;
var SEUIL_GRATUIT = 50;
var QTE_MAX = 99;

function ttc(prix_ht) {
  return prix_ht * (1 + TVA / 100);
}

function parseQuantity(qte) {
  if (!/^[0-9]+$/.test(qte)) { return null; }
  var n = Number(qte);
  return n >= 1 && n <= QTE_MAX ? n : null;
}

function shippingFor(subtotal) {
  return subtotal > SEUIL_GRATUIT ? 0 : FRAIS_PORT;
}

function findProduct(products, id) {
  for (var i = 0; i < products.length; i++) {
    if (products[i].id == id) { return products[i]; }
  }
  return null;
}

function computeCart(lines, products, promo) {
  var subtotal = 0;
  var detail = [];
  for (var i = 0; i < lines.length; i++) {
    var product = findProduct(products, lines[i].id);
    var qte = parseQuantity(lines[i].qte);
    if (product == null || qte == null) { continue; }
    var prix = ttc(product.prix);
    var lineTotal = prix * qte;
    subtotal = subtotal + lineTotal;
    detail.push({ id: String(product.id), qte: qte, prix: prix, product: product, subtotal: lineTotal });
  }
  var discount = promo ? parseInt(promo) : 0;
  var shipping = shippingFor(subtotal);
  return {
    lines: detail,
    subtotal: subtotal,
    discount: discount,
    shipping: shipping,
    total: subtotal - (subtotal * discount / 100) + shipping
  };
}

module.exports = { computeCart: computeCart, parseQuantity: parseQuantity, shippingFor: shippingFor, ttc: ttc };
