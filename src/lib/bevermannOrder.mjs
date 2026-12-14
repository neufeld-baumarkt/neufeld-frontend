export function summarizeBevermannOrder(articles, quantities) {
  const positions = [];
  let pallets = 0;
  let totalCents = 0;
  let invalidQuantity = false;

  for (const article of articles) {
    if (!article.orderable) continue;
    const rawQuantity = quantities[article.id] ?? '';
    const quantity = /^\d*$/.test(rawQuantity) ? Number(rawQuantity) : NaN;
    if (quantity === 0) continue;

    const units = quantity * article.ve_stueck;
    const cents = units * article.ek_cent;
    if (!Number.isSafeInteger(quantity)
      || !Number.isSafeInteger(pallets + quantity) || !Number.isSafeInteger(totalCents + cents)) {
      invalidQuantity = true;
      continue;
    }

    positions.push({ article, quantity, units, cents });
    pallets += quantity;
    totalCents += cents;
  }

  return { positions, pallets, totalCents, invalidQuantity };
}
