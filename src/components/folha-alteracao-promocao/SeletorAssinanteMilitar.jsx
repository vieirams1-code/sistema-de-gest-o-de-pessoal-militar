import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, ChevronsUpDown, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { fetchScopedMilitares } from '@/services/getScopedMilitaresClient';
import { carregarMilitaresComMatriculas } from '@/services/matriculaMilitarViewService';
import { abreviarPostoGraduacao } from '@/components/folha-alteracoes/postoGraduacao';

const LIMITE = 30;

export function montarPostoQuadro(militar = {}) {
  const posto = abreviarPostoGraduacao(militar?.posto_graduacao);
  const quadro = String(militar?.quadro || '').trim().toUpperCase();
  return [posto, quadro].filter(Boolean).join(' ');
}

export function formatarIdentificacaoAssinante(militar = {}) {
  const nome = String(militar?.nome_completo || militar?.nome_guerra || '').trim();
  return [nome, montarPostoQuadro(militar)].filter(Boolean).join(' – ');
}

export function resolverMatriculaAssinante(militar = {}) {
  return String(militar?.matricula_atual || militar?.matricula || '').trim();
}

export default function SeletorAssinanteMilitar({ militar, onSelecionar }) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState('');
  const [buscaAplicada, setBuscaAplicada] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setBuscaAplicada(busca.trim()), 350);
    return () => clearTimeout(timer);
  }, [busca]);

  const { data: militares = [], isLoading, isError } = useQuery({
    queryKey: ['fap-assinante-militares', buscaAplicada],
    queryFn: async () => {
      const { militares: lista } = await fetchScopedMilitares({
        search: buscaAplicada,
        statusCadastro: 'Ativo',
        limit: LIMITE,
        offset: 0,
        includeFoto: false,
      });
      return carregarMilitaresComMatriculas(lista || []);
    },
    enabled: aberto,
    staleTime: 2 * 60 * 1000,
    retry: 1,
    refetchOnWindowFocus: false,
  });

  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" className="w-full justify-between gap-2 font-normal">
          <span className="truncate text-left">
            {militar?.nome_completo ? formatarIdentificacaoAssinante(militar) : 'Selecionar militar assinante'}
          </span>
          <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-60" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[26rem] max-w-[calc(100vw-2rem)] p-0" align="start">
        <div className="flex items-center gap-2 border-b px-3 py-2">
          <Search className="h-4 w-4 shrink-0 text-slate-400" />
          <Input
            value={busca}
            onChange={(evento) => setBusca(evento.target.value)}
            placeholder="Buscar por nome ou matrícula"
            className="h-8 border-0 px-0 shadow-none focus-visible:ring-0"
          />
        </div>
        <div className="max-h-64 overflow-y-auto p-1">
          {isLoading && <p className="px-3 py-4 text-sm text-slate-500">Carregando militares...</p>}
          {isError && <p className="px-3 py-4 text-sm text-red-600">Não foi possível carregar os militares.</p>}
          {!isLoading && !isError && militares.length === 0 && (
            <p className="px-3 py-4 text-sm text-slate-500">Nenhum militar encontrado.</p>
          )}
          {militares.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelecionar(item);
                setAberto(false);
              }}
              className="flex w-full items-start gap-2 rounded-md px-2 py-2 text-left hover:bg-slate-100"
            >
              <Check className={`mt-0.5 h-4 w-4 shrink-0 ${militar?.id === item.id ? 'text-[#173764] opacity-100' : 'opacity-0'}`} />
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-slate-900">{formatarIdentificacaoAssinante(item)}</span>
                <span className="block truncate text-xs text-slate-500">
                  Matrícula {resolverMatriculaAssinante(item) || '—'}
                  {item.estrutura_nome ? ` • ${item.estrutura_nome}` : ''}
                </span>
              </span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}