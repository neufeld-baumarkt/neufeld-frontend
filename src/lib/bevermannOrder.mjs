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

export function planBevermannDelivery({ positions, splits, source, neighbor, profiles, mode }) {
  const targets = new Set();
  const allocations = new Map();
  let invalidSplit = false;
  for (const position of positions) {
    const articleRows = [];
    let remaining = position.units;
    for (const row of splits[position.article.id]?.zeilen ?? []) {
      const { target_filiale: target, einheit: unit, menge: amount } = row;
      const units = unit === 'karton' ? amount * position.article.ve_stueck : amount;
      if (!target || target === source || !['karton', 'stueck'].includes(unit)
        || !Number.isSafeInteger(amount) || !Number.isSafeInteger(units) || units < 1 || units > remaining
        || articleRows.some((allocation) => allocation.target === target)) {
        invalidSplit = true;
        continue;
      }
      remaining -= units;
      targets.add(target);
      articleRows.push({ target, units });
    }
    if (articleRows.length) allocations.set(position.article.id, articleRows);
  }

  const errors = [];
  const hasSplit = targets.size > 0;
  const completeProfile = (branch) => ['firma', 'strasse', 'ort'].every((key) => profiles[branch]?.[key]?.trim());
  if (source && !completeProfile(source)) errors.push(`Für ${source} fehlen Bevermann-Filialstammdaten (Firma oder Lieferanschrift).`);
  if (invalidSplit) errors.push('Die interne Verteilung ist ungültig. Bitte den Split prüfen.');
  if (hasSplit && !mode) errors.push('Bitte angeben, ob Bevermann an beide Filialen liefern soll.');

  const singleDelivery = [{ branch: source, positions, profile: profiles[source] }];
  if (!hasSplit || mode !== 'both') {
    return { hasSplit, allocations, errors, deliveries: singleDelivery };
  }
  if (targets.size !== 1 || !targets.has(neighbor)) {
    errors.push('Zwei Lieferadressen sind nur für Vreden/Ahaus oder Telgte/Münster möglich.');
    return { hasSplit, allocations, errors, deliveries: [] };
  }

  if (!completeProfile(neighbor)) {
    errors.push(`Für ${neighbor} fehlen Bevermann-Filialstammdaten (Firma oder Lieferanschrift).`);
  }
  const originPositions = [];
  const neighborPositions = [];
  for (const position of positions) {
    const { article, units } = position;
    const neighborUnits = allocations.get(article.id)?.[0]?.units ?? 0;
    const addPosition = (list, deliveryUnits) => {
      if (deliveryUnits === 0) return;
      list.push({
        article,
        units: deliveryUnits,
        quantity: Math.floor(deliveryUnits / article.ve_stueck),
        looseUnits: deliveryUnits % article.ve_stueck,
        cents: deliveryUnits * article.ek_cent,
      });
    };
    addPosition(originPositions, units - neighborUnits);
    addPosition(neighborPositions, neighborUnits);
  }
  const deliveries = [
    { branch: source, positions: originPositions, profile: profiles[source] },
    { branch: neighbor, positions: neighborPositions, profile: profiles[neighbor] },
  ];
  const undersized = deliveries.flatMap((delivery) => {
    const wholePallets = delivery.positions.reduce((sum, position) => sum + position.quantity, 0);
    return wholePallets < 6 ? [`${delivery.branch} (${wholePallets} volle Paletten)`] : [];
  });
  if (undersized.length) {
    errors.push(`Die Lieferung für ${undersized.join(' und ')} ist zu klein. Bevermann fährt die Filiale eventuell nicht separat an. Bitte Rücksprache mit Mirko oder Alex halten.`);
  }
  return { hasSplit, allocations, errors, deliveries };
}
