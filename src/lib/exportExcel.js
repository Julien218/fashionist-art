// Télécharge une liste en fichier Excel. columns : [[titre, champ ou fonction], …]
export const formatDate = (v) => {
  const d = v ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleString('fr-BE', { dateStyle: 'short', timeStyle: 'short' }) : '';
};
export const yesNo = (v) => (v ? 'Oui' : 'Non');

export async function exportExcel(name, columns, rows) {
  const XLSX = await import('xlsx');
  const cell = (row, get) => {
    const v = typeof get === 'function' ? get(row) : row[get];
    return v === null || v === undefined ? '' : String(v); // toujours du texte : jamais de formule
  };
  const sheet = XLSX.utils.aoa_to_sheet([columns.map(([title]) => title), ...rows.map((r) => columns.map(([, get]) => cell(r, get)))]);
  sheet['!cols'] = columns.map(([title, get]) => ({ wch: Math.min(60, Math.max(title.length, ...rows.map((r) => cell(r, get).length), 8) + 2) }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, name.slice(0, 31));
  XLSX.writeFile(book, `Fashionist-ART ${name} ${new Date().toISOString().slice(0, 10)}.xlsx`);
}
