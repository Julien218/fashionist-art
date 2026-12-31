import React, { useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { exportExcel } from '@/lib/exportExcel';

export default function ExportButton({ name, columns, rows }) {
  const [state, setState] = useState('');
  const run = async () => {
    setState('busy');
    try { await exportExcel(name, columns, rows); setState(''); } catch { setState('error'); }
  };
  return (
    <div className="flex items-center gap-3">
      <button type="button" onClick={run} disabled={!rows.length || state === 'busy'}
        className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl border border-white/25 bg-white/5 text-sm text-white hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
        {state === 'busy' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} Télécharger en Excel
      </button>
      {state === 'error' && <span role="alert" className="text-sm text-red-300">Le fichier n'a pas pu être créé. Réessayez.</span>}
    </div>
  );
}
