import React from 'react';
import { AlertTriangle, CopyX, Files, Hash } from 'lucide-react';

const CARDS = [
  { chave: 'gruposDuplicados', rotulo: 'Notas duplicadas', icone: Hash, cor: 'text-amber-600', fundo: 'bg-amber-50', borda: 'border-amber-200' },
  { chave: 'duplicatas', rotulo: 'Registros a excluir', icone: CopyX, cor: 'text-red-600', fundo: 'bg-red-50', borda: 'border-red-200' },
  { chave: 'registrosEnvolvidos', rotulo: 'Registros envolvidos', icone: AlertTriangle, cor: 'text-blue-600', fundo: 'bg-blue-50', borda: 'border-blue-200' },
  { chave: 'notasComNumero', rotulo: 'Publicações com nota', icone: Files, cor: 'text-slate-600', fundo: 'bg-slate-50', borda: 'border-slate-200' },
];

export default function NotasDuplicadasResumo({ resumo }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {CARDS.map(({ chave, rotulo, icone: Icone, cor, fundo, borda }) => (
        <div key={chave} className={`rounded-2xl border ${borda} ${fundo} px-4 py-3`}>
          <div className={`flex items-center gap-2 text-xs font-semibold uppercase tracking-wide ${cor}`}>
            <Icone className="h-4 w-4" /> {rotulo}
          </div>
          <p className="mt-1 text-2xl font-bold text-slate-800">{resumo?.[chave] ?? 0}</p>
        </div>
      ))}
    </div>
  );
}