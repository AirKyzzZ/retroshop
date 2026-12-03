function formatMontant(montant) {
  var centimes = Math.round(Number((Number(montant) * 100).toPrecision(12)));
  return ((centimes || 0) / 100).toFixed(2).replace('.', ',');
}

module.exports = { formatMontant: formatMontant };
