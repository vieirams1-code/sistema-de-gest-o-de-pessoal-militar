import React from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

const ESTILO_PAPEL = {
  'Provável original': 'bg-emerald-100 text-emerald-800 border-emerald-200',
  'Mesma família (legítimo)': 'bg-slate-100 text-slate-700 border-slate-200',
  'Provável duplicata': 'bg-red-100 text-red-800 border-red-200',
};

const formatarData = (valor) => {
  const texto = String(valor || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return valor || '—';
  const [ano, mes, dia] = texto.split('-');
  return `${dia}/${mes}/${ano}`;
};

export default function NotasDuplicadasTabela({ grupos }) {
  if (!grupos.length) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
        <p className="text-sm font-medium text-slate-700">Nenhuma nota duplicada encontrada.</p>
        <p className="mt-1 text-xs text-slate-500">Cada número de nota pertence a uma única publicação.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {grupos.map((grupo) => (
        <section key={grupo.chave || `${grupo.origem}-${grupo.nota}`} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <header className="flex flex-wrap items-center gap-3 border-b border-slate-100 bg-slate-50 px-4 py-3">
            <span className="rounded-lg bg-[#173764] px-2.5 py-1 text-sm font-bold text-white">Nota {grupo.nota}</span>
            {grupo.origem && (
              <span className="rounded-full border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600">{grupo.origem}</span>
            )}
            <span className="text-xs text-slate-600">{grupo.totalRegistros} registros</span>
            <span className="text-xs text-slate-400">·</span>
            <span className="text-xs font-medium text-amber-700">{grupo.totalFamilias} publicações distintas</span>
          </header>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px] text-left text-sm">
              <thead className="bg-white text-[11px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2 font-semibold">Situação</th>
                  <th className="px-4 py-2 font-semibold">Tipo</th>
                  <th className="px-4 py-2 font-semibold">Militar</th>
                  <th className="px-4 py-2 font-semibold">BG/BR</th>
                  <th className="px-4 py-2 font-semibold">Status</th>
                  <th className="px-4 py-2 font-semibold">Criado em</th>
                  <th className="px-4 py-2 font-semibold" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {grupo.registros.map((registro) => (
                  <tr key={registro.id} className="align-top">
                    <td className="px-4 py-2">
                      <Badge variant="outline" className={`whitespace-nowrap ${ESTILO_PAPEL[registro.papel] || ''}`}>
                        {registro.papel}
                      </Badge>
                    </td>
                    <td className="px-4 py-2 text-slate-700">{registro.tipo || '—'}</td>
                    <td className="px-4 py-2">
                      <span className="block text-slate-800">{registro.militar_nome || '—'}</span>
                      <span className="text-xs text-slate-500">{registro.militar_matricula || ''}</span>
                    </td>
                    <td className="px-4 py-2 whitespace-nowrap text-slate-700">
                      {registro.numero_bg || '—'}
                      <span className="block text-xs text-slate-500">{formatarData(registro.data_bg)}</span>
                    </td>
                    <td className="px-4 py-2 whitespace-nowrap text-slate-700">{registro.status || '—'}</td>
                    <td className="px-4 py-2 whitespace-nowrap text-xs text-slate-600">
                      {formatarData(registro.created_date)}
                      <span className="block text-slate-400">{registro.criado_por_email || ''}</span>
                    </td>
                    <td className="px-4 py-2 text-right">
                      <Link
                        to={`/Publicacoes?publicacao_id=${registro.id}`}
                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
                      >
                        Abrir <ExternalLink className="h-3.5 w-3.5" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}