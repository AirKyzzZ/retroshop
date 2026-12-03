var FRAIS_PORT = 5.9;
var SEUIL_GRATUIT = 50;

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
    if (product == null) { continue; }
    var lineTotal = lines[i].prix * lines[i].qte;
    subtotal = subtotal + lineTotal;
    detail.push({
      id: lines[i].id,
      qte: lines[i].qte,
      prix: lines[i].prix,
      product: product,
      subtotal: lineTotal
    });
  }
  var discount = promo ? parseInt(promo) : 0;
  var shipping = subtotal > SEUIL_GRATUIT ? 0 : FRAIS_PORT;
  return {
    lines: detail,
    subtotal: subtotal,
    discount: discount,
    shipping: shipping,
    total: subtotal - (subtotal * discount / 100) + shipping
  };
}

module.exports = { computeCart: computeCart };
