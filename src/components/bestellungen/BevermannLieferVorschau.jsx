import React from 'react';

const profileFields = [
  ['kunden_nr', 'Kunden-Nr.'],
  ['auftrags_nr', 'Auftrags-Nr.'],
  ['gespraechspartner', 'Ansprechpartner'],
  ['telefon', 'Telefon'],
  ['email', 'E-Mail'],
];

export default function BevermannLieferVorschau({ deliveries, allocations, positions, money }) {
  const internalOnly = deliveries.length === 1 && allocations.size > 0;
  return (
    <div className="space-y-4 p-4 sm:px-6">
      {deliveries.map(({ branch, profile, positions: deliveryPositions }, index) => (
        <section key={branch} className="overflow-hidden rounded-lg border border-black/15" aria-label={`Lieferblock ${branch}`}>
          <header className="border-b border-black/15 bg-black/[0.03] p-4">
            <h4 className="font-bold">{deliveries.length === 2 ? `Lieferadresse ${index + 1}` : 'Lieferadresse'} · {branch}</h4>
            <div className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
              <address className="not-italic">
                <strong className="block">{profile.firma}</strong>
                <span className="block">{profile.strasse}</span>
                <span className="block">{profile.ort}</span>
              </address>
              <dl className="space-y-1">
                {profileFields.filter(([key]) => profile[key]).map(([key, label]) => (
                  <div key={key} className="flex flex-wrap gap-x-2">
                    <dt className="font-semibold">{label}</dt><dd>{profile[key]}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </header>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-black/15 text-left">
                <tr>
                  <th scope="col" className="p-3">Bevermann-Art.-Nr.</th><th scope="col" className="p-3">Artikel</th>
                  <th scope="col" className="p-3 text-right">Paletten</th><th scope="col" className="p-3 text-right">Stück</th>
                  <th scope="col" className="p-3 text-right">Zeilensumme</th>
                </tr>
              </thead>
              <tbody>
                {deliveryPositions.map(({ article, quantity, looseUnits, units, cents }) => (
                  <tr key={article.id} className="border-b border-black/10">
                    <td className="p-3">{article.supplier_article_no}</td>
                    <th scope="row" className="min-w-[180px] p-3 text-left">{article.name}</th>
                    <td className="whitespace-nowrap p-3 text-right">
                      {quantity}{looseUnits > 0 && <span className="block text-xs">+ {looseUnits} lose</span>}
                    </td>
                    <td className="p-3 text-right">{units}</td>
                    <td className="whitespace-nowrap p-3 text-right">{money(cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="p-3 text-right text-sm font-bold">
            {deliveryPositions.reduce((sum, position) => sum + position.quantity, 0)} Paletten
            {' · '}{money(deliveryPositions.reduce((sum, position) => sum + position.cents, 0))} netto
          </p>
        </section>
      ))}
      {internalOnly && (
        <section aria-label="Interne Verteilung" className="rounded-lg border border-black/15 bg-black/[0.03] p-4 text-sm">
          <h4 className="font-bold">Interne Verteilung</h4>
          <ul className="mt-2 space-y-1">
            {positions.filter(({ article }) => allocations.has(article.id)).map(({ article }) => (
              <li key={article.id}>
                {article.name} · {allocations.get(article.id).map(({ target, units }) => `${target} (${units} Stück)`).join(', ')}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
