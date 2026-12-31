import React from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { formatDate, yesNo } from '@/lib/exportExcel';
import ExportButton from './ExportButton';

const COLUMNS = [
  ['Prénom', 'first_name'], ['Nom', 'last_name'], ['E-mail', 'email'],
  ['Accepte d’être recontacté', (r) => yesNo(r.accepts_contact)], ['Date', (r) => formatDate(r.created_date)],
];

export default function RegistrationsTab() {
  const { data: items = [], isLoading, isError } = useQuery({ queryKey: ['Registration'], queryFn: () => base44.entities.Registration.list('-created_date', 5000) });
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <h2 className="font-display font-bold text-xl text-white">Réservations des visiteurs ({items.length})</h2>
        <ExportButton name="Inscriptions" columns={COLUMNS} rows={items} />
      </div>
      {isLoading ? <Loader2 className="w-6 h-6 animate-spin mx-auto" />
        : isError ? <p role="alert" className="text-red-300 text-sm">Les inscriptions n'ont pas pu être chargées. Rechargez la page.</p>
        : !items.length ? <p className="text-white/60 text-sm py-10 text-center">Aucune réservation pour le moment.</p> : (
          <div className="overflow-x-auto rounded-xl border border-white/10">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-white/10">{COLUMNS.map(([t]) => <th key={t} className="text-left py-3 px-3 font-semibold text-xs text-white/60">{t}</th>)}</tr></thead>
              <tbody>{items.map((r) => (
                <tr key={r.id} className="border-b border-white/5">{COLUMNS.map(([t, get]) => <td key={t} className="py-2.5 px-3 text-white/80">{(typeof get === 'function' ? get(r) : r[get]) || '—'}</td>)}</tr>
              ))}</tbody>
            </table>
          </div>
        )}
    </div>
  );
}
