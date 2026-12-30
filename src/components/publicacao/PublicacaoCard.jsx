import React, { useState } from 'react';
import NotaColetivaVinculos from '@/components/rp/coletiva/NotaColetivaVinculos';
import { obterProcedimentoEscopado } from '@/services/procedimentosEscopadoClient';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { ArrowLeft, ArrowRight, Calendar, Check, ChevronDown, ChevronUp, Copy, FileText, Pause, Pencil, RotateCcw, Save, Shield, Trash2, X, ExternalLink, Download } from 'lucide-react';
import { format } from 'date-fns';
import { getRPTipoLabel } from '@/components/rp/rpTiposConfig';
import { getLivroTextoPublicacaoRegistro } from '@/components/livro/livroService';
import {
  calcularStatusPublicacaoRegistro,
  STATUS_PUBLICACAO,
} from '@/components/publicacao/publicacaoStateMachine';

const statusColors = {
  'Aguardando Nota': 'bg-amber-100 text-amber-700 border-amber-200',
  'Aguardando Publicação': 'bg-blue-100 text-blue-700 border-blue-200',
  'Publicado': 'bg-emerald-100 text-emerald-700 border-emerald-200',
  'Inconsistente': 'bg-red-100 text-red-700 border-red-200',
};

function detectarOrigemTipo(registro) {
  if (registro.tipo && !registro.tipo_registro && !registro.medico && !registro.cid_10) return 'ex-officio';
  if (registro.medico || registro.cid_10) return 'atestado';
  return 'livro';
}

function getTipoDisplay(tipo) {
  if (tipo === 'Saída Férias') return 'Início';
  if (tipo === 'Interrupção de Férias') return 'Interrupção';
  if (tipo === 'Nova Saída / Retomada') return 'Continuação';
  if (tipo === 'Retorno Férias') return 'Término';
  return getRPTipoLabel(tipo);
}

function getTipoVisual(tipo) {
  const tipoBase = String(tipo || '').toLowerCase();

  if (tipoBase.includes('saída férias') || tipoBase.includes('inicio de férias') || tipoBase.includes('início de férias')) {
    return { icon: ArrowRight, label: 'Início de Férias', className: 'text-emerald-700 bg-emerald-50 border-emerald-200' };
  }
  if (tipoBase.includes('retorno férias') || tipoBase.includes('término de férias') || tipoBase.includes('termino de férias')) {
    return { icon: ArrowLeft, label: 'Término de Férias', className: 'text-amber-700 bg-amber-50 border-amber-200' };
  }
  if (tipoBase.includes('interrupção de férias') || tipoBase.includes('interrupcao de férias')) {
    return { icon: Pause, label: 'Interrupção de Férias', className: 'text-orange-700 bg-orange-50 border-orange-200' };
  }
  if (tipoBase.includes('nova saída') || tipoBase.includes('retomada') || tipoBase.includes('continuação')) {
    return { icon: ArrowRight, label: 'Continuação de Férias', className: 'text-sky-700 bg-sky-50 border-sky-200' };
  }
  return { icon: Shield, label: getTipoDisplay(tipo), className: 'text-slate-700 bg-slate-50 border-slate-200' };
}

function formatDate(value) {
  if (!value) return '-';
  try {
    if (String(value).includes('T')) return format(new Date(value), 'dd/MM/yyyy');
    return format(new Date(`${value}T00:00:00`), 'dd/MM/yyyy');
  } catch {
    return String(value);
  }
}


export default function PublicacaoCard({ registro, onUpdate, onDelete, onVerFamilia, canAccessAction = () => false, canAcessarProcedimentos = false, isAdmin = false, podeCorrigirPublicacoes = false, onCorrigir, onExcluirDuplicata, onRestaurar }) {
  const [isEditingBg, setIsEditingBg] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showTextoPublicacao, setShowTextoPublicacao] = useState(false);
  const [isTextoCopiado, setIsTextoCopiado] = useState(false);
  const [bgData, setBgData] = useState({
    nota_para_bg: registro.nota_para_bg || '',
    numero_bg: registro.numero_bg || '',
    data_bg: registro.data_bg || '',
  });

  const origemTipo = detectarOrigemTipo(registro);
  const isRegistroLivro = origemTipo === 'livro';
  const isDOEMS = registro.tipo_registro === 'Registro de Publicação DOEMS' || registro.tipo === 'Registro de Publicação DOEMS';
  const textoPublicacaoPersistido = registro.texto_publicacao || '';
  const canLoadTextoLivro = Boolean(isRegistroLivro && registro.id && !textoPublicacaoPersistido && registro.texto_publicacao_lazy_disponivel !== false);
  const currentStatus = registro.status_calculado || calcularStatusPublicacaoRegistro(registro);
  const tipoVisual = getTipoVisual(registro.tipo_registro || registro.tipo || '');
  const TipoIcon = tipoVisual.icon;
  const isPublicado = currentStatus === STATUS_PUBLICACAO.PUBLICADO;
  const podePublicarBg = canAccessAction('publicar_bg');
  const adminPodeEditarBgPublicado = isAdmin && podePublicarBg;
  const podeInformarBg = (adminPodeEditarBgPublicado || !isPublicado) && (
    currentStatus === STATUS_PUBLICACAO.AGUARDANDO_NOTA ||
    currentStatus === STATUS_PUBLICACAO.AGUARDANDO_PUBLICACAO ||
    (adminPodeEditarBgPublicado && currentStatus === STATUS_PUBLICACAO.PUBLICADO)
  );
  const podeExcluir = !isPublicado && canAccessAction('excluir_publicacoes');
  const { data: procedimentoVinculado } = useQuery({
    queryKey: ['procedimento-publicacao-referencia', registro.procedimento_id],
    queryFn: () => obterProcedimentoEscopado(registro.procedimento_id),
    enabled: Boolean(registro.procedimento_id && canAcessarProcedimentos),
    staleTime: 60_000,
    retry: false,
  });
  const referenciaProcedimento = procedimentoVinculado?.procedimento;
  const identificacaoProcedimento = referenciaProcedimento
    ? [referenciaProcedimento.tipo_procedimento, referenciaProcedimento.numero_procedimento || referenciaProcedimento.numero_portaria ? `nº ${referenciaProcedimento.numero_procedimento || referenciaProcedimento.numero_portaria}` : ''].filter(Boolean).join(' · ')
    : 'Procedimento administrativo';
  const {
    data: textoLivroLazy,
    isFetching: isTextoPublicacaoFetching,
    refetch: refetchTextoPublicacao,
  } = useQuery({
    queryKey: ['publicacoes', 'livro', 'texto-publicacao', registro.id],
    queryFn: () => getLivroTextoPublicacaoRegistro({ registroId: registro.id }),
    enabled: canLoadTextoLivro && showTextoPublicacao,
    staleTime: 5 * 60 * 1000,
  });
  const textoPublicacaoResolvido = textoPublicacaoPersistido || textoLivroLazy?.texto_publicacao || '';
  const textoPublicacaoDisplay = isTextoPublicacaoFetching && !textoPublicacaoResolvido
    ? 'Gerando texto...'
    : textoPublicacaoResolvido || 'Nenhum texto de publicação gerado para este registro.';

  const handleSaveBg = () => {
    onUpdate(registro.id, bgData, origemTipo);
    setIsEditingBg(false);
  };

  const handleCopyTextoPublicacao = async () => {
    let texto = textoPublicacaoResolvido;

    if (!texto && canLoadTextoLivro) {
      const resultado = await refetchTextoPublicacao();
      texto = resultado?.data?.texto_publicacao || '';
    }

    texto = texto || 'Nenhum texto de publicação gerado para este registro.';

    try {
      await navigator.clipboard.writeText(texto);
      setIsTextoCopiado(true);
      setTimeout(() => setIsTextoCopiado(false), 1800);
    } catch {
      const fallbackTextArea = document.createElement('textarea');
      fallbackTextArea.value = texto;
      fallbackTextArea.setAttribute('readonly', '');
      fallbackTextArea.style.position = 'absolute';
      fallbackTextArea.style.left = '-9999px';
      document.body.appendChild(fallbackTextArea);
      fallbackTextArea.select();
      document.execCommand('copy');
      document.body.removeChild(fallbackTextArea);
      setIsTextoCopiado(true);
      setTimeout(() => setIsTextoCopiado(false), 1800);
    }
  };

  return (
    <Card className="overflow-hidden rounded-2xl border border-slate-200 shadow-sm">
      <CardContent className="space-y-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-slate-900">{registro.militar_nome_institucional || registro.militar_nome || (registro.procedimento_id ? 'Publicação de procedimento' : 'Sem militar')}</h3>
            <p className="text-sm text-slate-500">{registro.procedimento_id ? 'Ato administrativo vinculado a um procedimento' : registro.coletiva ? 'Publicação única, conteúdo integral nas fichas vinculadas' : registro.militar_nome_guerra || 'Sem nome de guerra'}</p>
            <div className="flex flex-wrap items-center gap-2">
              <div className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-xs font-semibold ${tipoVisual.className}`}>
                <TipoIcon className="h-3.5 w-3.5" />
                <span>{tipoVisual.label}</span>
              </div>
              {isDOEMS && registro.subtipo_geral && (
                <Badge variant="outline" className="text-[10px] font-medium border-slate-300 text-slate-600 bg-slate-100">
                  {registro.subtipo_geral}
                </Badge>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {registro.marcador_apostilada && (
              <Badge className="border-indigo-200 bg-indigo-50 text-indigo-700">Apostilada</Badge>
            )}
            {registro.marcador_tornada_sem_efeito && (
              <Badge className="border-rose-200 bg-rose-50 text-rose-700">Tornada sem Efeito</Badge>
            )}
            {registro.texto_corrigido_manualmente && (
              <Badge className="border-indigo-200 bg-indigo-50 text-indigo-700">Texto corrigido manualmente</Badge>
            )}
            {registro.excluida_logicamente && (
              <Badge className="border-slate-300 bg-slate-100 text-slate-600">Excluída logicamente</Badge>
            )}
            <Badge className={statusColors[registro.status_calculado || currentStatus] || statusColors[currentStatus]}>
              {registro.status_calculado || currentStatus}
            </Badge>
          </div>
        </div>

        {registro.procedimento_id && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-2">
            <div className="flex items-center gap-2 text-xs font-medium text-indigo-900">
              <FileText className="h-4 w-4" />
              <span>Vinculada a: <span className="font-semibold">{identificacaoProcedimento}</span></span>
            </div>
            {canAcessarProcedimentos && (
              <Button asChild variant="outline" size="sm" className="h-8 border-indigo-200 bg-white text-indigo-700">
                <Link to={'/Procedimentos?procedimento_id=' + encodeURIComponent(registro.procedimento_id)}>
                  Ver procedimento <ExternalLink className="ml-1 h-3.5 w-3.5" />
                </Link>
              </Button>
            )}
          </div>
        )}
        <NotaColetivaVinculos registro={registro} />
        {registro.coletiva && canAccessAction('editar_publicacoes') && <Button asChild variant="outline" size="sm"><Link to={'/CadastrarRegistroRP?id=' + registro.id}>Editar nota coletiva</Link></Button>}
        {!isDOEMS && (
          <div className="grid gap-3 md:grid-cols-3">
            <div className="rounded-lg border bg-slate-50 p-3">
              <p className="text-xs font-semibold text-slate-500">Nota para BG</p>
              <p className="text-sm text-slate-800 whitespace-pre-wrap">{registro.nota_para_bg || '—'}</p>
            </div>
            <div className="rounded-lg border bg-slate-50 p-3">
              <p className="text-xs font-semibold text-slate-500">Número BG</p>
              <p className="text-sm text-slate-800">{registro.numero_bg || '—'}</p>
            </div>
            <div className="rounded-lg border bg-slate-50 p-3">
              <p className="text-xs font-semibold text-slate-500">Data BG</p>
              <p className="text-sm text-slate-800">{formatDate(registro.data_bg)}</p>
            </div>
          </div>
        )}

        {registro.doems_edicao_numero && (
          <div className="rounded-lg border border-indigo-100 bg-indigo-50 p-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
                {isDOEMS ? 'DOEMS' : 'Publicação externa'}
              </p>
              <div className="flex gap-2">
                {registro.doems_link && (
                  <a
                    href={registro.doems_link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center text-[10px] font-medium text-indigo-600 hover:underline"
                  >
                    <ExternalLink className="mr-1 h-3 w-3" />
                    Abrir link
                  </a>
                )}
                {registro.doems_arquivo && (
                  <a
                    href={registro.doems_arquivo}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center text-[10px] font-medium text-indigo-600 hover:underline"
                  >
                    <Download className="mr-1 h-3 w-3" />
                    Baixar anexo
                  </a>
                )}
              </div>
            </div>
            <p className="text-sm text-indigo-900 whitespace-pre-wrap">{registro.doems_edicao_numero}</p>
          </div>
        )}

        {isEditingBg && (
          <div className="grid gap-3 rounded-lg border bg-slate-50 p-4 md:grid-cols-3">
            <div className="md:col-span-3">
              <Label>Nota para BG</Label>
              <Input value={bgData.nota_para_bg} onChange={(e) => setBgData((v) => ({ ...v, nota_para_bg: e.target.value }))} />
            </div>
            <div>
              <Label>Número BG</Label>
              <Input value={bgData.numero_bg} onChange={(e) => setBgData((v) => ({ ...v, numero_bg: e.target.value }))} />
            </div>
            <div>
              <Label>Data BG</Label>
              <Input type="date" value={bgData.data_bg} onChange={(e) => setBgData((v) => ({ ...v, data_bg: e.target.value }))} />
            </div>
            <div className="flex items-end gap-2">
              <Button onClick={handleSaveBg}><Save className="mr-2 h-4 w-4" />Salvar</Button>
              <Button variant="outline" onClick={() => setIsEditingBg(false)}><X className="mr-2 h-4 w-4" />Cancelar</Button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {podeInformarBg && !isEditingBg && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsEditingBg(true)}
              disabled={!podePublicarBg}
              title={!podePublicarBg ? 'Ação negada: você não tem permissão para informar BG.' : ''}
            >
              <Calendar className="mr-2 h-4 w-4" /> Informar BG
            </Button>
          )}
          {onVerFamilia && (
            <Button variant="outline" size="sm" onClick={onVerFamilia}>
              <FileText className="mr-2 h-4 w-4" /> Família
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowTextoPublicacao((prev) => !prev)}
            disabled={isTextoPublicacaoFetching && !showTextoPublicacao}
          >
            {showTextoPublicacao ? <ChevronUp className="mr-2 h-4 w-4" /> : <ChevronDown className="mr-2 h-4 w-4" />}
            {showTextoPublicacao ? 'Recolher texto' : 'Expandir texto'}
          </Button>
          {podeCorrigirPublicacoes && origemTipo === 'ex-officio' && !registro.excluida_logicamente && onCorrigir && (
            <Button variant="outline" size="sm" onClick={() => onCorrigir(registro)}>
              <Pencil className="mr-2 h-4 w-4" /> Corrigir publicação
            </Button>
          )}
          {podeCorrigirPublicacoes && origemTipo === 'ex-officio' && registro.excluida_logicamente && onRestaurar && (
            <Button variant="outline" size="sm" onClick={() => onRestaurar(registro)}>
              <RotateCcw className="mr-2 h-4 w-4" /> Restaurar publicação
            </Button>
          )}
          {podeCorrigirPublicacoes && origemTipo === 'ex-officio' && !registro.excluida_logicamente && onExcluirDuplicata && (
            <Button variant="outline" size="sm" onClick={() => onExcluirDuplicata(registro)}>
              <Trash2 className="mr-2 h-4 w-4" /> Excluir duplicata
            </Button>
          )}
          {podeExcluir && (
            <Button variant="destructive" size="sm" onClick={() => setShowDeleteConfirm(true)}>
              <Trash2 className="mr-2 h-4 w-4" /> Excluir
            </Button>
          )}
        </div>

        {showTextoPublicacao && (
          <div className="rounded-lg border bg-slate-50 p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-500">
                {isDOEMS ? 'Texto publicado no DOEMS' : 'Texto para publicação'}
              </p>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs text-slate-600 hover:text-slate-900"
                onClick={handleCopyTextoPublicacao}
                disabled={isTextoPublicacaoFetching && !textoPublicacaoResolvido}
              >
                {isTextoCopiado ? (
                  <>
                    <Check className="mr-1 h-3.5 w-3.5" />
                    Texto copiado
                  </>
                ) : (
                  <>
                    <Copy className="mr-1 h-3.5 w-3.5" />
                    Copiar
                  </>
                )}
              </Button>
            </div>
            <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">
              {textoPublicacaoDisplay}
            </p>
          </div>
        )}

      </CardContent>

      <AlertDialog open={showDeleteConfirm} onOpenChange={setShowDeleteConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar exclusão</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação não poderá ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                onDelete(registro.id, origemTipo);
                setShowDeleteConfirm(false);
              }}
              className="bg-red-600 hover:bg-red-700"
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}