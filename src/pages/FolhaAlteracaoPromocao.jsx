import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Printer, Settings2, FileText, AlertTriangle } from 'lucide-react';
import { useCurrentUser } from '@/components/auth/useCurrentUser';
import { carregarDadosFolhaAlteracao } from '@/services/folhaAlteracaoPromocaoService';
import { resolverSemestrePadrao } from '@/utils/folhaAlteracaoPromocao/semestreFolhaAlteracao';
import FolhaAlteracaoPromocaoDocumento from '@/components/folha-alteracao-promocao/FolhaAlteracaoPromocaoDocumento';
import { imprimirFolhasAlteracao } from '@/services/folhaAlteracaoPromocaoImpressaoService';
import { useToast } from '@/components/ui/use-toast';
import ConfiguracaoAssinaturaFolhaModal from '@/components/folha-alteracao-promocao/ConfiguracaoAssinaturaFolhaModal';
import FiltrosFolhaAlteracao from '@/components/folha-alteracao-promocao/FiltrosFolhaAlteracao';
import ListaFolhasAlteracao from '@/components/folha-alteracao-promocao/ListaFolhasAlteracao';

const padrao = resolverSemestrePadrao();

function hojeISO() {
  const agora = new Date();
  const fuso = new Date(agora.getTime() - agora.getTimezoneOffset() * 60000);
  return fuso.toISOString().slice(0, 10);
}

function chaveArmazenamento(user) {
  return `sgp:folha-alteracao-promocao:assinatura:${user?.id || user?.email || 'anonimo'}`;
}

function carregarAssinatura(chave) {
  try {
    const bruto = localStorage.getItem(chave);
    if (bruto) return JSON.parse(bruto);
  } catch {
    // preferência local indisponível: usa o padrão
  }
  return {
    local: 'Campo Grande - MS',
    data: hojeISO(),
    militar_id: '',
    assinante: null,
    nome: '',
    posto: '',
    posto_quadro: '',
    quadro: '',
    matricula: '',
    funcao: '',
  };
}

export default function FolhaAlteracaoPromocao() {
  const { user } = useCurrentUser();
  const { toast } = useToast();
  const [semestre, setSemestre] = useState(padrao.semestre);
  const [ano, setAno] = useState(padrao.ano);
  const [publico, setPublico] = useState('sargentos');
  const [modo, setModo] = useState('todos');
  const [unidadesSelecionadas, setUnidadesSelecionadas] = useState([]);
  const [militarId, setMilitarId] = useState('');
  const [buscaMilitar, setBuscaMilitar] = useState('');
  const [selecionados, setSelecionados] = useState([]);
  const [folhaPreview, setFolhaPreview] = useState(null);
  const [modalAssinatura, setModalAssinatura] = useState(false);

  const chaveAssinatura = chaveArmazenamento(user);
  const [assinatura, setAssinatura] = useState(() => carregarAssinatura(chaveArmazenamento(user)));

  const dataEmissao = publico === 'oficiais' ? assinatura.data || hojeISO() : undefined;
  const { data, isLoading, isError } = useQuery({
    queryKey: ['folha-alteracao-promocao', publico, semestre, ano, dataEmissao],
    queryFn: () => carregarDadosFolhaAlteracao({ semestre, ano, publico, dataEmissao }),
    staleTime: 60 * 1000,
  });

  const periodo = data?.periodo;
  const folhas = data?.folhas || [];
  const unidades = data?.unidades || [];
  const anos = useMemo(() => {
    const atual = new Date().getFullYear();
    return Array.from({ length: 6 }, (_, indice) => atual + 1 - indice);
  }, []);

  const folhasFiltradas = useMemo(() => {
    if (modo === 'militar') {
      return militarId ? folhas.filter((folha) => folha.id === militarId) : [];
    }
    if (modo === 'unidades' && unidadesSelecionadas.length > 0) {
      return folhas.filter((folha) => (
        unidadesSelecionadas.includes(folha.unidade)
        || unidadesSelecionadas.includes(String(folha.militar?.estrutura_nome || '').trim())
      ));
    }
    return folhas;
  }, [folhas, modo, militarId, unidadesSelecionadas]);

  useEffect(() => {
    setSelecionados(folhasFiltradas.map((folha) => folha.id));
  }, [data, modo, militarId, unidadesSelecionadas]);

  const alternarUnidade = (unidade) => {
    setUnidadesSelecionadas((prev) => (
      prev.includes(unidade) ? prev.filter((item) => item !== unidade) : [...prev, unidade]
    ));
  };

  const alternarSelecionado = (id) => {
    setSelecionados((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const alternarTodos = () => {
    setSelecionados((prev) => (prev.length === folhasFiltradas.length ? [] : folhasFiltradas.map((folha) => folha.id)));
  };

  const salvarAssinatura = (valor) => {
    setAssinatura(valor);
    try {
      localStorage.setItem(chaveAssinatura, JSON.stringify(valor));
    } catch {
      // preferência local indisponível: mantém apenas em memória
    }
  };

  const imprimir = (lista) => {
    if (!lista.length || !periodo) return;
    const abriu = imprimirFolhasAlteracao({ folhas: lista, periodo, assinatura });
    if (!abriu) {
      toast({
        variant: 'destructive',
        title: 'A janela de impressão foi bloqueada',
        description: 'Permita a abertura de pop-ups para este site e clique em imprimir novamente.',
      });
      return;
    }
    setFolhaPreview(null);
  };

  const imprimirSelecionados = () => imprimir(folhasFiltradas.filter((folha) => selecionados.includes(folha.id)));

  return (
    <div className="min-h-screen bg-slate-50 p-4 lg:p-6">
      <div className="mx-auto w-full max-w-6xl space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold text-[#173764]">
              <FileText className="h-6 w-6" />
              Folha de Alteração para Fins de Promoção
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Alterações semestrais para envio à Diretoria de Pessoal.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={() => setModalAssinatura(true)}>
              <Settings2 className="h-4 w-4" />
              Assinatura
            </Button>
            <Button onClick={() => imprimir(folhasFiltradas)} disabled={!folhasFiltradas.length}>
              <Printer className="h-4 w-4" />
              Imprimir todos ({folhasFiltradas.length})
            </Button>
          </div>
        </div>

        {!assinatura.nome && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>Configure os dados do comandante em <strong>Assinatura</strong> para que o rodapé das folhas saia preenchido.</span>
          </div>
        )}

        <FiltrosFolhaAlteracao
          publico={publico}
          onPublico={(valor) => {
            setPublico(valor);
            setMilitarId('');
            setBuscaMilitar('');
            setUnidadesSelecionadas([]);
            setFolhaPreview(null);
          }}
          periodo={periodo || { prazoTexto: '—' }}
          semestre={semestre}
          ano={ano}
          anos={anos}
          onSemestre={setSemestre}
          onAno={setAno}
          modo={modo}
          onModo={(valor) => {
            setModo(valor);
            if (valor !== 'militar') setMilitarId('');
          }}
          unidades={unidades}
          unidadesSelecionadas={unidadesSelecionadas}
          onToggleUnidade={alternarUnidade}
          onLimparUnidades={() => setUnidadesSelecionadas([])}
          militares={folhas}
          militarId={militarId}
          onMilitar={setMilitarId}
          buscaMilitar={buscaMilitar}
          onBuscaMilitar={setBuscaMilitar}
        />

        {isLoading && (
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-12 text-center text-sm text-slate-500">
            Carregando folhas do período...
          </div>
        )}

        {isError && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-6 text-sm text-red-700">
            Não foi possível carregar as folhas deste período. Tente novamente.
          </div>
        )}

        {!isLoading && !isError && (
          <ListaFolhasAlteracao
            publico={publico}
            folhas={folhasFiltradas}
            selecionados={selecionados}
            onToggle={alternarSelecionado}
            onToggleTodos={alternarTodos}
            onVisualizar={setFolhaPreview}
            onImprimirSelecionados={imprimirSelecionados}
            onImprimirFolha={(folha) => imprimir([folha])}
          />
        )}
      </div>

      <Dialog open={Boolean(folhaPreview)} onOpenChange={(aberto) => !aberto && setFolhaPreview(null)}>
        <DialogContent className="max-w-[230mm]">
          <DialogHeader>
            <DialogTitle className="text-base">
              {folhaPreview?.identificacao}
            </DialogTitle>
          </DialogHeader>
          {folhaPreview?.pendencias?.length > 0 && (
            <div role="note" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <p className="font-semibold">Publicações para conferir</p>
              <ul className="mt-1 list-disc pl-4">
                {folhaPreview.pendencias.map((pendencia) => <li key={pendencia}>{pendencia}</li>)}
              </ul>
            </div>
          )}
          <div className="max-h-[70vh] overflow-y-auto bg-slate-100 p-4">
            <FolhaAlteracaoPromocaoDocumento
              folha={folhaPreview}
              periodo={periodo}
              assinatura={assinatura}
              className="mx-auto max-w-[210mm] border border-slate-300 px-[18mm] py-[15mm] shadow-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setFolhaPreview(null)}>Fechar</Button>
            <Button onClick={() => imprimir([folhaPreview])}>
              <Printer className="h-4 w-4" />
              Imprimir folha
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <ConfiguracaoAssinaturaFolhaModal
        open={modalAssinatura}
        onOpenChange={setModalAssinatura}
        valor={assinatura}
        onSalvar={salvarAssinatura}
      />


    </div>
  );
}
