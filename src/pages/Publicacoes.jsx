import React, { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { publicacaoProcedimentoSemMilitar } from '@/components/procedimentos/procedimentoPublicacao';
import { base44 } from '@/api/base44Client';
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { FileText, Search, Plus, Clock, CheckCircle, AlertCircle, ShieldAlert, BookOpenText , Sparkles, LayoutGrid, Inbox, Archive } from 'lucide-react';
import { restaurarPublicacaoCorrigida } from '@/services/correcaoPublicacaoClient';
import PublicacaoCard from '@/components/publicacao/PublicacaoCard';
import FamiliaPublicacaoPanel from '@/components/publicacao/FamiliaPublicacaoPanel';
import CorrecaoPublicacaoModal from '@/components/publicacao/CorrecaoPublicacaoModal';
import ExcluirDuplicataPublicacaoDialog from '@/components/publicacao/ExcluirDuplicataPublicacaoDialog';
import { createPageUrl } from '@/utils';
import { useCurrentUser } from '@/components/auth/useCurrentUser';
import { buildPublicacoesScopeKey, publicacoesQueryKeys } from '@/lib/publicacoesQueryKeys';
import AccessDenied from '@/components/auth/AccessDenied';
import { useUsuarioPodeAgirSobreMilitar } from '@/hooks/useUsuarioPodeAgirSobreMilitar';
import { atualizarEscopado, excluirEscopado } from '@/services/cudEscopadoClient';
import { ativarDescontoFeriasPublicado } from '@/services/ativarDescontoFeriasPublicadoClient';
import { cancelarDescontoFeriasPendente } from '@/services/cancelarDescontoFeriasPendenteClient';
import { ativarReversaoDescontoFeriasPublicado } from '@/services/ativarReversaoDescontoFeriasPublicadoClient';
import {
  atualizarEstadoAtestadoPelasPublicacoes,
  calcStatusPublicacao,
  getAtestadoIdsVinculados,
  reverterAtestadosPorExclusaoPublicacao,
} from '@/components/atestado/atestadoPublicacaoHelpers';
import { getLivroRegistrosContrato } from '@/components/livro/livroService';
import { calcularMetricasPublicacao, listarAtestadosPublicacaoEscopo, listarPublicacoesExOfficioEscopo } from '@/services/publicacoesPainelService';
import { fetchScopedPublicacoesBundle } from '@/services/getScopedPublicacoesBundleClient';
import { reconciliarCadeiaFerias } from '@/components/ferias/reconciliacaoCadeiaFerias';
import { RP_TIPO_LABELS } from '@/components/rp/rpTiposConfig';
import { calcularFoiApostilada } from '@/components/publicacao/apostilaUtils';
import {
  anexarEventoAuditoriaPublicacao,
  calcularStatusPersistidoPublicacao,
  calcularStatusPublicacaoRegistro,
  criarEventoAuditoriaPublicacao,
  EVENTO_AUDITORIA_PUBLICACAO,
  extrairSnapshotPublicacao,
  normalizarStatusPublicacao,
  obterStatusCanonicoPublicacao,
  STATUS_PUBLICACAO,
  statusPersistidoDivergenteComBg,
  temDadosCompletosBg,
  validarPayloadPublicacao,
} from '@/components/publicacao/publicacaoStateMachine';
import { TEMPLATE_EDIT_MODE, TEMPLATE_SOURCE_OF_TRUTH } from '@/constants/templateGovernance';

// GOVERNANÇA TEMPLATE:
// source_of_truth = persistido
// edit_mode = imutavel
const PUBLICACOES_TEMPLATE_GOVERNANCA = {
  source_of_truth: TEMPLATE_SOURCE_OF_TRUTH.PERSISTIDO,
  edit_mode: TEMPLATE_EDIT_MODE.IMUTAVEL,
};

const TIPOS_FERIAS = ['Saída Férias', 'Interrupção de Férias', 'Nova Saída / Retomada', 'Retorno Férias'];
const ABAS_ORIGEM = [
  { key: 'all', label: 'Todos' },
  { key: 'ex-officio', label: 'Publicações' },
  { key: 'livro', label: 'Livro' },
  { key: 'atestado', label: 'Atestados' },
];
const STATUS_CANONICOS_PUBLICACAO = [
  STATUS_PUBLICACAO.AGUARDANDO_NOTA,
  STATUS_PUBLICACAO.AGUARDANDO_PUBLICACAO,
  STATUS_PUBLICACAO.PUBLICADO,
];

function normalizarOrigemTipoRegistro(tipo) {
  const valor = String(tipo || '').trim().toLowerCase().replace(/_/g, '-');
  if (!valor) return 'ex-officio';
  if (['livro', 'registro-livro', 'registrolivro'].includes(valor)) return 'livro';
  if (['atestado', 'atestados'].includes(valor)) return 'atestado';
  if (['ex-officio', 'exofficio'].includes(valor)) return 'ex-officio';
  return valor;
}

function detectarOrigemTipo(registro) {
  if (registro.origem_tipo) return normalizarOrigemTipoRegistro(registro.origem_tipo);
  if (registro.tipo && !registro.tipo_registro && !registro.medico && !registro.cid_10) return 'ex-officio';
  if (registro.medico || registro.cid_10) return 'atestado';
  return 'livro';
}

function mapTipoCodigoParaTipoRegistro(tipoCodigo, fallbackLabel = '') {
  return RP_TIPO_LABELS[tipoCodigo] || RP_TIPO_LABELS[fallbackLabel] || fallbackLabel;
}

function getTipoDisplay(tipo) {
  if (tipo === 'Saída Férias') return 'Início';
  if (tipo === 'Interrupção de Férias') return 'Interrupção';
  if (tipo === 'Nova Saída / Retomada') return 'Continuação';
  if (tipo === 'Retorno Férias') return 'Término';
  return tipo;
}

function mapStatusContratoParaControle(statusCodigo) {
  if (statusCodigo === 'gerada') return 'Publicado';
  if (statusCodigo === 'aguardando_publicacao') return 'Aguardando Publicação';
  if (statusCodigo === 'aguardando_nota') return 'Aguardando Nota';
  if (statusCodigo === 'inconsistente') return 'Inconsistente';
  return 'Aguardando Nota';
}

function getGrupoDisplay(registro) {
  const tipoBase = registro.tipo_registro || registro.tipo || '';
  if (TIPOS_FERIAS.includes(tipoBase)) return 'Férias';
  if (registro.medico || registro.cid_10) return 'Atestado';
  return '';
}

function abreviarPostoGraduacao(valor) {
  const mapa = { Coronel: 'CEL', 'Tenente Coronel': 'TC', Major: 'MAJ', Capitão: 'CAP', '1º Tenente': '1º TEN', '2º Tenente': '2º TEN', Aspirante: 'ASP', Subtenente: 'ST', '1º Sargento': '1º SGT', '2º Sargento': '2º SGT', '3º Sargento': '3º SGT', Cabo: 'CB', Soldado: 'SD' };
  return mapa[valor] || valor || '';
}

function montarNomeInstitucional({ postoGraduacao, quadro, nomeExibicao }) {
  return [postoGraduacao, quadro, nomeExibicao].filter(Boolean).join(' ').trim();
}

function pickPrimeiroValor(...valores) {
  for (const valor of valores) {
    if (valor === null || valor === undefined) continue;
    const texto = String(valor).trim();
    if (texto) return texto;
  }
  return '';
}

function extrairMatriculasHistoricasTexto(registro = {}, origemTipo = '') {
  const lista = [];
  if (origemTipo === 'livro') {
    const historicoContrato = registro?.militar?.matriculas_historico;
    if (Array.isArray(historicoContrato)) {
      historicoContrato.forEach((item) => {
        const valor = String(item?.matricula_formatada || item?.matricula || '').trim();
        if (valor) lista.push(valor);
      });
    }
  }

  const historicosRegistro = registro?.militar_matriculas_historico;
  if (Array.isArray(historicosRegistro)) {
    historicosRegistro.forEach((item) => {
      const valor = String(item?.matricula_formatada || item?.matricula || item || '').trim();
      if (valor) lista.push(valor);
    });
  }

  const legado = String(registro?.militar_matricula_legado || '').trim();
  if (legado) lista.push(legado);

  const registroCongelado = String(registro?.militar_matricula || '').trim();
  if (registroCongelado) lista.push(registroCongelado);

  const atualDerivada = String(registro?.militar_matricula_atual || registro?.militar?.matricula_atual || registro?.militar?.matricula || '').trim();
  if (atualDerivada) lista.push(atualDerivada);

  return [...new Set(lista)].join(' ');
}

function normalizarRegistro(registro) {
  const origemTipo = detectarOrigemTipo(registro);
  const numeroBgRegistro = origemTipo === 'livro' ? (registro?.publicacao?.numero_bg || registro.numero_bg || '') : (registro.numero_bg || '');
  const dataBgRegistro = origemTipo === 'livro' ? (registro?.publicacao?.data_bg || registro.data_bg || '') : (registro.data_bg || '');
  const notaBgRegistro = origemTipo === 'livro' ? (registro?.publicacao?.nota_para_bg || registro.nota_para_bg || '') : (registro.nota_para_bg || '');
  const militarContrato = registro?.militar || {};
  const militarNomeCompleto = origemTipo === 'livro'
    ? pickPrimeiroValor(
      militarContrato?.nome_completo,
      registro?.militar_nome_completo,
      registro?.militar_nome_institucional,
      registro?.militar_nome,
      militarContrato?.nome,
      registro?.nome,
    )
    : pickPrimeiroValor(
      registro?.militar_nome_completo,
      registro?.militar_nome_institucional,
      registro?.militar_nome,
      registro?.nome,
    );

  const militarNomeGuerra = origemTipo === 'livro'
    ? pickPrimeiroValor(
      militarContrato?.nome_guerra,
      registro?.militar_nome_guerra,
      registro?.nome_guerra,
      registro?.militar?.nome_guerra,
    )
    : pickPrimeiroValor(
      registro?.militar_nome_guerra,
      registro?.nome_guerra,
    );

  const postoGraduacao = abreviarPostoGraduacao(
    origemTipo === 'livro'
      ? (militarContrato?.posto_graduacao || militarContrato?.posto || militarContrato?.graduacao || '')
      : (registro?.militar_posto_graduacao || registro?.posto_graduacao || registro?.posto || registro?.graduacao || '')
  );

  const quadro = pickPrimeiroValor(
    origemTipo === 'livro' ? militarContrato?.quadro : registro?.militar_quadro,
    registro?.militar_quadro,
    registro?.quadro,
  );
  const tipoRegistroLivro = mapTipoCodigoParaTipoRegistro(registro.tipo_codigo, registro.tipo_label);
  const tipoBase = origemTipo === 'livro' ? (tipoRegistroLivro || registro.tipo_label || registro.tipo || '') : (registro.tipo_registro || registro.tipo || '');
  const tipoDisplay = getTipoDisplay(tipoBase);
  const grupoDisplay = getGrupoDisplay({ ...registro, tipo_registro: tipoBase });

  const statusOrigem =
    normalizarStatusPublicacao(registro.status_calculado) ||
    calcularStatusPublicacaoRegistro({
      ...registro,
      numero_bg: numeroBgRegistro,
      data_bg: dataBgRegistro,
      nota_para_bg: notaBgRegistro,
    }) ||
    (origemTipo === 'livro' ? mapStatusContratoParaControle(registro.status_codigo) : calcularStatusPublicacaoRegistro(registro));
  const statusCanonico = obterStatusCanonicoPublicacao({ ...registro, status_calculado: statusOrigem });
  const matriculaRegistroHistorica = pickPrimeiroValor(
    registro?.militar_matricula,
    registro?.militar_matricula_legado,
  );

  const matriculaAtualDerivada = origemTipo === 'livro'
    ? pickPrimeiroValor(
      registro?.militar?.matricula_atual,
      registro?.militar?.matricula,
      registro?.militar_matricula_atual,
      matriculaRegistroHistorica,
    )
    : pickPrimeiroValor(
      registro?.militar_matricula_atual,
      registro?.militar?.matricula_atual,
      registro?.militar?.matricula,
      matriculaRegistroHistorica,
    );

  return {
    ...registro,
    origem_tipo: origemTipo,
    status_calculado: statusOrigem,
    status_canonico: statusCanonico,
    tipo_display: tipoDisplay,
    grupo_display: grupoDisplay,
    tipo_composto_display: grupoDisplay ? `${grupoDisplay} • ${tipoDisplay}` : tipoDisplay,
    tipo: origemTipo === 'livro' ? (registro.tipo_label || registro.tipo) : registro.tipo,
    tipo_registro: origemTipo === 'livro' ? tipoBase : registro.tipo_registro,
    militar_nome: militarNomeCompleto,
    militar_nome_completo: militarNomeCompleto,
    militar_nome_guerra: militarNomeGuerra,
    militar_posto_graduacao: postoGraduacao,
    militar_quadro: quadro,
    militar_nome_institucional: montarNomeInstitucional({ postoGraduacao, quadro, nomeExibicao: militarNomeCompleto }),
    militar_matricula: matriculaAtualDerivada || matriculaRegistroHistorica,
    militar_matricula_atual: matriculaAtualDerivada,
    militar_matricula_registro: matriculaRegistroHistorica,
    militar_matriculas_busca: extrairMatriculasHistoricasTexto(registro, origemTipo),
    militar_id: origemTipo === 'livro' ? (registro?.militar?.id || registro?.militar_id) : registro.militar_id,
    created_date: origemTipo === 'livro' ? (registro?.detalhes?.criado_em_iso || registro.created_date) : registro.created_date,
    data_registro: origemTipo === 'livro' ? (registro.data_inicio_iso || registro.data_registro) : registro.data_registro,
    ferias_id: origemTipo === 'livro' ? (registro.ferias_id || registro?.vinculos?.ferias?.id) : registro.ferias_id,
    periodo_aquisitivo_id: origemTipo === 'livro' ? (registro.periodo_aquisitivo_id || registro?.vinculos?.periodo?.id) : registro.periodo_aquisitivo_id,
    nota_para_bg: notaBgRegistro,
    numero_bg: numeroBgRegistro,
    data_bg: dataBgRegistro,
    detalhes_contrato: origemTipo === 'livro' ? (registro?.detalhes || null) : registro.detalhes_contrato,
    vinculos_contrato: origemTipo === 'livro' ? (registro?.vinculos || null) : registro.vinculos_contrato,
    publicacao_contrato: origemTipo === 'livro' ? (registro?.publicacao || null) : registro.publicacao_contrato,
    inconsistencia_contrato: origemTipo === 'livro' ? (registro?.inconsistencia || null) : registro.inconsistencia_contrato,
    cadeia_eventos_contrato: origemTipo === 'livro' ? (registro?.cadeia_eventos || []) : (registro.cadeia_eventos_contrato || []),
  };
}



function enriquecerMarcadoresFamilia(registros = []) {
  return registros.map((registro) => {
    const apostilas = registros.filter((r) => r.publicacao_referencia_id === registro.id && r.tipo === 'Apostila');
    const tsesPorApostila = apostilas.map((ap) => ({
      apostila: ap,
      tse: ap.tornada_sem_efeito_por_id
        ? registros.find((r) => r.id === ap.tornada_sem_efeito_por_id)
        : registros.find((r) => r.publicacao_referencia_id === ap.id && r.tipo === 'Tornar sem Efeito') || null,
    }));

    const foiApostilada = calcularFoiApostilada({
      raiz: registro,
      apostilas,
      tsesPorApostila,
    });

    const tseVinculada = registro.tornada_sem_efeito_por_id
      ? registros.find((r) => r.id === registro.tornada_sem_efeito_por_id)
      : registros.find((r) => r.publicacao_referencia_id === registro.id && r.tipo === 'Tornar sem Efeito');

    return {
      ...registro,
      marcador_apostilada: Boolean(foiApostilada),
      marcador_tornada_sem_efeito: Boolean(registro.tornada_sem_efeito_por_id || tseVinculada),
    };
  });
}

function montarPayloadAtualizacao(registroAtual, dataParcial, tipo, opcoes = {}) {
  const houveAlteracaoCamposPublicacao = ['nota_para_bg', 'numero_bg', 'data_bg'].some((campo) => Object.prototype.hasOwnProperty.call(dataParcial || {}, campo));
  if (!houveAlteracaoCamposPublicacao) return dataParcial || {};
  const registroDestino = { ...(registroAtual || {}), ...(dataParcial || {}) };
  const statusCalculado = calcularStatusPersistidoPublicacao(registroDestino);
  const validacao = validarPayloadPublicacao({
    registroAtual,
    registroDestino,
    permitirReversaoPublicado: !!opcoes?.permitirReversaoPublicado,
  });
  if (!validacao.valido) {
    throw new Error(validacao.motivo || 'Transição de status inválida para publicação.');
  }
  if (tipo === 'atestado') return { ...(dataParcial || {}), status_publicacao: statusCalculado };
  return { ...(dataParcial || {}), status: statusCalculado };
}

async function sincronizarStatusPublicacoesComBgCompleto(publicacoes = []) {
  const divergentes = (Array.isArray(publicacoes) ? publicacoes : [])
    .filter((publicacao) => statusPersistidoDivergenteComBg(publicacao));

  if (!divergentes.length) return 0;

  const resultados = await Promise.allSettled(
    divergentes.map((publicacao) => atualizarEscopado('PublicacaoExOfficio', publicacao.id, {
      status: STATUS_PUBLICACAO.PUBLICADO,
    })),
  );

  return resultados.filter((resultado) => resultado.status === 'fulfilled').length;
}

function isFeriasOperacional(registro) {
  return detectarOrigemTipo(registro) === 'livro' && !!(registro.ferias_id || registro?.vinculos?.ferias?.id) && (
    TIPOS_FERIAS.includes(registro.tipo_registro) || ['saida_ferias', 'interrupcao_de_ferias', 'nova_saida_retomada', 'retorno_ferias'].includes(registro.tipo_codigo)
  );
}



const publicacaoExOfficioScopedReader = {
  async filter(filtro = {}) {
    const militarId = String(filtro?.militar_id || '').trim();
    const publicacaoId = String(filtro?.id || '').trim();
    const bundle = await fetchScopedPublicacoesBundle({
      purpose: 'CONTROL',
      ...(militarId ? { militarId } : {}),
      ...(publicacaoId ? { publicacaoId } : {}),
    });
    return bundle?.publicacoesExOfficio || [];
  },
};

function mapearEntityNamePublicacao(tipo) {
  if (tipo === 'atestado') return 'Atestado';
  if (tipo === 'livro') return 'RegistroLivro';
  return 'PublicacaoExOfficio';
}

function campoStatusPorTipo(tipo) {
  return tipo === 'atestado' ? 'status_publicacao' : 'status';
}

function containsTerm(valor, termo) {
  if (!termo) return true;
  if (valor === null || valor === undefined) return false;
  return String(valor).toLowerCase().includes(termo);
}

export default function Publicacoes() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const publicacaoEmFocoId = searchParams.get('publicacao_id');
  const [abaOrigemAtiva, setAbaOrigemAtiva] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [exibirPublicados, setExibirPublicados] = useState(false);
  const [exibirExcluidas, setExibirExcluidas] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [familiaPanel, setFamiliaPanel] = useState({ open: false, registro: null });
  const [correcaoPanel, setCorrecaoPanel] = useState({ open: false, registro: null });
  const [duplicataPanel, setDuplicataPanel] = useState({ open: false, registro: null });
  const {
    user,
    isAdmin,
    podeCorrigirPublicacoes,
    hasGlobalScope,
    modoAcesso,
    userEmail,
    linkedMilitarId,
    subgrupamentoId,
    subgrupamentoTipo,
    unidadesFilhas,
    resolvedAccessContext,
    canAccessModule,
    canAccessAction,
    getMilitarScopeFilters,
    isAccessResolved,
    isLoading: loadingUser,
  } = useCurrentUser();
  const { validar: validarEscopoMilitar } = useUsuarioPodeAgirSobreMilitar();
  const hasPublicacoesAccess = canAccessModule('controle_publicacoes') && canAccessAction('visualizar_controle_publicacoes');
  // Permissão estrita: criar publicação depende somente da ação de criação.
  // editar_publicacoes e admin_mode não podem conceder criação por efeito colateral.
  const canCriarPublicacoes = canAccessAction('adicionar_publicacoes');
  const publicacoesScopeKey = useMemo(() => buildPublicacoesScopeKey({
    isAdmin,
    modoAcesso,
    effectiveEmail: resolvedAccessContext?.effectiveEmail || userEmail || user?.email,
    linkedMilitarId,
    subgrupamentoId,
    subgrupamentoTipo,
    unidadesFilhas,
  }), [isAdmin, modoAcesso, resolvedAccessContext?.effectiveEmail, userEmail, user?.email, linkedMilitarId, subgrupamentoId, subgrupamentoTipo, unidadesFilhas]);
  const registrosLivroQueryKey = publicacoesQueryKeys.registrosLivro(publicacoesScopeKey);
  const publicacoesExOfficioQueryKey = publicacoesQueryKeys.exOfficio(publicacoesScopeKey);
  const atestadosPublicacaoQueryKey = publicacoesQueryKeys.atestados(publicacoesScopeKey);
  const rpListaQueryKey = publicacoesQueryKeys.rpLista(publicacoesScopeKey);

  const { data: contratoLivro, isLoading: loadingLivro } = useQuery({
    queryKey: registrosLivroQueryKey,
    queryFn: () => getLivroRegistrosContrato(),
    enabled: isAccessResolved && hasPublicacoesAccess,
  });

  const { data: publicacoesExOfficio = [], isLoading: loadingExOfficio } = useQuery({
    queryKey: [...publicacoesExOfficioQueryKey, { incluirExcluidas: exibirExcluidas }],
    queryFn: async () => {
      const publicacoes = await listarPublicacoesExOfficioEscopo({ purpose: 'CONTROL', incluirExcluidas: exibirExcluidas });
      const sincronizadas = await sincronizarStatusPublicacoesComBgCompleto(publicacoes);
      if (sincronizadas > 0) {
        queryClient.invalidateQueries({ queryKey: rpListaQueryKey, exact: true });
        return listarPublicacoesExOfficioEscopo({ purpose: 'CONTROL' });
      }
      return publicacoes;
    },
    enabled: isAccessResolved && hasPublicacoesAccess,
  });

  const { data: atestados = [], isLoading: loadingAtestados } = useQuery({
    queryKey: atestadosPublicacaoQueryKey,
    queryFn: () => listarAtestadosPublicacaoEscopo({ isAdmin, hasGlobalScope, getMilitarScopeFilters }),
    enabled: isAccessResolved && hasPublicacoesAccess,
  });

  const isLoading = loadingLivro || loadingExOfficio || loadingAtestados;
  const registrosLivro = useMemo(() => contratoLivro?.registros_livro || [], [contratoLivro]);
  const todosRegistros = useMemo(() => {
    const normalizados = [...registrosLivro, ...publicacoesExOfficio, ...atestados]
      .filter((registro) => exibirExcluidas || registro?.excluida_logicamente !== true)
      .map(normalizarRegistro)
      .sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
    return enriquecerMarcadoresFamilia(normalizados);
  }, [registrosLivro, publicacoesExOfficio, atestados, exibirExcluidas]);

  const refrescarDadosPublicacoes = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: registrosLivroQueryKey, exact: true }),
      queryClient.invalidateQueries({ queryKey: publicacoesExOfficioQueryKey }),
      queryClient.invalidateQueries({ queryKey: atestadosPublicacaoQueryKey, exact: true }),
      queryClient.invalidateQueries({ queryKey: rpListaQueryKey, exact: true }),
      queryClient.invalidateQueries({ queryKey: ['atestados'] }),
      queryClient.invalidateQueries({ queryKey: ['ferias'] }),
      queryClient.invalidateQueries({ queryKey: ['cards'] }),
    ]);
  };

  const updateMutation = useMutation({
    mutationFn: async ({ id, data, tipo, permitirReversaoPublicado = false }) => {
      const registroAtual = todosRegistros.find((item) => item.id === id);
      const payloadFinal = montarPayloadAtualizacao(registroAtual, data, tipo, { permitirReversaoPublicado });
      const origemTipo = normalizarOrigemTipoRegistro(tipo);
      const campoStatus = campoStatusPorTipo(origemTipo);
      const statusAntes = normalizarStatusPublicacao(registroAtual?.status_calculado || registroAtual?.status_publicacao || registroAtual?.status) || calcularStatusPublicacaoRegistro(registroAtual || {});
      const registroDestino = { ...(registroAtual || {}), ...payloadFinal };
      const statusDepois = normalizarStatusPublicacao(registroDestino.status_calculado || registroDestino.status_publicacao || registroDestino.status) || calcularStatusPublicacaoRegistro(registroDestino);

      const eventoAuditoria = criarEventoAuditoriaPublicacao({
        registro: { ...(registroAtual || {}), id, origem_tipo: origemTipo },
        evento: EVENTO_AUDITORIA_PUBLICACAO.INFORMAR_BG,
        usuario: user,
        resumo: statusAntes !== statusDepois
          ? `BG informado/atualizado com mudança de status: ${statusAntes} → ${statusDepois}.`
          : 'BG informado/atualizado sem mudança de status.',
        estadoAnterior: statusAntes,
        estadoNovo: statusDepois,
        antes: extrairSnapshotPublicacao(registroAtual || {}),
        depois: extrairSnapshotPublicacao(registroDestino),
        metadata: {
          edicao_manual_bg: true,
          permitir_reversao_publicado: !!permitirReversaoPublicado,
        },
      });

      const payloadComAuditoria = {
        ...payloadFinal,
        [campoStatus]: statusDepois,
        historico_publicacao: anexarEventoAuditoriaPublicacao(registroAtual || {}, eventoAuditoria),
      };

      if (origemTipo === 'livro') {
        await atualizarEscopado('RegistroLivro', id, payloadComAuditoria);
        if (isFeriasOperacional(registroAtual)) {
          await reconciliarCadeiaFerias({
            feriasId: registroAtual.ferias_id,
            supportPurpose: 'PUBLICACOES',
          });
        }
        return null;
      }

      if (origemTipo === 'atestado') {
        return atualizarEscopado('Atestado', id, payloadComAuditoria);
      }

      const resultadoPublicacao = await atualizarEscopado('PublicacaoExOfficio', id, payloadComAuditoria);

      // Fase 2 — ativação do Desconto em Férias: quando a publicação interna
      // "Dispensa com Desconto em Férias" possui dados completos de BG
      // (numero_bg + data_bg), aplica o abatimento no período aquisitivo.
      // Não depende do campo status persistido (que pode divergir do calculado).
      // Idempotência e demais validações ficam no backend.
      if (
        registroAtual?.tipo === 'Dispensa com Desconto em Férias' &&
        temDadosCompletosBg(registroDestino)
      ) {
        await ativarDescontoFeriasPublicado(id);
      }

      if (
        registroAtual?.tipo === 'Tornar sem Efeito' &&
        temDadosCompletosBg(registroDestino)
      ) {
        await ativarReversaoDescontoFeriasPublicado(id);
      }

      return resultadoPublicacao;
    },
    onSuccess: async () => {
      await Promise.all([
        refrescarDadosPublicacoes(),
        queryClient.invalidateQueries({ queryKey: ['procedimento-administrativo'] }),
        queryClient.invalidateQueries({ queryKey: ['periodos-aquisitivos'] }),
        queryClient.invalidateQueries({ queryKey: ['periodos-militar-modal'] }),
        queryClient.invalidateQueries({ queryKey: ['descontos-ferias-lista'] }),
        queryClient.invalidateQueries({ queryKey: ['ferias'] }),
      ]);
    },
    onError: (error) => {
      alert(error?.message || 'Falha ao atualizar publicação.');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async ({ id, tipo, registro }) => {
      if (tipo === 'atestado') return;

      const origemTipo = normalizarOrigemTipoRegistro(tipo);

      if (origemTipo === 'ex-officio' && registro?.tipo === 'Dispensa com Desconto em Férias') {
        await cancelarDescontoFeriasPendente(id);
      }

      const statusAtual = normalizarStatusPublicacao(registro?.status_calculado || registro?.status_publicacao || registro?.status) || calcularStatusPublicacaoRegistro(registro || {});
      const eventoExclusao = criarEventoAuditoriaPublicacao({
        registro: { ...(registro || {}), id, origem_tipo: origemTipo },
        evento: EVENTO_AUDITORIA_PUBLICACAO.EXCLUSAO,
        usuario: user,
        resumo: 'Publicação excluída do fluxo operacional.',
        estadoAnterior: statusAtual,
        estadoNovo: null,
        antes: extrairSnapshotPublicacao(registro || {}),
        depois: null,
      });

      await atualizarEscopado(mapearEntityNamePublicacao(origemTipo), id, {
        historico_publicacao: anexarEventoAuditoriaPublicacao(registro || {}, eventoExclusao),
      });

      if (tipo === 'ex-officio') {
        const isApostila = registro.tipo === 'Apostila';
        const isTSE = registro.tipo === 'Tornar sem Efeito';
        if (isApostila || isTSE) {
          const refId = registro.publicacao_referencia_id;
          const origemTipoHint = registro.publicacao_referencia_origem_tipo || null;
          if (refId) {
            const entityNameOriginal = origemTipoHint === 'atestado' ? 'Atestado' : origemTipoHint === 'livro' ? 'RegistroLivro' : 'PublicacaoExOfficio';
            let original = null;
            if (origemTipoHint === 'atestado') {
              [original] = await base44.entities.Atestado.filter({ id: refId });
            } else {
              const bundleReferencia = await fetchScopedPublicacoesBundle({
                purpose: 'CONTROL',
                ...(origemTipoHint === 'livro' ? { registroLivroId: refId } : { publicacaoId: refId }),
              });
              original = origemTipoHint === 'livro'
                ? bundleReferencia?.registrosLivro?.[0]
                : bundleReferencia?.publicacoesExOfficio?.[0];
            }
            if (original) {
              const payload = { ...(origemTipoHint === 'atestado' ? {} : { status: calcStatusPublicacao(original) }) };
              if (isApostila) { payload.apostilada_por_id = null; payload.foi_apostilada = false; }
              if (isTSE) { payload.tornada_sem_efeito_por_id = null; payload.foi_tornada_sem_efeito = false; }
              if (origemTipoHint === 'atestado') payload.status_publicacao = calcStatusPublicacao(original);
              await atualizarEscopado(entityNameOriginal, refId, payload);
            }
          }

          if (isTSE && refId && (!origemTipoHint || origemTipoHint === 'ex-officio')) {
            const [publicacaoReferencia] = await publicacaoExOfficioScopedReader.filter({ id: refId });
            for (const atestadoId of getAtestadoIdsVinculados(publicacaoReferencia)) {
              await atualizarEstadoAtestadoPelasPublicacoes(atestadoId, base44.entities.Atestado, publicacaoExOfficioScopedReader, atualizarEscopado);
            }
          }
        }

        await reverterAtestadosPorExclusaoPublicacao(registro, base44.entities.Atestado, publicacaoExOfficioScopedReader, atualizarEscopado);
        return excluirEscopado('PublicacaoExOfficio', id);
      }

      if (tipo === 'livro') {
        if (isFeriasOperacional(registro)) throw new Error('Esta publicação está vinculada a uma cadeia de férias e não pode ser excluída isoladamente. Use as ações administrativas da cadeia.');
        return excluirEscopado('RegistroLivro', id);
      }
    },
    onSuccess: async () => {
      await Promise.all([
        refrescarDadosPublicacoes(),
        queryClient.invalidateQueries({ queryKey: ['procedimento-administrativo'] }),
        queryClient.invalidateQueries({ queryKey: ['periodos-aquisitivos'] }),
        queryClient.invalidateQueries({ queryKey: ['descontos-ferias-lista'] }),
        queryClient.invalidateQueries({ queryKey: ['ferias'] }),
      ]);
    },
    onError: (error) => alert(error?.message || 'Erro ao excluir registro.'),
  });

  const registrosDaAbaAtiva = useMemo(() => {
    if (publicacaoEmFocoId) return todosRegistros.filter((registro) => String(registro.id) === publicacaoEmFocoId);
    if (abaOrigemAtiva === 'all') return todosRegistros;
    const abaNormalizada = normalizarOrigemTipoRegistro(abaOrigemAtiva);
    return todosRegistros.filter((registro) => normalizarOrigemTipoRegistro(registro.origem_tipo) === abaNormalizada);
  }, [todosRegistros, abaOrigemAtiva, publicacaoEmFocoId]);

  const filteredRegistros = useMemo(() => registrosDaAbaAtiva.filter((r) => {
    if (publicacaoEmFocoId) return true; // Link direto ignora filtros e inclui notas já publicadas.
    const statusCanonico = obterStatusCanonicoPublicacao(r);
    const statusNormalizado = normalizarStatusPublicacao(r.status_calculado) || statusCanonico;
    const statusFiltroNormalizado = statusFilter === 'all' || statusFilter === 'Inconsistente'
      ? statusFilter
      : normalizarStatusPublicacao(statusFilter) || statusFilter;
    const isPublicado = statusNormalizado === STATUS_PUBLICACAO.PUBLICADO;
    const isInconsistente = String(r.status_calculado || '').trim().toLowerCase() === 'inconsistente';

    const matchesPublicado = exibirPublicados ? true : !isPublicado;

    const matchesStatus = statusFiltroNormalizado === 'all'
      ? true
      : statusFiltroNormalizado === 'Inconsistente'
        ? isInconsistente
        : statusNormalizado === statusFiltroNormalizado;

    const termo = searchTerm.toLowerCase().trim();
    const matchesSearch = termo === '' ? true :
      containsTerm(r.militar_nome, termo) ||
      (r.coletiva === true && (containsTerm(r.texto_publicacao, termo) || (r.militares_vinculados || []).some(m => containsTerm(m.militar_nome, termo) || containsTerm(m.militar_matricula, termo)))) ||
      containsTerm(r.militar_matricula, termo) ||
      containsTerm(r.militar_matricula_atual, termo) ||
      containsTerm(r.militar_matricula_registro, termo) ||
      containsTerm(r.militar_matriculas_busca, termo) ||
      containsTerm(r.numero_bg, termo) ||
      containsTerm(r.nota_para_bg, termo) ||
      containsTerm(r.doems_edicao_numero, termo) ||
      containsTerm(r.tipo, termo) ||
      containsTerm(r.tipo_registro, termo) ||
      containsTerm(r.tipo_display, termo) ||
      containsTerm(r.grupo_display, termo);
    return matchesPublicado && matchesStatus && matchesSearch;
  }), [registrosDaAbaAtiva, statusFilter, searchTerm, exibirPublicados, publicacaoEmFocoId]);

  const statsOrigem = useMemo(() => calcularMetricasPublicacao(registrosDaAbaAtiva, {
    getStatusCanonico: obterStatusCanonicoPublicacao,
    isInconsistente: (r) => r.status_calculado === 'Inconsistente',
  }), [registrosDaAbaAtiva]);

  const statsFiltro = useMemo(() => {
    const metricaBase = calcularMetricasPublicacao(filteredRegistros, {
      getStatusCanonico: obterStatusCanonicoPublicacao,
      isInconsistente: (r) => r.status_calculado === 'Inconsistente',
    });

    const comBloqueioOperacional = filteredRegistros.filter((r) =>
      (Array.isArray(r?.historico_publicacao) ? r.historico_publicacao : []).some(
        (evento) => (evento?.evento || evento?.acao) === EVENTO_AUDITORIA_PUBLICACAO.BLOQUEIO
      )
    ).length;

    return { ...metricaBase, comBloqueioOperacional };
  }, [filteredRegistros]);

  const handleUpdate = (id, data, tipo) => {
    if (!canAccessAction('publicar_bg')) return alert('Ação negada: você não tem permissão para atualizar dados de publicação.');
    const permitirReversaoPublicado = isAdmin === true;
    const registroAtual = todosRegistros.find((item) => item.id === id);
    const alvosUpd = registroAtual?.coletiva ? registroAtual.militares_ids || [] : [registroAtual?.militar_id];
    const escopoUpd = alvosUpd.map(validarEscopoMilitar).find(result => !result.permitido) || { permitido: alvosUpd.length > 0, motivo: 'Nenhum militar vinculado.' };
    if (!publicacaoProcedimentoSemMilitar(registroAtual) && !escopoUpd.permitido) return alert(escopoUpd.motivo);
    const registroDestino = { ...(registroAtual || {}), ...(data || {}) };
    const validacao = validarPayloadPublicacao({
      registroAtual,
      registroDestino,
      permitirReversaoPublicado,
    });
    if (!validacao.valido) {
      const origemTipo = normalizarOrigemTipoRegistro(tipo);
      const eventoBloqueio = criarEventoAuditoriaPublicacao({
        registro: { ...(registroAtual || {}), id, origem_tipo: origemTipo },
        evento: EVENTO_AUDITORIA_PUBLICACAO.BLOQUEIO,
        usuario: user,
        resumo: validacao.motivo || 'Transição inválida de status para publicação.',
        estadoAnterior: normalizarStatusPublicacao(registroAtual?.status_calculado || registroAtual?.status_publicacao || registroAtual?.status) || calcularStatusPublicacaoRegistro(registroAtual || {}),
        estadoNovo: normalizarStatusPublicacao(registroDestino?.status_calculado || registroDestino?.status_publicacao || registroDestino?.status) || calcularStatusPublicacaoRegistro(registroDestino || {}),
        antes: extrairSnapshotPublicacao(registroAtual || {}),
        depois: extrairSnapshotPublicacao(registroDestino || {}),
        metadata: { bloqueio_tipo: 'transicao_invalida', permitir_reversao_publicado: permitirReversaoPublicado },
      });
      atualizarEscopado(mapearEntityNamePublicacao(origemTipo), id, { historico_publicacao: anexarEventoAuditoriaPublicacao(registroAtual || {}, eventoBloqueio) }).catch(() => {});
      return alert(validacao.motivo || 'Transição inválida de status para publicação.');
    }
    updateMutation.mutate({ id, data, tipo, permitirReversaoPublicado });
  };

  const handleDelete = (id, tipo) => {
    if (!canAccessAction('excluir_publicacoes')) return alert('Ação restrita. Exige permissão de exclusão de publicações.');
    const registro = todosRegistros.find((r) => r.id === id);
    if (!registro) return;
    const alvosDel = registro?.coletiva ? registro.militares_ids || [] : [registro?.militar_id];
    const escopoDel = alvosDel.map(validarEscopoMilitar).find(result => !result.permitido) || { permitido: alvosDel.length > 0, motivo: 'Nenhum militar vinculado.' };
    if (!publicacaoProcedimentoSemMilitar(registro) && !escopoDel.permitido) return alert(escopoDel.motivo);
    if (tipo === 'atestado') return alert('Atestados não podem ser excluídos pelo Controle de Publicações. Acesse o módulo de Atestados.');
    if (tipo === 'livro' && isFeriasOperacional(registro)) return alert('Esta publicação está vinculada a uma cadeia de férias e não pode ser excluída isoladamente. Use as ações administrativas da cadeia.');
    if (registro.status_calculado === STATUS_PUBLICACAO.PUBLICADO && registro.tipo !== 'Apostila' && registro.tipo !== 'Tornar sem Efeito') return alert('Publicações já publicadas não podem ser excluídas. Use Apostila ou Tornar sem Efeito.');
    if (registro.tipo === 'Tornar sem Efeito') return alert('Publicações já publicadas não podem ser excluídas. Use Apostila ou Tornar sem Efeito.');
    deleteMutation.mutate({ id, tipo, registro });
  };

  const handleRestaurar = async (registro) => {
    const motivo = window.prompt('Motivo da restauração (mínimo 5 caracteres):');
    if (!motivo || motivo.trim().length < 5) return;
    try {
      await restaurarPublicacaoCorrigida({ publicacaoId: registro.id, motivo: motivo.trim() });
      await refrescarDadosPublicacoes();
    } catch (error) {
      alert(error?.message || 'Falha ao restaurar publicação.');
    }
  };

  const grupos = [
    { key: STATUS_PUBLICACAO.AGUARDANDO_NOTA, label: STATUS_PUBLICACAO.AGUARDANDO_NOTA, color: 'text-amber-700', border: 'border-amber-300', bg: 'bg-amber-50' },
    { key: STATUS_PUBLICACAO.AGUARDANDO_PUBLICACAO, label: STATUS_PUBLICACAO.AGUARDANDO_PUBLICACAO, color: 'text-blue-700', border: 'border-blue-300', bg: 'bg-blue-50' },
    { key: STATUS_PUBLICACAO.PUBLICADO, label: STATUS_PUBLICACAO.PUBLICADO, color: 'text-emerald-700', border: 'border-emerald-300', bg: 'bg-emerald-50' },
    { key: 'Inconsistente', label: 'Inconsistente', color: 'text-red-700', border: 'border-red-300', bg: 'bg-red-50' },
  ];

  if (loadingUser || !isAccessResolved) return null;
  if (!hasPublicacoesAccess) return <AccessDenied modulo="Controle de Publicações" />;

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-7xl px-4 py-8">
        <section className="mb-6 overflow-hidden rounded-[28px] border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 bg-[radial-gradient(circle_at_top_left,_rgba(30,58,95,0.12),_transparent_45%),linear-gradient(135deg,_#ffffff_0%,_#f8fafc_55%,_#eef2ff_100%)] px-6 py-6 lg:px-8">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
              <div className="max-w-3xl">
                <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[#1e3a5f]/15 bg-white px-3 py-1 text-xs font-medium text-[#1e3a5f] shadow-sm">
                  <BookOpenText className="h-3.5 w-3.5" /> Controle de Publicações
                </div>
                <h1 className="text-3xl font-bold tracking-tight text-[#1e3a5f]">Painel Operacional de Publicações</h1>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">Consolide registros de Livro, Publicações e Atestados no mesmo fluxo operacional.</p>
                <p className="mt-1 text-[11px] text-slate-500">
                  {PUBLICACOES_TEMPLATE_GOVERNANCA.source_of_truth === TEMPLATE_SOURCE_OF_TRUTH.PERSISTIDO
                    ? 'Texto oficial persistido.'
                    : 'Texto derivado do template.'}
                </p>
                <p className="mt-2 text-sm font-medium text-slate-700">
                  No filtro atual: {statsFiltro.aguardandoNota} em {STATUS_PUBLICACAO.AGUARDANDO_NOTA.toLowerCase()}, {statsFiltro.aguardandoPublicacao} em {STATUS_PUBLICACAO.AGUARDANDO_PUBLICACAO.toLowerCase()} e {statsFiltro.publicados} {STATUS_PUBLICACAO.PUBLICADO.toLowerCase()}.
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <InfoPill icon={LayoutGrid} label={`${statsOrigem.total} registros na origem selecionada`} />
                  <InfoPill icon={Sparkles} label={`${statsFiltro.total} itens compatíveis com os filtros`} />
                  {statsFiltro.comBloqueioOperacional > 0 && <InfoPill icon={ShieldAlert} label={`${statsFiltro.comBloqueioOperacional} registro(s) com bloqueio operacional`} tone="warning" />}
                  {statsOrigem.inconsistentes > 0 && <InfoPill icon={ShieldAlert} label={`${statsOrigem.inconsistentes} inconsistência(s) para conferência`} tone="danger" />}
                </div>
              </div>
              <div className="flex flex-wrap gap-2 lg:justify-end">
                <Button
                  asChild
                  variant="outline"
                  disabled={!canCriarPublicacoes}
                  title={!canCriarPublicacoes ? 'Ação negada: você não tem permissão para criar publicação.' : ''}
                >
                  <button onClick={() => navigate(createPageUrl('CadastrarPublicacao'))}><Plus className="mr-2 h-4 w-4" />Nova publicação</button>
                </Button>
              </div>
            </div>
          </div>
          <div className="grid gap-4 border-t border-slate-100 bg-slate-50/70 px-6 py-5 md:grid-cols-2 xl:grid-cols-5 lg:px-8">
            <MetricCard icon={FileText} label="Total no filtro" value={statsFiltro.total} helper="Registros visíveis após filtros" />
            <MetricCard icon={Clock} label={STATUS_PUBLICACAO.AGUARDANDO_NOTA} value={statsFiltro.aguardandoNota} helper="Dependem de nota para BG" tone="amber" />
            <MetricCard icon={AlertCircle} label={STATUS_PUBLICACAO.AGUARDANDO_PUBLICACAO} value={statsFiltro.aguardandoPublicacao} helper="Prontos para boletim" tone="blue" />
            <MetricCard icon={CheckCircle} label={STATUS_PUBLICACAO.PUBLICADO} value={statsFiltro.publicados} helper="Já lançados em BG" tone="emerald" />
            <MetricCard icon={ShieldAlert} label="Bloqueios operacionais" value={statsFiltro.comBloqueioOperacional} helper="Com tentativa bloqueada auditada" tone="red" />
          </div>
        </section>

        <section className="mb-6 rounded-[28px] border border-slate-200 bg-white p-5 shadow-sm lg:p-6">
          <div className="grid gap-4 lg:grid-cols-4">
            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">Busca</label>
              <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><Input placeholder="Buscar por militar, matrícula, tipo, publicação externa, nota ou número do BG" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="h-11 rounded-xl border-slate-200 pl-9" /></div>
            </div>
            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">Status</label>
              <Select value={statusFilter} onValueChange={setStatusFilter}><SelectTrigger className="h-11 rounded-xl border-slate-200"><SelectValue placeholder="Status" /></SelectTrigger><SelectContent><SelectItem value="all">Todos Status</SelectItem><SelectItem value="Aguardando Nota">Aguardando Nota</SelectItem><SelectItem value="Aguardando Publicação">Aguardando Publicação</SelectItem><SelectItem value="Publicado">Publicado</SelectItem><SelectItem value="Inconsistente">Inconsistente</SelectItem></SelectContent></Select>
            </div>
            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">Exibição</label>
              <Button
                type="button"
                variant="outline"
                className={`h-11 w-full justify-start rounded-xl border-slate-200 ${exibirPublicados ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100' : 'bg-white text-slate-600 hover:bg-slate-50'}`}
                onClick={() => {
                  setExibirPublicados((valorAtual) => {
                    const proximo = !valorAtual;
                    if (!proximo && statusFilter === STATUS_PUBLICACAO.PUBLICADO) setStatusFilter('all');
                    return proximo;
                  });
                }}
              >
                <CheckCircle className="mr-2 h-4 w-4" />
                {exibirPublicados ? 'Ocultar publicados' : 'Exibir publicados'}
              </Button>
              <Button
                type="button"
                variant="outline"
                className={`h-11 w-full justify-start rounded-xl border-slate-200 ${exibirExcluidas ? 'bg-slate-100 text-slate-700 hover:bg-slate-200' : 'bg-white text-slate-600 hover:bg-slate-50'}`}
                onClick={() => setExibirExcluidas((valorAtual) => !valorAtual)}
              >
                <Archive className="mr-2 h-4 w-4" />
                {exibirExcluidas ? 'Ocultar excluídas' : 'Exibir excluídas'}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-11 w-full justify-start rounded-xl border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                onClick={() => navigate('/NotasDuplicadas')}
              >
                <ShieldAlert className="mr-2 h-4 w-4" />
                Notas duplicadas
              </Button>
              <p className="text-xs text-slate-500">Por padrão, a lista mostra apenas registros aguardando nota/publicação.</p>
            </div>
            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">Origem</label>
              <div className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-2">
                {ABAS_ORIGEM.map((aba) => {
                  const totalAba = aba.key === 'all' ? todosRegistros.length : todosRegistros.filter((registro) => normalizarOrigemTipoRegistro(registro.origem_tipo) === normalizarOrigemTipoRegistro(aba.key)).length;
                  const ativa = abaOrigemAtiva === aba.key;
                  return <button key={aba.key} type="button" onClick={() => setAbaOrigemAtiva(aba.key)} className={`inline-flex items-center gap-2 rounded-full border px-3 py-2 text-sm font-semibold transition ${ativa ? 'border-[#1e3a5f] bg-[#1e3a5f] text-white shadow-sm' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-white hover:text-slate-900'}`}><span>{aba.label}</span><span className={`rounded-full px-2 py-0.5 text-xs ${ativa ? 'bg-white/15 text-white' : 'border border-slate-200 bg-slate-50 text-slate-500'}`}>{totalAba}</span></button>;
                })}
              </div>
            </div>
          </div>
        </section>

        {publicacaoEmFocoId && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3">
            <div>
              <p className="text-sm font-semibold text-blue-900">Publicação vinculada ao procedimento</p>
              <p className="text-xs text-blue-700">Exibição da nota selecionada, inclusive se já publicada.</p>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={() => setSearchParams({}, { replace: true })}>
              Voltar à lista de publicações
            </Button>
          </div>
        )}
        {isLoading ? <div className="rounded-[28px] border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 shadow-sm">Carregando registros...</div> : filteredRegistros.length === 0 ? (
          <section className="rounded-[28px] border border-dashed border-slate-300 bg-white px-6 py-12 text-center shadow-sm">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-100 text-slate-500"><Inbox className="h-8 w-8" /></div>
            <h3 className="mt-5 text-lg font-semibold text-slate-800">Nenhum registro encontrado</h3>
            <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-slate-500">{searchTerm || statusFilter !== 'all' ? 'Ajuste os filtros para localizar publicações compatíveis com a busca atual.' : 'Os registros de publicação aparecerão aqui conforme forem disponibilizados pelas origens integradas do painel.'}</p>
          </section>
        ) : (
          <div className="space-y-8">
            {grupos
              .filter((grupo) => STATUS_CANONICOS_PUBLICACAO.includes(grupo.key) || grupo.key === 'Inconsistente')
              .map((grupo) => {
              const items = filteredRegistros.filter((r) =>
                grupo.key === 'Inconsistente'
                  ? r.status_calculado === 'Inconsistente'
                  : obterStatusCanonicoPublicacao(r) === grupo.key
              );
              if (!items.length) return null;
              return (
                <section key={grupo.key} className="space-y-3">
                  <div className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 ${grupo.border} ${grupo.bg}`}><span className={`text-sm font-bold ${grupo.color}`}>{grupo.label}</span><span className={`text-xs ${grupo.color} opacity-70`}>{items.length} registro(s)</span></div>
                  <div className="space-y-3">
                    {items.map((registro) => (
                      <PublicacaoCard
                        key={registro.id}
                        registro={registro}
                        onUpdate={handleUpdate}
                        onDelete={handleDelete}
                        onVerFamilia={() => setFamiliaPanel({ open: true, registro })}
                        canAccessAction={canAccessAction}
                        canAcessarProcedimentos={canAccessModule('controle_processos') && canAccessAction('visualizar_controle_processos')}
                        isAdmin={isAdmin}
                        podeCorrigirPublicacoes={podeCorrigirPublicacoes}
                        onCorrigir={(registro) => setCorrecaoPanel({ open: true, registro })}
                        onExcluirDuplicata={(registro) => setDuplicataPanel({ open: true, registro })}
                        onRestaurar={handleRestaurar}
                      />
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>

      {familiaPanel.open && (
        <>
          <div className="fixed inset-0 z-40 bg-black/30" onClick={() => setFamiliaPanel({ open: false, registro: null })} />
          <FamiliaPublicacaoPanel registro={familiaPanel.registro} todosRegistros={todosRegistros} onClose={() => setFamiliaPanel({ open: false, registro: null })} />
        </>
      )}

      <CorrecaoPublicacaoModal
        open={correcaoPanel.open}
        registro={correcaoPanel.registro}
        onClose={() => setCorrecaoPanel({ open: false, registro: null })}
        onSaved={async () => { await refrescarDadosPublicacoes(); }}
      />

      <ExcluirDuplicataPublicacaoDialog
        open={duplicataPanel.open}
        registro={duplicataPanel.registro}
        onClose={() => setDuplicataPanel({ open: false, registro: null })}
        onSaved={async () => { await refrescarDadosPublicacoes(); }}
      />
    </div>
  );
}

function InfoPill({ icon: Icon, label, tone = 'default' }) {
  const toneClasses = {
    default: 'border-slate-200 bg-white text-slate-600',
    warning: 'border-amber-200 bg-amber-50 text-amber-700',
    danger: 'border-red-200 bg-red-50 text-red-700',
  };
  return <div className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium shadow-sm ${toneClasses[tone] || toneClasses.default}`}><Icon className="h-3.5 w-3.5" /><span>{label}</span></div>;
}

function MetricCard({ icon: Icon, label, value, helper, tone = 'slate' }) {
  const toneClasses = {
    slate: { icon: 'bg-[#1e3a5f]/10 text-[#1e3a5f]', value: 'text-[#1e3a5f]', ring: 'border-slate-200 bg-white' },
    amber: { icon: 'bg-amber-100 text-amber-700', value: 'text-amber-700', ring: 'border-amber-200 bg-white' },
    blue: { icon: 'bg-blue-100 text-blue-700', value: 'text-blue-700', ring: 'border-blue-200 bg-white' },
    emerald: { icon: 'bg-emerald-100 text-emerald-700', value: 'text-emerald-700', ring: 'border-emerald-200 bg-white' },
    red: { icon: 'bg-red-100 text-red-700', value: 'text-red-700', ring: 'border-red-200 bg-white' },
  };
  const classes = toneClasses[tone] || toneClasses.slate;
  return (
    <div className={`rounded-2xl border p-4 ${classes.ring}`}>
      <div className="flex items-center justify-between"><span className="text-sm font-medium text-slate-500">{label}</span><div className={`rounded-lg p-2 ${classes.icon}`}><Icon className="h-4 w-4" /></div></div>
      <p className={`mt-3 text-2xl font-bold ${classes.value}`}>{value}</p>
      <p className="mt-1 text-xs text-slate-500">{helper}</p>
    </div>
  );
}