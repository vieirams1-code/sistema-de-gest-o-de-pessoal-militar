import React, { useEffect, useState } from 'react';
import { History } from 'lucide-react';
import { listarHistoricoCorrecaoPublicacao } from '@/services/correcaoPublicacaoClient';

const ROTULO_ACAO = {
  correcao: 'Correção',
  exclusao_duplicata: 'Exclusão de duplicata',
  restauracao: 'Restauração',
};

function formatarDataHora(valor) {
  if (!valor) return '—';
  const data = new Date(valor);
  if (Number.isNaN(data.getTime())) return String(valor);
  return data.toLocaleString('pt-BR');
}

export default function HistoricoCorrecaoPublicacao({ publicacaoId, versao = 0 }) {
  const [registros, setRegistros] = useState([]);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    let ativo = true;
    if (!publicacaoId) return undefined;
    setCarregando(true);
    setErro('');
    listarHistoricoCorrecaoPublicacao(publicacaoId)
      .then((lista) => { if (ativo) setRegistros(lista); })
      .catch((e) => { if (ativo) setErro(e.message); })
      .finally(() => { if (ativo) setCarregando(false); });
    return () => { ativo = false; };
  }, [publicacaoId, versao]);

  if (carregando) return <p className="text-xs text-slate-500">Carregando histórico...</p>;
  if (erro) return <p className="text-xs text-red-600">{erro}</p>;
  if (!registros.length) return <p className="text-xs text-slate-500">Nenhuma correção registrada para esta publicação.</p>;

  return (
    <div className="space-y-3">
      {registros.map((registro) => (
        <div key={registro.id} className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <History className="h-3.5 w-3.5" />
              {ROTULO_ACAO[registro.acao] || registro.acao}
            </span>
            <span className="text-[11px] text-slate-500">{formatarDataHora(registro.registrado_em)}</span>
          </div>
          <p className="mt-1 text-[11px] text-slate-500">{registro.usuario_email}</p>
          <p className="mt-2 whitespace-pre-wrap text-xs text-slate-700"><strong>Motivo:</strong> {registro.motivo}</p>
          {Array.isArray(registro.campos_alterados) && registro.campos_alterados.length > 0 && (
            <ul className="mt-2 space-y-1">
              {registro.campos_alterados.map((campo) => (
                <li key={campo.campo} className="rounded border border-slate-100 bg-slate-50 p-2 text-[11px] text-slate-600">
                  <span className="font-semibold text-slate-700">{campo.rotulo || campo.campo}</span>
                  <div className="mt-1 whitespace-pre-wrap"><span className="text-red-700">Antes:</span> {campo.valor_anterior || '—'}</div>
                  <div className="whitespace-pre-wrap"><span className="text-emerald-700">Depois:</span> {campo.valor_novo || '—'}</div>
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </div>
  );
}