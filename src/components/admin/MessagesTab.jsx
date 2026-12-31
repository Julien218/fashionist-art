import React from 'react';
import { base44 } from '@/api/base44Client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Mail } from 'lucide-react';
import { formatDate } from '@/lib/exportExcel';
import ExportButton from './ExportButton';

const COLUMNS = [
  ['Nom', 'name'], ['E-mail', 'email'], ['Message', 'message'],
  ['Statut', (m) => (m.status === 'read' ? 'Lu' : 'Nouveau')], ['Date', (m) => formatDate(m.created_date)],
];
const button = 'inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl border border-white/25 bg-white/5 text-sm text-white hover:bg-white/10 transition-colors';

export default function MessagesTab() {
  const queryClient = useQueryClient();
  const { data: items = [], isLoading, isError } = useQuery({ queryKey: ['ContactMessage'], queryFn: () => base44.entities.ContactMessage.list('-created_date', 5000) });
  const mark = useMutation({
    mutationFn: ({ id, status }) => base44.entities.ContactMessage.update(id, { status }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['ContactMessage'] }),
  });
  const unread = items.filter((m) => m.status !== 'read').length;
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <h2 className="font-display font-bold text-xl text-white">Messages du site ({items.length}{unread ? `, dont ${unread} non lu${unread > 1 ? 's' : ''}` : ''})</h2>
        <ExportButton name="Messages" columns={COLUMNS} rows={items} />
      </div>
      {mark.isError && <p role="alert" className="text-red-300 text-sm mb-4">Le statut n'a pas pu être changé. Réessayez.</p>}
      {isLoading ? <Loader2 className="w-6 h-6 animate-spin mx-auto" />
        : isError ? <p role="alert" className="text-red-300 text-sm">Les messages n'ont pas pu être chargés. Rechargez la page.</p>
        : !items.length ? <p className="text-white/60 text-sm py-10 text-center">Aucun message pour le moment.</p> : (
          <ul className="space-y-3">
            {items.map((m) => {
              const read = m.status === 'read';
              return (
                <li key={m.id} className={`rounded-xl border p-4 bg-white/5 ${read ? 'border-white/10' : 'border-[#FF2D8A]/60'}`}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2">
                    <p className="text-white font-semibold break-words min-w-0">{m.name || 'Sans nom'} <span className="font-normal text-white/60 text-sm">{m.email}</span></p>
                    <p className="text-xs text-white/60">{!read && <span className="text-[#FF6BB3] font-semibold">Nouveau · </span>}{formatDate(m.created_date)}</p>
                  </div>
                  <p className="text-sm text-white/80 whitespace-pre-wrap break-words mb-4">{m.message}</p>
                  <div className="flex flex-wrap gap-2">
                    {m.email && <a className={button} href={`mailto:${encodeURIComponent(m.email)}?subject=${encodeURIComponent("Votre message à Fashionist'ART")}`}><Mail className="w-4 h-4" /> Répondre</a>}
                    <button type="button" className={button} disabled={mark.isPending} onClick={() => mark.mutate({ id: m.id, status: read ? 'new' : 'read' })}>{read ? 'Remettre en non lu' : 'Marquer comme lu'}</button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
    </div>
  );
}
