import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Search, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import NotasDuplicadasResumo from '@/components/publicacoes/NotasDuplicadasResumo';
import NotasDuplicadasTabela from '@/components/publicacoes/NotasDuplicadasTabela';
import { listarLivroPublicacoesEscopo } from '@/services/publicacoesPainelService';
import { levantarNotasDuplicadas } from '@/utils/publicacoes/notasDuplicadas';
import { exportarNotasDuplicadasExcel, filtrarGrupos } from '@/utils/publicacoes/exportarNotasDuplicadasExcel';

export default function NotasDuplicadas() {
  const [termo, setTermo] = useState('');

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['notas-duplicadas-sistema'],
    queryFn: () => listarLivroPublicacoesEscopo({ purpose: 'CONTROL', incluirExcluidas: true }),
    staleTime: 60 * 1000,
  });

  const { grupos, resumo } = useMemo(() => {
    const publicacoes = levantarNotasDuplicadas(data?.publicacoesExOfficio || [], 'Publicação');
    const livro = levantarNotasDuplicadas(
      (data?.registrosLivro || []).map((registro) => ({ ...registro, tipo: registro.tipo_registro })),
      'Livro',
    );

    return {
      grupos: [...publicacoes.grupos, ...livro.grupos],
      resumo: {
        notasComNumero: publicacoes.resumo.notasComNumero + livro.resumo.notasComNumero,
        gruposDuplicados: publicacoes.resumo.gruposDuplicados + livro.resumo.gruposDuplicados,
        registrosEnvolvidos: publicacoes.resumo.registrosEnvolvidos + livro.resumo.registrosEnvolvidos,
        duplicatas: publicacoes.resumo.duplicatas + livro.resumo.duplicatas,
      },
    };
  }, [data]);

  const gruposFiltrados = useMemo(() => filtrarGrupos(grupos, termo), [grupos, termo]);

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-7xl px-4 py-8">
        <header className="mb-6 rounded-[28px] border border-slate-200 bg-white px-6 py-6 shadow-sm lg:px-8">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800">
            <ShieldAlert className="h-3.5 w-3.5" /> Auditoria de numeração
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[#173764]">Notas duplicadas</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
            Levantamento de todos os números de nota usados por mais de uma publicação. Registros da mesma família
            (coletiva ou vínculo de Apostila / Tornar sem Efeito) compartilham o número legitimamente e não aparecem aqui.
            Publicações excluídas logicamente não reservam o número.
          </p>
          {data?.meta?.hasGlobalScope === false && (
            <p className="mt-3 rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-600">
              Você está vendo apenas as publicações do seu escopo de acesso.
            </p>
          )}
        </header>

        <div className="mb-5">
          <NotasDuplicadasResumo resumo={resumo} />
        </div>

        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={termo}
              onChange={(evento) => setTermo(evento.target.value)}
              placeholder="Buscar por nota, militar, matrícula, tipo ou BG"
              className="pl-9"
            />
          </div>
          <Button
            onClick={() => exportarNotasDuplicadasExcel(gruposFiltrados)}
            disabled={!gruposFiltrados.length}
            className="bg-[#173764] hover:bg-[#12294a]"
          >
            <Download className="mr-2 h-4 w-4" /> Exportar Excel
          </Button>
        </div>

        {isLoading && (
          <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-16">
            <div className="h-8 w-8 animate-spin rounded-full border-4 border-slate-200 border-t-slate-700" />
          </div>
        )}

        {isError && (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error?.message || 'Não foi possível carregar as publicações.'}
          </div>
        )}

        {!isLoading && !isError && <NotasDuplicadasTabela grupos={gruposFiltrados} />}
      </div>
    </div>
  );
}