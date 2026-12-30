import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { keepPreviousData, useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { createPageUrl } from '@/utils';
import { useCurrentUser } from '@/components/auth/useCurrentUser';
import AccessDenied from '@/components/auth/AccessDenied';
import { useUsuarioPodeAgirSobreMilitar } from '@/hooks/useUsuarioPodeAgirSobreMilitar';
import { criarEscopado, atualizarEscopado } from '@/services/cudEscopadoClient';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/use-toast';
import { ArrowLeft, Save, BookOpenText, Search, Upload, Download, Trash2, FileText } from 'lucide-react';
import MilitarSelector from '@/components/atestado/MilitarSelector';
import NotaColetivaForm from '@/components/rp/coletiva/NotaColetivaForm';
import NotaDuplicadaDialog from '@/components/publicacao/NotaDuplicadaDialog';
import RPSpecificFieldsLivro from '@/components/rp/RPSpecificFieldsLivro';
import RPSpecificFieldsExOfficio from '@/components/rp/RPSpecificFieldsExOfficio';
import RPFolhaOficiaisCampos from '@/components/rp/RPFolhaOficiaisCampos';
import { TIPO_TRABALHO_PROFISSIONAL } from '@/utils/folhaAlteracaoPromocao/classificacaoOficiais';
import { DESIGNACAO_PROVISORIA, TIPOS_RP_PROCEDIMENTO, tipoRPDeProcedimento, aceitaPublicacaoSemMilitar, montarTextoProcedimento, montarTextoDesignacaoProvisoria } from '@/components/procedimentos/procedimentoPublicacao';
import { obterProcedimentoEscopado } from '@/services/procedimentosEscopadoClient';
import { criarPublicacaoProcedimento, enviarAnexoPublicacao } from '@/services/publicacaoProcedimentoService';
import FormField from '@/components/militar/FormField';
import {
  getTiposRPFiltrados,
  RP_TIPOS_BASE,
  groupTiposRP,
  matchesTipoRPSearch,
  getModuloByTipo,
  MODULO_LIVRO,
  MODULO_EX_OFFICIO,
  DOEMS_SUBTIPOS,
} from '@/components/rp/rpTiposConfig';
import { getLivroOperacaoFerias } from '@/components/livro/feriasOperacaoUtils';
import {
  getConflitoTemplatePorTipo,
  getTemplateAtivoPorTipo,
  tipoExigeTemplate,
} from '@/components/rp/templateValidation';
import {
  aplicarTemplate,
  formatDateBR,
} from '@/components/utils/templateUtils.js';
import {
  anexarEventoAuditoriaPublicacao,
  calcularStatusPublicacaoRegistro,
  criarEventoAuditoriaPublicacao,
  EVENTO_AUDITORIA_PUBLICACAO,
  extrairSnapshotPublicacao,
  normalizarStatusPublicacao,
  validarPayloadPublicacao,
} from '@/components/publicacao/publicacaoStateMachine';
import { montarPayloadOriginalApostilada, resolverReferenciaApostila } from '@/components/publicacao/apostilaUtils';
import { TEMPLATE_EDIT_MODE, TEMPLATE_SOURCE_OF_TRUTH } from '@/constants/templateGovernance';
import { buildTemplateRenderMetadata, parseTemplateRenderMetadata, warnIfMissingRenderMetadata } from '@/services/templateRenderMetadata';
import { getTipoTemplatePublicacaoAtestado } from '@/components/atestado/atestadoTemplateVars';
import { montarVariaveisTemplateRP } from '@/utils/rp/rpVarsService';
import { fetchScopedPublicacoesBundle } from '@/services/getScopedPublicacoesBundleClient';

function nomeEntidadePorModulo(modulo) {
  return modulo === MODULO_LIVRO ? 'RegistroLivro' : 'PublicacaoExOfficio';
}


function montarResumoEdicaoCamposPublicacao(antes = {}, depois = {}) {
  const campos = ['nota_para_bg', 'numero_bg', 'data_bg', 'folha_oficiais_classificacao', 'folha_oficiais_posto_punicao', 'trabalho_profissional_titulo'];
  const alterados = campos.filter((campo) => String(antes[campo] || '') !== String(depois[campo] || ''));
  if (!alterados.length) return 'Edição de publicação.';
  return `Edição de publicação com alteração em: ${alterados.join(', ')}.`;
}

const TEMPLATE_CONFLITO_MENSAGEM =
  'Conflito de template detectado para este tipo. Verifique os templates cadastrados.';
const PLACEHOLDER_RESIDUAL_REGEX = /{{\s*[\w.]+\s*}}/;
const PLACEHOLDER_RESIDUAL_MENSAGEM =
  'Existem variáveis de template não resolvidas no texto. Revise o template ou os dados antes de publicar.';


function normalizarNumeroOpcional(value) {
  if (value === null || value === undefined) return undefined;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  const texto = String(value).trim();
  if (!texto) return undefined;
  const numero = Number(texto.replace(',', '.'));
  return Number.isFinite(numero) ? numero : undefined;
}

function extrairDadosPublicacaoReferencia({ formData = {}, publicacoesDisponiveis = [] } = {}) {
  const referenciaSelecionada = publicacoesDisponiveis.find((p) => p.id === formData.publicacao_referencia_id) || {};
  const registroPublicacao = referenciaSelecionada.publicacao || referenciaSelecionada.registro || {};

  const numeroBg =
    formData.publicacao_referencia_numero_bg ||
    referenciaSelecionada.numero_bg ||
    registroPublicacao.numero_bg ||
    registroPublicacao?.publicacao?.numero_bg ||
    formData.numero_bg_ref ||
    '';

  const dataBg =
    formData.publicacao_referencia_data_bg ||
    referenciaSelecionada.data_bg ||
    registroPublicacao.data_bg ||
    registroPublicacao?.publicacao?.data_bg ||
    formData.data_bg_ref ||
    '';

  const notaRef =
    formData.publicacao_referencia_nota ||
    referenciaSelecionada.nota_para_bg ||
    referenciaSelecionada.nota_ref ||
    registroPublicacao.nota_para_bg ||
    registroPublicacao?.publicacao?.nota_para_bg ||
    formData.nota_ref ||
    '';

  return {
    numero_bg_ref: numeroBg || '-',
    data_bg_ref: dataBg || '-',
    nota_ref: notaRef || '-',
  };
}

const MESES_PT_BR = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

function formatarDataExtenso(dataStr) {
  if (!dataStr) return '';
  const valor = String(dataStr).trim();
  if (!valor) return '';
  const isoMatch = valor.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const [, ano, mes, dia] = isoMatch;
    const mesIndex = Number(mes) - 1;
    if (mesIndex >= 0 && mesIndex < 12) {
      return `${dia} de ${MESES_PT_BR[mesIndex]} de ${ano}`;
    }
  }
  const brMatch = valor.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (brMatch) {
    const [, dia, mes, ano] = brMatch;
    const mesIndex = Number(mes) - 1;
    if (mesIndex >= 0 && mesIndex < 12) {
      return `${dia} de ${MESES_PT_BR[mesIndex]} de ${ano}`;
    }
  }
  return valor;
}

function parseDataBGReferencia(dataStr) {
  if (!dataStr) return null;
  const valor = String(dataStr).trim();
  if (!valor || valor === '-') return null;

  const isoMatch = valor.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    const [, ano, mes, dia] = isoMatch;
    const data = new Date(Number(ano), Number(mes) - 1, Number(dia));
    if (
      data.getFullYear() === Number(ano)
      && data.getMonth() === Number(mes) - 1
      && data.getDate() === Number(dia)
    ) {
      return data;
    }
    return null;
  }

  const brMatch = valor.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (brMatch) {
    const [, dia, mes, ano] = brMatch;
    const data = new Date(Number(ano), Number(mes) - 1, Number(dia));
    if (
      data.getFullYear() === Number(ano)
      && data.getMonth() === Number(mes) - 1
      && data.getDate() === Number(dia)
    ) {
      return data;
    }
  }

  return null;
}


export default function CadastrarRegistroRP() {
  // GOVERNANÇA TEMPLATE:
  // source_of_truth = manual_override
  // edit_mode = hibrido
  const TEMPLATE_GOVERNANCA = {
    source_of_truth: TEMPLATE_SOURCE_OF_TRUTH.MANUAL_OVERRIDE,
    edit_mode: TEMPLATE_EDIT_MODE.HIBRIDO,
  };
  const [searchParams] = useSearchParams();
  const { toast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const registroId = searchParams.get('id');
  const isEditing = !!registroId;
  const procedimentoId = !isEditing ? searchParams.get('procedimento_id') : null;
  const procedimentoPrazoId = !isEditing ? searchParams.get('procedimento_prazo_id') : null;
  const tipoProcedimentoRP = procedimentoId ? searchParams.get('tipo') : null;
  const destinoRetorno = procedimentoId
    ? `/Procedimentos?${new URLSearchParams({ procedimento_id: procedimentoId })}`
    : createPageUrl('RP');

  const {
    canAccessModule,
    canAccessAction,
    isAccessResolved,
    isLoading: loadingUser,
    user,
    isAdmin,
    modoAcesso,
    resolvedAccessContext,
  } = useCurrentUser();
  const { validar: validarEscopoMilitar } = useUsuarioPodeAgirSobreMilitar();
  const hasAccess = canAccessModule('controle_publicacoes') || canAccessModule('rp');
  const canAdicionarPublicacoes = canAccessAction('adicionar_publicacoes');
  const canEditarPublicacoes = canAccessAction('editar_publicacoes');
  const canApostilarPublicacao = canAccessAction('apostilar_publicacao');
  const canTornarSemEfeitoPublicacao = canAccessAction('tornar_sem_efeito_publicacao');
  const canPublicarBg = canAccessAction('publicar_bg');
  const canAcessarCriacao = canAdicionarPublicacoes || canApostilarPublicacao || canTornarSemEfeitoPublicacao;
  const canAcessarFormulario = isEditing ? canEditarPublicacoes : canAcessarCriacao;

  const [step, setStep] = useState(1);
  const [tipoSearch, setTipoSearch] = useState('');
  const [selectedTipo, setSelectedTipo] = useState(null);
  const [formData, setFormData] = useState({
    militar_id: '',
    militar_nome: '',
    militar_posto: '',
    militar_matricula: '',
    tipo_registro: '',
    data_registro: new Date().toISOString().split('T')[0],
    status: 'Aguardando Nota',
    nota_para_bg: '',
    numero_bg: '',
    data_bg: '',
    texto_publicacao: '',
    doems_edicao_numero: '',
    doems_link: '',
    doems_arquivo: '',
    doems_arquivo_bucket: '',
    doems_arquivo_path: '',
    doems_arquivo_nome: '',
    doems_arquivo_mime: '',
    observacoes: '',
    // Livro fields
    ferias_id: '',
    data_inicio: '',
    data_termino: '',
    data_retorno: '',
    dias: '',
    conjuge_nome: '',
    falecido_nome: '',
    falecido_certidao: '',
    grau_parentesco: '',
    origem: '',
    destino: '',
    data_cedencia: '',
    obs_cedencia: '',
    publicacao_transferencia: '',
    data_transferencia: '',
    motivo_dispensa: '',
    missao_descricao: '',
    documento_referencia: '',
    curso_nome: '',
    curso_local: '',
    edicao_ano: '',
    // ExOfficio fields
    texto_complemento: '',
    texto_base: '',
    data_melhoria: '',
    comportamento_atual: '',
    comportamento_ingressou: '',
    portaria: '',
    tipo_punicao: '',
    data_portaria: '',
    dias_punicao: '',
    data_punicao: '',
    comportamento_inicial: '',
    itens_enquadramento: '',
    comportamento_ingresso: '',
    graduacao_punicao: '',
    subtipo_geral: '',
    data_fato: '',
    funcao: '',
    data_designacao: '',
    data_fim_designacao: '',
    finalidade_jiso: '',
    secao_jiso: '',
    data_ata: '',
    nup: '',
    parecer_jiso: '',
    atestados_jiso_ids: [],
    atestado_homologado_id: '',
    documento: '',
    data_documento: '',
    assunto: '',
    publicacao_referencia_id: '',
    publicacao_referencia_numero_bg: '',
    publicacao_referencia_data_bg: '',
    publicacao_referencia_nota: '',
    texto_errado: '',
    texto_novo: '',
  });
  const [camposCustom, setCamposCustom] = useState({});
  const [selectedFerias, setSelectedFerias] = useState(null);
  const [operacaoFeriasSelecionada, setOperacaoFeriasSelecionada] = useState(null);
  const [originalActEntries, setOriginalActEntries] = useState([]);
  const [uploadingDoems, setUploadingDoems] = useState(false);
  const fileInputRef = useRef(null);
  const [moduloOrigemEdicao, setModuloOrigemEdicao] = useState(null);
  const [textoEditadoManualmente, setTextoEditadoManualmente] = useState(false);
  const isSubmittingRef = useRef(false);
  // Token do salvamento: o mesmo formulário reenviado (clique duplo, retry após
  // erro de rede/rate limit) é reconhecido no backend e não cria duplicata.
  const tokenIdempotenciaRef = useRef(crypto.randomUUID());
  const [conflitoNota, setConflitoNota] = useState(null);

  const militarIdSelecionado = String(formData.militar_id || '').trim();
  const isRegistroPublicacaoDOEMS = formData.tipo_registro === 'Registro de Publicação DOEMS';

  const escopoQueryKey = useMemo(() => ({
    isAdmin: isAdmin === true,
    modoAcesso: modoAcesso || 'indefinido',
    effectiveEmail: resolvedAccessContext?.effectiveEmail || user?.email || 'self',
  }), [isAdmin, modoAcesso, resolvedAccessContext?.effectiveEmail, user?.email]);
  const canRunScopedQueries = Boolean(isAccessResolved && hasAccess && canAcessarFormulario);

  const origemProcedimento = useQuery({
    queryKey: ['procedimento-administrativo', procedimentoId, escopoQueryKey],
    queryFn: () => obterProcedimentoEscopado(procedimentoId),
    enabled: Boolean(canRunScopedQueries && procedimentoId),
  });
  const procedimentoOrigem = origemProcedimento.data?.procedimento;
  const prazoOrigem = origemProcedimento.data?.prazos.find(
    (prazo) => prazo.id === procedimentoPrazoId && prazo.tipo === 'Prorrogação',
  );
  const origemValida = Boolean(
    procedimentoOrigem?.numero_portaria && tipoRPDeProcedimento(tipoProcedimentoRP)
    && (tipoProcedimentoRP !== TIPOS_RP_PROCEDIMENTO.prorrogacao || prazoOrigem)
    && (tipoProcedimentoRP !== TIPOS_RP_PROCEDIMENTO.designacao
      || (procedimentoOrigem.tipo_procedimento === 'PAD' && procedimentoOrigem.encarregado_id)),
  );

  useEffect(() => {
    if (!origemValida || tipoProcedimentoRP !== TIPOS_RP_PROCEDIMENTO.designacao) return;
    setFormData((prev) => prev.militar_id ? prev : {
      ...prev,
      militar_id: procedimentoOrigem.encarregado_id,
      militar_nome: procedimentoOrigem.encarregado_nome,
      militar_posto: procedimentoOrigem.encarregado_posto,
      militar_matricula: procedimentoOrigem.encarregado_matricula,
    });
  }, [origemValida, procedimentoOrigem, tipoProcedimentoRP]);

  // Fetch existing record when editing
  const {
    data: registroEdicao,
    isLoading: loadingRegistro,
    isFetching: fetchingRegistro,
    isError: erroRegistroEdicao,
  } = useQuery({
    queryKey: ['registro-rp-edicao', registroId || null, escopoQueryKey],
    queryFn: async () => {
      const bundle = await fetchScopedPublicacoesBundle({
        purpose: 'REGISTRO_RP',
        registroLivroId: registroId,
        publicacaoId: registroId,
      });
      if (bundle?.registrosLivro?.[0]) return { ...bundle.registrosLivro[0], _modulo: 'Livro' };
      if (bundle?.publicacoesExOfficio?.[0]) return { ...bundle.publicacoesExOfficio[0], _modulo: 'ExOfficio' };
      return null;
    },
    enabled: Boolean(isEditing && registroId && canRunScopedQueries),
    staleTime: 30 * 1000,
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    if (!isEditing || !registroEdicao) return;
    warnIfMissingRenderMetadata({
      metadata: registroEdicao?.render_metadata,
      metadataJson: registroEdicao?.render_metadata_json,
      entity: moduloOrigemEdicao === 'Livro' ? 'RegistroLivro' : 'PublicacaoExOfficio',
    });
  }, [isEditing, registroEdicao, moduloOrigemEdicao]);

  // Fetch tiposCustom
  const {
    data: tiposCustom = [],
    isLoading: loadingTiposCustom,
    isFetching: fetchingTiposCustom,
    isError: erroTiposCustom,
  } = useQuery({
    queryKey: ['tipos-publicacao-custom', escopoQueryKey],
    queryFn: () => base44.entities.TipoPublicacaoCustom.list(),
    enabled: canRunScopedQueries,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  // Fetch subtipos DOEMS ativos
  const {
    data: subtiposDoems = [],
  } = useQuery({
    queryKey: ['subtipos-doems-selector', escopoQueryKey],
    queryFn: () => base44.entities.SubtipoDOEMS.filter({ ativo: true }),
    enabled: canRunScopedQueries,
    staleTime: 5 * 60 * 1000,
  });

  const subtiposOptions = useMemo(() => {
    let options = [];
    if (subtiposDoems && subtiposDoems.length > 0) {
      options = [...subtiposDoems]
        .sort((a, b) => (a.ordem || 0) - (b.ordem || 0))
        .map((s) => s.nome);
    } else {
      options = [...DOEMS_SUBTIPOS];
    }

    // Garantir que o valor atual (mesmo que inativo ou antigo) apareça nas opções
    if (formData.subtipo_geral && !options.includes(formData.subtipo_geral)) {
      options.push(formData.subtipo_geral);
    }

    if (!options.includes('Outros')) options.push('Outros');

    return options;
  }, [subtiposDoems, formData.subtipo_geral]);

  // Fetch templates ativos
  const {
    data: templatesAtivos = [],
    isLoading: loadingTemplatesAtivos,
    isFetching: fetchingTemplatesAtivos,
    isError: erroTemplatesAtivos,
  } = useQuery({
    queryKey: ['templates-ativos', formData.tipo_registro || null, escopoQueryKey],
    queryFn: () => base44.entities.TemplateTexto.filter({ ativo: true }),
    enabled: canRunScopedQueries,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const moduloAtual = useMemo(() => {
    if (!formData.tipo_registro) return null;
    return getModuloByTipo(formData.tipo_registro, tiposCustom);
  }, [formData.tipo_registro, tiposCustom]);

  const livroOperacaoFerias = useMemo(
    () => getLivroOperacaoFerias(formData.tipo_registro),
    [formData.tipo_registro]
  );

  const deveCarregarMilitar = Boolean(
    canRunScopedQueries && militarIdSelecionado && (isEditing || step >= 2)
  );
  const deveCarregarAtestados = Boolean(
    deveCarregarMilitar
      && moduloAtual === MODULO_EX_OFFICIO
      && ['Ata JISO', 'Homologação de Atestado'].includes(formData.tipo_registro)
      && step >= 3
  );
  const deveCarregarPublicacoes = Boolean(
    deveCarregarMilitar
      && moduloAtual === MODULO_EX_OFFICIO
      && ['Apostila', 'Tornar sem Efeito'].includes(formData.tipo_registro)
      && step >= 3
  );

  // Fetch militar data when selected
  const {
    data: militarSelecionado,
    isLoading: loadingMilitarSelecionado,
    isFetching: fetchingMilitarSelecionado,
    isSuccess: militarSelecionadoCarregado,
    isError: erroMilitarSelecionado,
  } = useQuery({
    queryKey: ['militar-rp', militarIdSelecionado || null, formData.tipo_registro || null, isEditing ? 'edicao' : 'criacao', escopoQueryKey],
    queryFn: () => base44.entities.Militar.filter({ id: militarIdSelecionado }).then(r => r[0] || null),
    enabled: deveCarregarMilitar,
    placeholderData: keepPreviousData,
    staleTime: 60 * 1000,
    refetchOnWindowFocus: false,
  });

  // Fetch atestados do militar (for ExOfficio)
  const {
    data: atestadosMilitar = [],
    isLoading: loadingAtestadosMilitar,
    isFetching: fetchingAtestadosMilitar,
    isSuccess: atestadosMilitarCarregados,
    isError: erroAtestadosMilitar,
  } = useQuery({
    queryKey: ['atestados-militar-rp', militarIdSelecionado || null, formData.tipo_registro || null, moduloAtual || null, isEditing ? 'edicao' : 'criacao', escopoQueryKey],
    queryFn: () => base44.entities.Atestado.filter({ militar_id: militarIdSelecionado }),
    enabled: deveCarregarAtestados,
    placeholderData: keepPreviousData,
    staleTime: 60 * 1000,
    refetchOnWindowFocus: false,
  });

  // Fetch médico do atestado selecionado (for Homologação de Atestado) — fallback para CRM/nome quando o atestado não tem snapshot.
  const atestadoHomologadoSelecionado = useMemo(() => {
    if (!formData.atestado_homologado_id) return null;
    return atestadosMilitar.find(a => a.id === formData.atestado_homologado_id) || null;
  }, [formData.atestado_homologado_id, atestadosMilitar]);

  const {
    data: medicoAtestadoSelecionado = null,
  } = useQuery({
    queryKey: ['medico-atestado-rp', atestadoHomologadoSelecionado?.medico_id || null],
    queryFn: async () => {
      const rows = await base44.entities.Medico.filter({ id: atestadoHomologadoSelecionado.medico_id });
      return rows?.[0] || null;
    },
    enabled: Boolean(atestadoHomologadoSelecionado?.medico_id),
    staleTime: 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const medicosDisponiveisRP = useMemo(
    () => (medicoAtestadoSelecionado ? [medicoAtestadoSelecionado] : []),
    [medicoAtestadoSelecionado]
  );

  // Fetch publicacoes do militar (for Apostila/Tornar sem Efeito)
  const {
    data: publicacoesMilitar = [],
    isLoading: loadingPublicacoesMilitar,
    isFetching: fetchingPublicacoesMilitar,
    isSuccess: publicacoesMilitarCarregadas,
    isError: erroPublicacoesMilitar,
  } = useQuery({
    queryKey: ['publicacoes-militar-rp', militarIdSelecionado || null, formData.tipo_registro || null, moduloAtual || null, isEditing ? 'edicao' : 'criacao', escopoQueryKey],
    queryFn: async () => {
      const bundle = await fetchScopedPublicacoesBundle({ purpose: 'REGISTRO_RP', militarId: militarIdSelecionado });
      return [
        ...(bundle?.registrosLivro || []).map(r => ({ ...r, origem_tipo: 'Livro', tipo_label: r.tipo_registro })),
        ...(bundle?.publicacoesExOfficio || []).map(r => ({ ...r, origem_tipo: 'ExOfficio', tipo_label: r.tipo })),
      ].filter(p => p.numero_bg && p.data_bg);
    },
    enabled: deveCarregarPublicacoes,
    placeholderData: keepPreviousData,
    staleTime: 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const carregandoMilitar = loadingMilitarSelecionado || fetchingMilitarSelecionado;
  const carregandoFerias = Boolean(
    selectedTipo && moduloAtual === MODULO_LIVRO && livroOperacaoFerias && militarIdSelecionado
  );
  const carregandoAtestados = loadingAtestadosMilitar || fetchingAtestadosMilitar;
  const carregandoPublicacoes = loadingPublicacoesMilitar || fetchingPublicacoesMilitar;
  const erroParcialCarregamento = Boolean(
    erroRegistroEdicao
      || erroTiposCustom
      || erroTemplatesAtivos
      || erroMilitarSelecionado
      || erroAtestadosMilitar
      || erroPublicacoesMilitar
  );
  const militarAusente = Boolean(deveCarregarMilitar && militarSelecionadoCarregado && !fetchingMilitarSelecionado && !militarSelecionado);
  const atestadosAusentes = Boolean(deveCarregarAtestados && atestadosMilitarCarregados && !fetchingAtestadosMilitar && atestadosMilitar.length === 0);
  const publicacoesAusentes = Boolean(deveCarregarPublicacoes && publicacoesMilitarCarregadas && !fetchingPublicacoesMilitar && publicacoesMilitar.length === 0);

  const tiposFiltrados = useMemo(() => {
    const sexo = militarSelecionado?.sexo;
    const tiposBase = getTiposRPFiltrados({
      sexo,
      tiposCustom,
      templatesAtivos,
      tipoAtualEdicao: isEditing ? registroEdicao?.tipo_registro || registroEdicao?.tipo : null,
    });
    if (isEditing) return tiposBase;
    return tiposBase.filter((tipo) => {
      if (procedimentoId) return tipo.value === tipoProcedimentoRP && canAdicionarPublicacoes;
      if (tipoRPDeProcedimento(tipo.value)) return false;
      if (tipo?.value === 'Apostila') return canApostilarPublicacao;
      if (tipo?.value === 'Tornar sem Efeito') return canTornarSemEfeitoPublicacao;
      return canAdicionarPublicacoes;
    });
  }, [militarSelecionado, tiposCustom, templatesAtivos, isEditing, registroEdicao, canAdicionarPublicacoes, canApostilarPublicacao, canTornarSemEfeitoPublicacao, procedimentoId, tipoProcedimentoRP]);

  const tiposFiltradosBusca = useMemo(() => {
    return tiposFiltrados.filter(t => matchesTipoRPSearch(t, tipoSearch));
  }, [tiposFiltrados, tipoSearch]);

  const tiposAgrupados = useMemo(() => groupTiposRP(tiposFiltradosBusca), [tiposFiltradosBusca]);

  useEffect(() => {
    const tipoParam = searchParams.get('tipo');

    if (!tipoParam || isEditing || selectedTipo || formData.tipo_registro || step !== 1 || tiposFiltrados.length === 0) {
      return;
    }

    const normalizarTexto = (valor = '') =>
      valor
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');

    const tipoEncontrado = tiposFiltrados.find(tipo => {
      if (tipo.value === tipoParam) return true;
      return normalizarTexto(tipo.label) === normalizarTexto(tipoParam);
    });

    if (!tipoEncontrado) return;

    setSelectedTipo(tipoEncontrado);
    setFormData(prev => ({ ...prev, tipo_registro: tipoEncontrado.value }));
  }, [searchParams, isEditing, selectedTipo, formData.tipo_registro, step, tiposFiltrados]);


  const contextoTemplate = useMemo(() => ({
    grupamento_id:
      militarSelecionado?.grupamento_id ||
      formData.grupamento_id ||
      user?.grupamento_id ||
      '',
    subgrupamento_id:
      militarSelecionado?.subgrupamento_id ||
      formData.subgrupamento_id ||
      user?.subgrupamento_id ||
      '',
    subgrupamento_tipo:
      militarSelecionado?.subgrupamento_tipo ||
      formData.subgrupamento_tipo ||
      user?.subgrupamento_tipo ||
      '',
    unidade_id:
      militarSelecionado?.unidade_id ||
      formData.unidade_id ||
      '',
    setor_id:
      militarSelecionado?.grupamento_id ||
      formData.grupamento_id ||
      user?.grupamento_id ||
      '',
    subsetor_id:
      militarSelecionado?.subgrupamento_id ||
      formData.subgrupamento_id ||
      user?.subgrupamento_id ||
      '',
    tipo_subgrupamento:
      militarSelecionado?.subgrupamento_tipo ||
      formData.subgrupamento_tipo ||
      user?.subgrupamento_tipo ||
      '',
    user_email: user?.email || '',
  }), [
    militarSelecionado?.grupamento_id,
    militarSelecionado?.subgrupamento_id,
    militarSelecionado?.subgrupamento_tipo,
    militarSelecionado?.unidade_id,
    formData.grupamento_id,
    formData.subgrupamento_id,
    formData.subgrupamento_tipo,
    formData.unidade_id,
    user?.grupamento_id,
    user?.subgrupamento_id,
    user?.subgrupamento_tipo,
    user?.email,
  ]);

  const tipoTemplateSelecionado = useMemo(
    () => getTipoTemplatePublicacaoAtestado(formData.tipo_registro, atestadoHomologadoSelecionado),
    [formData.tipo_registro, atestadoHomologadoSelecionado]
  );

  const templateAtivoSelecionado = useMemo(() => {
    if (!tipoTemplateSelecionado || !moduloAtual) return null;
    return getTemplateAtivoPorTipo(tipoTemplateSelecionado, moduloAtual, templatesAtivos, contextoTemplate);
  }, [tipoTemplateSelecionado, moduloAtual, templatesAtivos, contextoTemplate]);

  const templateObrigatorioAusente = useMemo(() => {
    if (!formData.tipo_registro) return false;
    return tipoExigeTemplate(formData.tipo_registro) && !templateAtivoSelecionado;
  }, [formData.tipo_registro, templateAtivoSelecionado]);

  const conflitoTemplateSelecionado = useMemo(() => {
    if (!formData.tipo_registro) {
      return { temConflito: false, modulos: [] };
    }

    return getConflitoTemplatePorTipo(tipoTemplateSelecionado, templatesAtivos);
  }, [formData.tipo_registro, tipoTemplateSelecionado, templatesAtivos]);

  const usaTextoProcedimento = tipoRPDeProcedimento(formData.tipo_registro) || formData.tipo_registro === DESIGNACAO_PROVISORIA;
  const militarOpcional = Boolean(
    (procedimentoId || registroEdicao?.procedimento_id) && aceitaPublicacaoSemMilitar(formData.tipo_registro),
  );
  const hasTemplateConflict = !usaTextoProcedimento && conflitoTemplateSelecionado.temConflito;
  const statusCalculadoFormulario = useMemo(
    () => calcularStatusPublicacaoRegistro(formData),
    [formData.nota_para_bg, formData.numero_bg, formData.data_bg, formData.tipo_registro]
  );
  const isRegistroLegadoImportado = Boolean(
    registroEdicao?.importado_legado || String(registroEdicao?.origem_registro || '').toLowerCase() === 'legado'
  );
  const permitirAjusteTipoLegadoPublicado = isEditing && isRegistroLegadoImportado && moduloOrigemEdicao === 'ExOfficio';

  useEffect(() => {
    setFormData((prev) => {
      if (prev.status === statusCalculadoFormulario) return prev;
      return { ...prev, status: statusCalculadoFormulario };
    });
  }, [statusCalculadoFormulario]);

  // Populate form when editing
  useEffect(() => {
    if (!registroEdicao) return;
    setModuloOrigemEdicao(registroEdicao._modulo === 'Livro' ? 'Livro' : 'ExOfficio');
    const d = registroEdicao;
    const tipoVal = d.tipo_registro || d.tipo || '';
    setFormData(prev => ({
      ...prev,
      ...d,
      tipo_registro: tipoVal,
      status: calcularStatusPublicacaoRegistro(d),
      ...(tipoVal === 'Registro de Publicação DOEMS' ? { data_registro: d.data_publicacao || d.data_registro || '' } : {}),
    }));
    const tipo = tiposFiltrados.find(t => t.value === tipoVal);
    if (tipo) setSelectedTipo(tipo);

    // Build original act entries for livro display
    const entries = [];
    if (d.data_inicio) entries.push(['Data Início', formatarDataExtenso(d.data_inicio)]);
    if (d.data_termino) entries.push(['Data Término', formatarDataExtenso(d.data_termino)]);
    if (d.data_retorno) entries.push(['Data Retorno', formatarDataExtenso(d.data_retorno)]);
    if (d.dias) entries.push(['Dias', String(d.dias)]);
    if (d.conjuge_nome) entries.push(['Cônjuge', d.conjuge_nome]);
    if (d.falecido_nome) entries.push(['Falecido(a)', d.falecido_nome]);
    if (d.origem) entries.push(['Origem', d.origem]);
    if (d.destino) entries.push(['Destino', d.destino]);
    if (d.curso_nome) entries.push(['Curso', d.curso_nome]);
    if (d.missao_descricao) entries.push(['Missão', d.missao_descricao]);
    setOriginalActEntries(entries);
  }, [registroEdicao]);

  useEffect(() => {
    if (!militarOpcional) setTextoEditadoManualmente(false);
  }, [formData.tipo_registro, formData.militar_id, templateAtivoSelecionado?.id, militarOpcional]);

  useEffect(() => {
    if (!selectedFerias || !militarIdSelecionado) return;
    if (String(selectedFerias.militar_id || '') !== militarIdSelecionado) {
      setSelectedFerias(null);
      setOperacaoFeriasSelecionada(null);
      setFormData(prev => (prev.ferias_id ? { ...prev, ferias_id: '' } : prev));
    }
  }, [militarIdSelecionado, selectedFerias]);

  useEffect(() => {
    if (!deveCarregarPublicacoes || !publicacoesMilitarCarregadas || fetchingPublicacoesMilitar) return;
    const publicacaoId = formData.publicacao_referencia_id;
    if (!publicacaoId) return;
    const publicacaoExiste = publicacoesMilitar.some(p => p.id === publicacaoId);
    if (publicacaoExiste) return;
    setFormData(prev => ({
      ...prev,
      publicacao_referencia_id: '',
      publicacao_referencia_origem_tipo: '',
      publicacao_referencia_tipo_label: '',
      publicacao_referencia_numero_bg: '',
      publicacao_referencia_data_bg: '',
      publicacao_referencia_nota: '',
    }));
  }, [
    deveCarregarPublicacoes,
    fetchingPublicacoesMilitar,
    formData.publicacao_referencia_id,
    publicacoesMilitar,
    publicacoesMilitarCarregadas,
  ]);

  useEffect(() => {
    if (!deveCarregarAtestados || !atestadosMilitarCarregados || fetchingAtestadosMilitar) return;
    const idsElegiveis = new Set(atestadosMilitar.map(a => a.id));

    setFormData(prev => {
      let next = prev;
      if (prev.atestado_homologado_id && !idsElegiveis.has(prev.atestado_homologado_id)) {
        next = { ...next, atestado_homologado_id: '' };
      }
      if (Array.isArray(prev.atestados_jiso_ids) && prev.atestados_jiso_ids.some(id => !idsElegiveis.has(id))) {
        next = { ...next, atestados_jiso_ids: prev.atestados_jiso_ids.filter(id => idsElegiveis.has(id)) };
      }
      return next;
    });
  }, [
    atestadosMilitar,
    atestadosMilitarCarregados,
    deveCarregarAtestados,
    fetchingAtestadosMilitar,
  ]);

  useEffect(() => {
    if (textoEditadoManualmente && formData.texto_publicacao) return;

    if (tipoRPDeProcedimento(formData.tipo_registro) || formData.tipo_registro === DESIGNACAO_PROVISORIA) {
      if (isEditing) return;
      const textoGerado = formData.tipo_registro === DESIGNACAO_PROVISORIA
        ? (templateAtivoSelecionado?.template
          ? aplicarTemplate(
            templateAtivoSelecionado.template,
            montarVariaveisTemplateRP({
              formData,
              militar: militarSelecionado,
              user,
              publicacoesDisponiveis: publicacoesMilitar,
              atestadosDisponiveis: atestadosMilitar,
              medicosDisponiveis: medicosDisponiveisRP,
            }),
          )
          : montarTextoDesignacaoProvisoria(formData))
        : origemValida
          ? montarTextoProcedimento(procedimentoOrigem, formData.tipo_registro, prazoOrigem, Boolean(formData.doems_arquivo), formData)
          : '';
      setFormData((prev) => prev.texto_publicacao === textoGerado ? prev : { ...prev, texto_publicacao: textoGerado });
      return;
    }

    if (!templateAtivoSelecionado?.template) return;
    if (!formData.tipo_registro || !moduloAtual) return;

    // Se for DOEMS, não aplicar template (o texto é manual ou colado)
    if (isRegistroPublicacaoDOEMS) return;

    // Guard: para "Homologação de Atestado", aguardar a query do médico vinculado resolver
    // antes de gerar o texto, evitando que {{medico_crm}} fique como placeholder literal.
    if (
      formData.tipo_registro === 'Homologação de Atestado'
      && atestadoHomologadoSelecionado?.medico_id
      && !medicoAtestadoSelecionado
    ) {
      return;
    }

    const textoGerado = aplicarTemplate(
      templateAtivoSelecionado.template,
      montarVariaveisTemplateRP({
        formData,
        militar: militarSelecionado,
        user,
        publicacoesDisponiveis: publicacoesMilitar,
        atestadosDisponiveis: atestadosMilitar,
        medicosDisponiveis: medicosDisponiveisRP,
      }),
    );

    setFormData((prev) => {
      if (prev.texto_publicacao === textoGerado) return prev;
      return { ...prev, texto_publicacao: textoGerado };
    });
  }, [
    templateAtivoSelecionado?.id,
    templateAtivoSelecionado?.template,
    formData,
    formData.tipo_registro,
    moduloAtual,
    militarSelecionado,
    textoEditadoManualmente,
    user,
    atestadoHomologadoSelecionado?.id,
    atestadoHomologadoSelecionado?.medico_id,
    medicoAtestadoSelecionado,
    atestadosMilitar,
    medicosDisponiveisRP,
    isEditing,
    origemValida,
    procedimentoOrigem,
    prazoOrigem,
  ]);

  const handleChange = (name, value) => {
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleMilitarSelect = (data) => {
    setFormData(prev => ({ ...prev, ...data }));
  };

  const handleFeriasSelect = (ferias) => {
    setSelectedFerias(ferias);
    if (ferias) {
      setFormData(prev => ({ ...prev, ferias_id: ferias.id }));
      setOperacaoFeriasSelecionada(livroOperacaoFerias);
    }
  };

  const handleTipoSelect = (tipo) => {
    setSelectedTipo(tipo);
    setFormData(prev => ({
      ...prev,
      tipo_registro: tipo.value,
      ...(prev.tipo_registro !== tipo.value ? {
        folha_oficiais_classificacao: 'automatico',
        folha_oficiais_posto_punicao: '',
      } : {}),
    }));
    setTipoSearch('');
  };

  const handleDoemsFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingDoems(true);
    try {
      const anexo = await enviarAnexoPublicacao(file);
      setFormData(prev => ({ ...prev, ...anexo }));
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (error) {
      toast({
        variant: 'destructive',
        title: 'Falha no upload',
        description: 'Não foi possível carregar o arquivo do DOEMS.',
      });
    } finally {
      setUploadingDoems(false);
    }
  };

  const handleRemoveDoemsFile = () => {
    setFormData(prev => ({
      ...prev,
      doems_arquivo: '',
      doems_arquivo_bucket: '',
      doems_arquivo_path: '',
      doems_arquivo_nome: '',
      doems_arquivo_mime: '',
    }));
    if (fileInputRef.current) fileInputRef.current.value = '';
  };


  const saveMutation = useMutation({
    mutationFn: async (data) => {
      const modulo = getModuloByTipo(data.tipo_registro, tiposCustom);
      const isLivro = modulo === MODULO_LIVRO;

      const payloadLivro = {
        ...data,
        origem: data.origem || 'Manual',
      };

      const { tipo_registro, ...exOfficioBase } = data;
      const payloadExOfficio = {
        ...exOfficioBase,
        tipo: tipo_registro || data.tipo || '',
        ...(procedimentoId ? {
          procedimento_id: procedimentoId,
          ...(procedimentoPrazoId ? { procedimento_prazo_id: procedimentoPrazoId } : {}),
        } : {}),
        data_publicacao: tipo_registro === 'Registro de Publicação DOEMS'
          ? data.data_registro
          : exOfficioBase.data_publicacao || data.data_registro || '',
        status: exOfficioBase.status || 'Aguardando Nota',
      };
      const metadataRender = buildTemplateRenderMetadata({
        template: templateAtivoSelecionado,
        modulo: isLivro ? 'Livro' : 'Publicação',
        user,
        sourceOfTruth: TEMPLATE_GOVERNANCA.source_of_truth,
      });
      if (metadataRender && !tipoRPDeProcedimento(data.tipo_registro) && data.tipo_registro !== DESIGNACAO_PROVISORIA) {
        payloadLivro.render_metadata = metadataRender;
        payloadExOfficio.render_metadata = metadataRender;
      }

      if (isEditing) {
        const moduloPersistencia = moduloOrigemEdicao === 'Livro' ? MODULO_LIVRO : MODULO_EX_OFFICIO;
        const entityName = nomeEntidadePorModulo(moduloPersistencia);
        const registroAtual = registroEdicao || {};
        const payloadAtualizacaoBase = moduloPersistencia === MODULO_LIVRO ? payloadLivro : payloadExOfficio;
        const registroDestino = { ...registroAtual, ...payloadAtualizacaoBase };
        const statusAntes = normalizarStatusPublicacao(registroAtual.status_calculado || registroAtual.status_publicacao || registroAtual.status) || calcularStatusPublicacaoRegistro(registroAtual);
        const statusDepois = normalizarStatusPublicacao(registroDestino.status_calculado || registroDestino.status_publicacao || registroDestino.status) || calcularStatusPublicacaoRegistro(registroDestino);
        const houveMudancaStatus = statusAntes !== statusDepois;

        const eventoEdicao = criarEventoAuditoriaPublicacao({
          registro: {
            ...registroAtual,
            id: registroId,
            origem_tipo: moduloPersistencia === MODULO_LIVRO ? 'livro' : 'ex-officio',
          },
          evento: houveMudancaStatus ? EVENTO_AUDITORIA_PUBLICACAO.MUDANCA_STATUS : EVENTO_AUDITORIA_PUBLICACAO.EDICAO,
          usuario: user,
          resumo: houveMudancaStatus
            ? `Mudança de status na edição: ${statusAntes} → ${statusDepois}.`
            : montarResumoEdicaoCamposPublicacao(registroAtual, registroDestino),
          estadoAnterior: statusAntes,
          estadoNovo: statusDepois,
          antes: extrairSnapshotPublicacao(registroAtual),
          depois: extrairSnapshotPublicacao(registroDestino),
        });

        return atualizarEscopado(entityName, registroId, {
          ...payloadAtualizacaoBase,
          historico_publicacao: anexarEventoAuditoriaPublicacao(registroAtual, eventoEdicao),
        });
      }

      if (isLivro) {
        const criado = await criarEscopado('RegistroLivro', payloadLivro);
        const eventoCriacao = criarEventoAuditoriaPublicacao({
          registro: { ...criado, origem_tipo: 'livro' },
          evento: EVENTO_AUDITORIA_PUBLICACAO.CRIACAO,
          usuario: user,
          resumo: 'Criação de registro no módulo Livro.',
          estadoAnterior: null,
          estadoNovo: normalizarStatusPublicacao(criado.status_calculado || criado.status_publicacao || criado.status) || calcularStatusPublicacaoRegistro(criado),
          antes: null,
          depois: extrairSnapshotPublicacao(criado),
        });
        await atualizarEscopado('RegistroLivro', criado.id, {
          historico_publicacao: anexarEventoAuditoriaPublicacao(criado, eventoCriacao),
        });
        return criado;
      }

      if (procedimentoId && aceitaPublicacaoSemMilitar(data.tipo_registro)) {
        return criarPublicacaoProcedimento(payloadExOfficio, user);
      }

      const criado = await criarEscopado('PublicacaoExOfficio', payloadExOfficio);
      const eventoCriacao = criarEventoAuditoriaPublicacao({
        registro: { ...criado, origem_tipo: 'ex-officio' },
        evento: EVENTO_AUDITORIA_PUBLICACAO.CRIACAO,
        usuario: user,
        resumo: 'Criação de publicação.',
        estadoAnterior: null,
        estadoNovo: normalizarStatusPublicacao(criado.status_calculado || criado.status_publicacao || criado.status) || calcularStatusPublicacaoRegistro(criado),
        antes: null,
        depois: extrairSnapshotPublicacao(criado),
      });
      await atualizarEscopado('PublicacaoExOfficio', criado.id, {
        historico_publicacao: anexarEventoAuditoriaPublicacao(criado, eventoCriacao),
      });

      const isApostila = String(criado?.tipo || payloadExOfficio?.tipo || '').trim() === 'Apostila';
      if (isApostila) {
        const { refId, origemTipo } = resolverReferenciaApostila(data, criado);
        if (refId) {
          const candidatosOrigem = [origemTipo, 'livro', 'ex-officio', 'atestado']
            .filter(Boolean)
            .filter((tipo, idx, arr) => arr.indexOf(tipo) === idx);

          const resolverRegistroPorOrigem = async (tipo) => {
            const entityNameOriginal = tipo === 'livro' ? 'RegistroLivro' : tipo === 'atestado' ? 'Atestado' : 'PublicacaoExOfficio';
            if (tipo === 'atestado') {
              const [original] = await base44.entities.Atestado.filter({ id: refId });
              return original ? { entityNameOriginal, original } : null;
            }
            const bundle = await fetchScopedPublicacoesBundle({
              purpose: 'REGISTRO_RP',
              ...(tipo === 'livro' ? { registroLivroId: refId } : { publicacaoId: refId }),
            });
            const original = tipo === 'livro' ? bundle?.registrosLivro?.[0] : bundle?.publicacoesExOfficio?.[0];
            return original ? { entityNameOriginal, original } : null;
          };

          let alvoOriginal = null;
          for (const tipo of candidatosOrigem) {
            alvoOriginal = await resolverRegistroPorOrigem(tipo);
            if (alvoOriginal) break;
          }

          if (alvoOriginal?.original) {
            await atualizarEscopado(
              alvoOriginal.entityNameOriginal,
              refId,
              montarPayloadOriginalApostilada(criado.id),
            );
          }
        }
      }
      return criado;
    },
    onSuccess: async (resultado, payload) => {
      const refIdApostila = String(resultado?.publicacao_referencia_id || payload?.publicacao_referencia_id || '').trim();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['registro-rp-lista'] }),
        queryClient.invalidateQueries({ queryKey: ['registros-livro'] }),
        queryClient.invalidateQueries({ queryKey: ['publicacoes-ex-officio'] }),
        queryClient.invalidateQueries({ queryKey: ['publicacoes-lista'] }),
        queryClient.invalidateQueries({ queryKey: ['registros-militar-registros'] }),
        queryClient.invalidateQueries({ queryKey: ['folha-alteracao-promocao'] }),
        queryClient.invalidateQueries({ queryKey: ['procedimento-administrativo'] }),
        queryClient.invalidateQueries({ queryKey: ['militares'] }),
        queryClient.invalidateQueries({ queryKey: ['punicoes-disciplinares'] }),
        ...(refIdApostila ? [queryClient.invalidateQueries({ queryKey: ['publicacao', refIdApostila] })] : []),
      ]);
      tokenIdempotenciaRef.current = crypto.randomUUID();
      toast({
        title: 'Registro salvo com sucesso',
        description: isEditing ? 'As alterações foram persistidas.' : 'Novo registro de publicação criado.',
      });
      navigate(destinoRetorno);
    },
    onError: (error) => {
      // Nota já usada por outra publicação: mostra o registro existente e o
      // caminho para abri-lo, em vez de um erro genérico.
      if (error?.code === 'NOTA_DUPLICADA' && error?.existente) {
        setConflitoNota({ mensagem: error.message, existente: error.existente });
        return;
      }
      toast({
        variant: 'destructive',
        title: 'Falha ao salvar registro RP',
        description: error?.message || 'Não foi possível salvar o registro. Tente novamente.',
      });
    },
    onSettled: () => {
      isSubmittingRef.current = false;
    },
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    if (step !== 4) return;
    if (procedimentoId && (!origemValida || formData.tipo_registro !== tipoProcedimentoRP)) return;
    if ((tipoRPDeProcedimento(formData.tipo_registro) || formData.tipo_registro === DESIGNACAO_PROVISORIA)
      && !formData.texto_publicacao?.trim()) {
      toast({ title: 'Informe o texto da publicação.', variant: 'destructive' });
      return;
    }
    if (isSubmittingRef.current || saveMutation.isPending) return;

    const moduloValidacao = getModuloByTipo(formData.tipo_registro, tiposCustom);
    const templateAtivoNoSubmit = getTemplateAtivoPorTipo(
      getTipoTemplatePublicacaoAtestado(formData.tipo_registro, atestadoHomologadoSelecionado),
      moduloValidacao,
      templatesAtivos,
      contextoTemplate,
    );
    const templateObrigatorioAusenteNoSubmit =
      tipoExigeTemplate(formData.tipo_registro) && !templateAtivoNoSubmit;

    const conflitoTemplateNoSubmit = getConflitoTemplatePorTipo(
      getTipoTemplatePublicacaoAtestado(formData.tipo_registro, atestadoHomologadoSelecionado),
      templatesAtivos,
    );

    if (templateObrigatorioAusenteNoSubmit) return;
    if (!usaTextoProcedimento && conflitoTemplateNoSubmit.temConflito) return;
    const acaoObrigatoria = isEditing
      ? 'editar_publicacoes'
      : formData.tipo_registro === 'Apostila'
        ? 'apostilar_publicacao'
        : formData.tipo_registro === 'Tornar sem Efeito'
          ? 'tornar_sem_efeito_publicacao'
          : 'adicionar_publicacoes';
    if (!canAccessAction(acaoObrigatoria)) {
      alert(`Ação negada: permissão necessária ${acaoObrigatoria}.`);
      return;
    }

    // Lote Trava Emergencial — escopo de escrita
    const militaresAlvo = militarOpcional
      ? [...new Set([registroEdicao?.militar_id, formData.militar_id].filter(Boolean))]
      : [registroEdicao?.militar_id || formData.militar_id];
    const escopoNegado = militaresAlvo.map(validarEscopoMilitar).find((escopo) => !escopo.permitido);
    if (escopoNegado) {
      alert(escopoNegado.motivo);
      return;
    }

    const informouBg =
      String(formData.nota_para_bg || '').trim() ||
      String(formData.numero_bg || '').trim() ||
      String(formData.data_bg || '').trim();

    if (informouBg && !canPublicarBg) {
      alert('Ação negada: você não tem permissão para informar dados de BG.');
      return;
    }

    const registroAtual = registroEdicao
      ? {
        ...registroEdicao,
        status: registroEdicao.status || registroEdicao.status_publicacao || statusCalculadoFormulario,
      }
      : null;
    const registroDestino = { ...formData, status: statusCalculadoFormulario };
    const validacaoTransicao = validarPayloadPublicacao({ registroAtual: registroAtual ?? {}, registroDestino });
    if (!validacaoTransicao.valido) {
      if (registroEdicao?.id) {
        const moduloPersistencia = moduloOrigemEdicao === 'Livro' ? MODULO_LIVRO : MODULO_EX_OFFICIO;
        const entityNameBloqueio = nomeEntidadePorModulo(moduloPersistencia);
        const eventoBloqueio = criarEventoAuditoriaPublicacao({
          registro: {
            ...registroEdicao,
            id: registroEdicao.id,
            origem_tipo: moduloPersistencia === MODULO_LIVRO ? 'livro' : 'ex-officio',
          },
          evento: EVENTO_AUDITORIA_PUBLICACAO.BLOQUEIO,
          usuario: user,
          resumo: validacaoTransicao.motivo || 'Transição inválida de status para publicação.',
          estadoAnterior: normalizarStatusPublicacao(registroAtual?.status_calculado || registroAtual?.status_publicacao || registroAtual?.status) || calcularStatusPublicacaoRegistro(registroAtual || {}),
          estadoNovo: normalizarStatusPublicacao(registroDestino?.status_calculado || registroDestino?.status_publicacao || registroDestino?.status) || calcularStatusPublicacaoRegistro(registroDestino || {}),
          antes: extrairSnapshotPublicacao(registroAtual || {}),
          depois: extrairSnapshotPublicacao(registroDestino || {}),
          metadata: { bloqueio_tipo: 'transicao_invalida' },
        });
        atualizarEscopado(entityNameBloqueio, registroEdicao.id, {
          historico_publicacao: anexarEventoAuditoriaPublicacao(registroEdicao, eventoBloqueio),
        }).catch((erroAuditoria) => {
          console.error('Falha ao registrar bloqueio de transição de publicação:', erroAuditoria);
        });
      }
      alert(validacaoTransicao.motivo || 'Transição inválida de status para publicação.');
      return;
    }

    const diasNormalizado = normalizarNumeroOpcional(formData.dias);
    const diasPunicaoNormalizado = normalizarNumeroOpcional(formData.dias_punicao);
    const payload = {
      ...formData,
      status: statusCalculadoFormulario,
      ...(Object.keys(camposCustom).length > 0 ? { campos_custom: camposCustom } : {}),
    };
    if (militarOpcional) {
      delete payload.militares_ids;
      delete payload.militares_vinculados;
    }
    if (formData.tipo_registro === TIPO_TRABALHO_PROFISSIONAL &&
        (!payload.trabalho_profissional_titulo?.trim() || !payload.texto_publicacao?.trim())) {
      alert('Informe o título do trabalho e o texto de publicação.');
      return;
    }
    if (formData.tipo_registro !== TIPO_TRABALHO_PROFISSIONAL) delete payload.trabalho_profissional_titulo;
    if (isRegistroPublicacaoDOEMS && (!payload.data_registro || !payload.doems_edicao_numero?.trim() ||
        !payload.subtipo_geral?.trim() || !payload.texto_publicacao?.trim())) {
      alert('Informe a data, a edição, o subtipo e o texto da publicação no DOEMS.');
      return;
    }
    if (PLACEHOLDER_RESIDUAL_REGEX.test(String(payload.texto_publicacao || ''))) {
      alert(PLACEHOLDER_RESIDUAL_MENSAGEM);
      return;
    }
    if (diasNormalizado === undefined) delete payload.dias;
    else payload.dias = diasNormalizado;

    if (diasPunicaoNormalizado === undefined) delete payload.dias_punicao;
    else payload.dias_punicao = diasPunicaoNormalizado;

    // Se for DOEMS, garantir que campos de arquivo vazios não quebrem o backend (embora opcionais)
    // No fluxo DOEMS, link e anexo não são necessários.
    if (isRegistroPublicacaoDOEMS) {
      if (!payload.doems_link) delete payload.doems_link;
      if (!payload.doems_arquivo) {
        delete payload.doems_arquivo;
        delete payload.doems_arquivo_bucket;
        delete payload.doems_arquivo_path;
        delete payload.doems_arquivo_nome;
        delete payload.doems_arquivo_mime;
      }
    }

    if (!isEditing) {
      payload.token_idempotencia = tokenIdempotenciaRef.current;
    }

    isSubmittingRef.current = true;
    saveMutation.mutate(payload);
  };

  const canAdvanceFromStep1 = !!formData.tipo_registro && !templateObrigatorioAusente && !hasTemplateConflict;
  const canAdvanceFromStep2 = (militarOpcional || Boolean(formData.militar_id))
    && (tipoProcedimentoRP !== TIPOS_RP_PROCEDIMENTO.designacao || formData.militar_id === procedimentoOrigem?.encarregado_id);
  const canAdvanceFromStep3 = !!formData.data_registro && (
    formData.tipo_registro !== DESIGNACAO_PROVISORIA || Boolean(formData.funcao?.trim() && formData.data_designacao)
  ) && (formData.tipo_registro !== TIPO_TRABALHO_PROFISSIONAL || Boolean(formData.trabalho_profissional_titulo?.trim()));
  const estadosCarregamentoRP = [
    fetchingRegistro ? 'Atualizando registro em edição' : null,
    (fetchingTiposCustom || fetchingTemplatesAtivos) ? 'Atualizando catálogo de tipos/templates' : null,
    carregandoMilitar ? 'Carregando militar selecionado' : null,
    carregandoFerias ? 'Férias: carregamento delegado ao seletor com escopo resolvido' : null,
    carregandoAtestados ? 'Carregando atestados do militar' : null,
    carregandoPublicacoes ? 'Carregando publicações do militar' : null,
    erroParcialCarregamento ? 'Erro parcial em uma fonte de dados; os demais blocos permanecem isolados' : null,
    militarAusente ? 'Militar selecionado não foi encontrado no escopo atual' : null,
    atestadosAusentes ? 'Nenhum atestado elegível encontrado após o carregamento' : null,
    publicacoesAusentes ? 'Nenhuma publicação elegível encontrada após o carregamento' : null,
  ].filter(Boolean);

  if (!loadingUser && isAccessResolved && !hasAccess) {
    return <AccessDenied modulo="Registro de Publicações" />;
  }

  if (!loadingUser && isAccessResolved && !canAcessarFormulario) {
    return <AccessDenied modulo={isEditing ? 'Editar Publicações' : 'Criar Publicações'} />;
  }

  const carregandoCatalogoInicial = canRunScopedQueries && (loadingTiposCustom || loadingTemplatesAtivos);

  if (loadingUser || carregandoCatalogoInicial || (isEditing && loadingRegistro)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="w-8 h-8 border-4 border-[#1e3a5f] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (procedimentoId && origemProcedimento.isPending) {
    return <p className="p-8 text-center" role="status">Carregando procedimento...</p>;
  }
  if (procedimentoId && !origemValida) {
    return (
      <div className="space-y-3 p-8 text-center" role="alert">
        <p>Não foi possível abrir este ato. Confira a portaria, a prorrogação e as permissões do procedimento.</p>
        <Button onClick={() => navigate(destinoRetorno)}>Voltar a Procedimentos</Button>
      </div>
    );
  }

  if ((!isEditing && searchParams.get('coletiva') === '1' && !procedimentoId) || registroEdicao?.coletiva === true) {
    const tiposColetivos = [...new Map([...RP_TIPOS_BASE, ...getTiposRPFiltrados({ tiposCustom, templatesAtivos, tipoAtualEdicao: registroEdicao?.tipo }), { value: 'Elogio Coletivo', label: 'Elogio Coletivo' }].map(t => [t.value, t])).values()].filter((tipo) => !tipoRPDeProcedimento(tipo.value) && tipo.value !== DESIGNACAO_PROVISORIA).sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
    return <NotaColetivaForm key={registroEdicao?.id || 'nova-coletiva'} registro={registroEdicao} canAccessAction={canAccessAction} tipos={tiposColetivos} />;
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-4xl px-4 py-8">
        {/* Header */}
        <div className="mb-6 flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => navigate(destinoRetorno)}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <BookOpenText className="h-3.5 w-3.5" /> RP — Registro de Publicações
            </div>
            <h1 className="text-2xl font-bold text-[#1e3a5f]">
              {isEditing ? 'Editar Registro' : procedimentoId ? selectedTipo?.label || 'Nova publicação do procedimento' : 'Novo Registro'}
            </h1>
            {!isEditing && !procedimentoId && canAdicionarPublicacoes && <Button type="button" variant="outline" className="mt-3" onClick={() => navigate('/CadastrarRegistroRP?coletiva=1')}>Criar nota coletiva</Button>}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              {[
                { id: 1, label: 'Tipo' },
                { id: 2, label: militarOpcional ? 'Militar (opcional)' : 'Militar' },
                { id: 3, label: 'Registro' },
                { id: 4, label: 'Finalização' },
              ].map(item => {
                const isActive = step === item.id;
                const isDone = step > item.id;

                return (
                  <div
                    key={item.id}
                    className={`flex items-center gap-2 rounded-full px-3 py-1.5 ${
                      isActive
                        ? 'bg-[#1e3a5f] text-white'
                        : isDone
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/80 text-xs font-bold text-inherit">
                      {item.id}
                    </span>
                    <span className="font-medium">{item.label}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {estadosCarregamentoRP.length > 0 && (
            <div
              className={`rounded-xl border px-4 py-3 text-sm shadow-sm ${erroParcialCarregamento ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-blue-200 bg-blue-50 text-blue-900'}`}
              role={erroParcialCarregamento ? 'alert' : 'status'}
            >
              <p className="font-semibold">Estado do carregamento do RP</p>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {estadosCarregamentoRP.map(estado => (
                  <li key={estado}>{estado}</li>
                ))}
              </ul>
            </div>
          )}

          {step === 1 && (
            <>
              <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm lg:p-7">
                <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <h2 className="text-base font-semibold text-[#1e3a5f]">Tipo de Registro</h2>
                    <p className="text-sm text-slate-500">
                      Selecione o tipo para continuar o cadastro. Use a busca para localizar rapidamente o registro desejado.
                    </p>
                  </div>
                  {!selectedTipo && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
                      {tiposFiltradosBusca.length} tipo{tiposFiltradosBusca.length !== 1 ? 's' : ''} disponível{tiposFiltradosBusca.length !== 1 ? 'eis' : ''}
                    </div>
                  )}
                </div>

                {selectedTipo ? (
                  <div className="flex flex-col gap-3 rounded-xl border border-[#1e3a5f]/20 bg-[#1e3a5f]/5 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="font-semibold text-[#1e3a5f]">{selectedTipo.label}</p>
                      <p className="text-xs text-slate-500">{selectedTipo.grupo} · {selectedTipo.modulo === MODULO_LIVRO ? 'Livro' : 'Publicação'}</p>
                    </div>
                    {((!isEditing && !procedimentoId) || permitirAjusteTipoLegadoPublicado) && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="self-start sm:self-auto"
                        onClick={() => {
                          setSelectedTipo(null);
                          setFormData(prev => ({ ...prev, tipo_registro: '' }));
                        }}
                      >
                        {permitirAjusteTipoLegadoPublicado ? 'Ajustar tipo legado' : 'Alterar'}
                      </Button>
                    )}
                  </div>
                ) : (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70">
                    <div className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 px-4 py-4 backdrop-blur sm:px-5">
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <Input
                          value={tipoSearch}
                          onChange={e => setTipoSearch(e.target.value)}
                          placeholder="Buscar tipo de registro..."
                          className="h-11 border-slate-300 bg-white pl-9"
                        />
                      </div>
                    </div>

                    <div className="max-h-[32rem] overflow-y-auto px-4 py-4 sm:px-5">
                      <div className="space-y-5">
                        {Object.entries(tiposAgrupados).map(([grupo, tipos]) => (
                          <section key={grupo} className="space-y-3">
                            <div className="flex items-center gap-3">
                              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">{grupo}</p>
                              <div className="h-px flex-1 bg-slate-200" />
                              <span className="rounded-full bg-white px-2 py-1 text-[11px] font-medium text-slate-500">
                                {tipos.length}
                              </span>
                            </div>
                            <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                              {tipos.map(tipo => (
                                <button
                                  key={tipo.value}
                                  type="button"
                                  onClick={() => handleTipoSelect(tipo)}
                                  className="group rounded-xl border border-slate-200 bg-white px-4 py-3 text-left transition hover:border-[#1e3a5f]/40 hover:bg-[#1e3a5f]/5 hover:shadow-sm"
                                >
                                  <div className="flex items-start justify-between gap-3">
                                    <span className="text-sm font-semibold text-slate-800">{tipo.label}</span>
                                    <span className="whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500 group-hover:bg-white">
                                      {tipo.modulo === MODULO_LIVRO ? 'Livro' : 'Publicação'}
                                    </span>
                                  </div>
                                </button>
                              ))}
                            </div>
                          </section>
                        ))}
                        {tiposFiltradosBusca.length === 0 && (
                          <p className="py-8 text-center text-sm text-slate-400">Nenhum tipo encontrado.</p>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {templateObrigatorioAusente && (
                <div
                  className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900 shadow-sm"
                  role="alert"
                >
                  Template obrigatório não encontrado para este tipo de registro. Cadastre um template antes de continuar.
                </div>
              )}

              {hasTemplateConflict && (
                <div
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-900 shadow-sm"
                  role="alert"
                >
                  {TEMPLATE_CONFLITO_MENSAGEM}
                </div>
              )}

              <div className="flex justify-end gap-3">
                <Button type="button" variant="outline" onClick={() => navigate(destinoRetorno)}>
                  Cancelar
                </Button>
                <Button
                  type="button"
                  className="bg-[#1e3a5f] hover:bg-[#2d4a6f]"
                  disabled={!canAdvanceFromStep1}
                  onClick={() => {
                    if (!canAdvanceFromStep1) return;
                    setStep(2);
                  }}
                >
                  Avançar
                </Button>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
                <h2 className="mb-4 text-base font-semibold text-[#1e3a5f]">{militarOpcional ? 'Militar a mencionar (opcional)' : 'Militar'}</h2>
                {militarOpcional && (
                  <p className="mb-3 text-sm text-slate-500">
                    Selecione um militar se ele deve constar nesta publicação. Você pode avançar com o campo vazio.
                  </p>
                )}
                <MilitarSelector
                  value={formData.militar_id}
                  onChange={handleChange}
                  onMilitarSelect={handleMilitarSelect}
                  opcional={militarOpcional}
                />
                {tipoProcedimentoRP === TIPOS_RP_PROCEDIMENTO.designacao && !canAdvanceFromStep2 && (
                  <p className="mt-2 text-sm text-slate-600">Selecione o encarregado cadastrado no PAD.</p>
                )}
              </div>

              <div className="flex justify-end gap-3">
                <Button type="button" variant="outline" onClick={() => setStep(1)}>
                  Voltar
                </Button>
                <Button
                  type="button"
                  className="bg-[#1e3a5f] hover:bg-[#2d4a6f]"
                  disabled={!canAdvanceFromStep2}
                  onClick={() => {
                    if (isRegistroPublicacaoDOEMS) {
                      setStep(4);
                    } else {
                      setStep(3);
                    }
                  }}
                >
                  {militarOpcional && !formData.militar_id ? 'Avançar sem militar' : 'Avançar'}
                </Button>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              {selectedTipo && moduloAtual === MODULO_LIVRO && (
                <RPSpecificFieldsLivro
                  tipoRegistro={formData.tipo_registro}
                  formData={formData}
                  handleChange={handleChange}
                  selectedFerias={selectedFerias}
                  handleFeriasSelect={handleFeriasSelect}
                  livroOperacaoFerias={livroOperacaoFerias}
                  operacaoFeriasSelecionada={operacaoFeriasSelecionada}
                  formatarDataExtenso={formatarDataExtenso}
                  isEditing={isEditing}
                  registroEdicao={registroEdicao}
                  originalActEntries={originalActEntries}
                />
              )}

              {selectedTipo && moduloAtual === MODULO_EX_OFFICIO && (
                <RPSpecificFieldsExOfficio
                  tipoRegistro={formData.tipo_registro}
                  formData={formData}
                  handleChange={handleChange}
                  camposCustom={camposCustom}
                  setCamposCustom={setCamposCustom}
                  tiposCustom={tiposCustom}
                  atestadosMilitar={atestadosMilitar}
                  todasPublicacoesFormatadas={publicacoesMilitar}
                  publicacoesElegiveis={publicacoesMilitar}
                  formatarDataExtenso={formatarDataExtenso}
                  onEditarTextoManualmente={() => setTextoEditadoManualmente(true)}
                />
              )}

              {!isRegistroPublicacaoDOEMS && (
                <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
                  <h2 className="mb-4 text-base font-semibold text-[#1e3a5f]">Dados do Registro</h2>
                  {formData.tipo_registro === TIPO_TRABALHO_PROFISSIONAL && (
                    <FormField label="Título do trabalho profissional" name="trabalho_profissional_titulo"
                      value={formData.trabalho_profissional_titulo} onChange={handleChange} className="mb-4" required />
                  )}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField
                      label={moduloAtual === MODULO_EX_OFFICIO ? 'Data da publicação' : 'Data do Registro'}
                      name="data_registro"
                      value={formData.data_registro}
                      onChange={handleChange}
                      type="date"
                      required
                    />
                    <div>
                      <Label className="text-sm font-medium text-slate-700">Status</Label>
                      <div className="mt-1.5 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-700">
                        {statusCalculadoFormulario}
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        O status é calculado automaticamente pela máquina de estados (Nota/BG).
                      </p>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-3">
                <Button type="button" variant="outline" onClick={() => setStep(2)}>
                  Voltar
                </Button>
                <Button
                  type="button"
                  className="bg-[#1e3a5f] hover:bg-[#2d4a6f]"
                  disabled={!canAdvanceFromStep3}
                  onClick={() => setStep(4)}
                >
                  Avançar
                </Button>
              </div>
            </>
          )}

          {step === 4 && (
            <>
              <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
                <h2 className="mb-4 text-base font-semibold text-[#1e3a5f]">
                  {isRegistroPublicacaoDOEMS ? 'Dados da Publicação DOEMS' : 'Finalização'}
                </h2>

                {formData.militar_id && !tipoRPDeProcedimento(formData.tipo_registro) &&
                  !['Apostila', 'Tornar sem Efeito'].includes(formData.tipo_registro) && (
                    <RPFolhaOficiaisCampos formData={formData} handleChange={handleChange} />
                  )}
                {isRegistroPublicacaoDOEMS ? (
                  <div className="space-y-4">
                    <div className="mb-4 rounded-lg bg-blue-50 p-4 text-sm text-blue-800 border border-blue-100">
                      Esta publicação já ocorreu externamente no Diário Oficial. Preencha os dados abaixo para registro no histórico do militar.
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <FormField
                        label="Data da publicação"
                        name="data_registro"
                        value={formData.data_registro}
                        onChange={handleChange}
                        type="date"
                        required
                      />
                      <FormField
                        label="Subtipo do DOEMS"
                        name="subtipo_geral"
                        value={formData.subtipo_geral}
                        onChange={handleChange}
                        type="select"
                        options={subtiposOptions}
                        required
                      />
                      <FormField
                        label="Edição/Número do DOEMS"
                        name="doems_edicao_numero"
                        value={formData.doems_edicao_numero}
                        onChange={handleChange}
                        placeholder="Ex: DOEMS nº 11.234"
                        required
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between">
                        <Label className="text-sm font-medium text-slate-700">
                          {isRegistroPublicacaoDOEMS ? 'Texto publicado no DOEMS' : 'Texto publicado'}
                        </Label>
                        {textoEditadoManualmente && (
                          <span className="text-xs font-medium text-amber-700">
                            Texto alterado manualmente
                          </span>
                        )}
                      </div>
                      <Textarea
                        value={formData.texto_publicacao || ''}
                        onChange={e => {
                          setTextoEditadoManualmente(true);
                          handleChange('texto_publicacao', e.target.value);
                        }}
                        className="mt-1.5"
                        rows={6}
                        placeholder="Cole o texto conforme publicado no DOEMS..."
                        required
                      />
                    </div>

                    <div>
                      <Label className="text-sm font-medium text-slate-700">Observações internas</Label>
                      <Textarea
                        value={formData.observacoes || ''}
                        onChange={e => handleChange('observacoes', e.target.value)}
                        className="mt-1.5"
                        rows={2}
                        placeholder="Observações internas..."
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <FormField
                        label="Nota para BG"
                        name="nota_para_bg"
                        value={formData.nota_para_bg}
                        onChange={handleChange}
                        placeholder="Ex: 01"
                      />
                      <FormField
                        label="Número do BG"
                        name="numero_bg"
                        value={formData.numero_bg}
                        onChange={handleChange}
                        placeholder="Ex: 123"
                      />
                      <FormField
                        label="Data do BG"
                        name="data_bg"
                        value={formData.data_bg}
                        onChange={handleChange}
                        type="date"
                      />
                      {moduloAtual === MODULO_EX_OFFICIO && (
                        <FormField
                          label="Edição/número da publicação externa (opcional)"
                          name="doems_edicao_numero"
                          value={formData.doems_edicao_numero}
                          onChange={handleChange}
                          placeholder="Ex: Edição 11.234 ou similar"
                        />
                      )}
                    </div>

                    {moduloAtual === MODULO_EX_OFFICIO && (
                      <div className="space-y-2">
                        <Label className="text-sm font-medium text-slate-700">
                          {tipoRPDeProcedimento(formData.tipo_registro) ? 'Anexo do ato (opcional)' : 'Anexo da publicação externa (opcional)'}
                        </Label>
                        <div className="flex flex-col gap-2">
                          <div className="flex items-center gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => fileInputRef.current?.click()}
                              disabled={uploadingDoems}
                            >
                              {uploadingDoems ? (
                                <div className="h-4 w-4 animate-spin rounded-full border-2 border-slate-400 border-t-transparent" />
                              ) : (
                                <Upload className="mr-2 h-4 w-4" />
                              )}
                              {formData.doems_arquivo ? 'Substituir arquivo' : 'Selecionar arquivo'}
                            </Button>
                            <input
                              type="file"
                              ref={fileInputRef}
                              onChange={handleDoemsFileUpload}
                              className="hidden"
                              accept="application/pdf,image/*"
                            />
                            {formData.doems_arquivo && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="text-red-600 hover:bg-red-50 hover:text-red-700"
                                onClick={handleRemoveDoemsFile}
                              >
                                <Trash2 className="mr-2 h-4 w-4" />
                                Remover
                              </Button>
                            )}
                          </div>
                          {formData.doems_arquivo && (
                            <div className="flex items-center gap-2 text-xs text-slate-500">
                              <FileText className="h-3.5 w-3.5" />
                              <span>{formData.doems_arquivo_nome}</span>
                              <a
                                href={formData.doems_arquivo}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="ml-2 flex items-center text-blue-600 hover:underline"
                              >
                                <Download className="mr-1 h-3 w-3" />
                                Visualizar
                              </a>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {moduloAtual === MODULO_EX_OFFICIO && !tipoRPDeProcedimento(formData.tipo_registro) && (
                      <p className="mt-2 text-xs text-slate-500">
                        Use este campo quando a publicação for uma Publicação Externa no DOEMS. Link e anexo permanecem opcionais.
                      </p>
                    )}

                    <div>
                      <div className="flex items-center justify-between">
                        <Label className="text-sm font-medium text-slate-700">Texto de Publicação</Label>
                        {textoEditadoManualmente && (
                          <span className="text-xs font-medium text-amber-700">
                            Texto alterado manualmente
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500">
                        {formData.tipo_registro === TIPO_TRABALHO_PROFISSIONAL ? 'Informe o texto do ato que reconhece o trabalho.' : usaTextoProcedimento ? 'Revise a redação, a fundamentação e os encaminhamentos antes de salvar.' : TEMPLATE_GOVERNANCA.source_of_truth === TEMPLATE_SOURCE_OF_TRUTH.MANUAL_OVERRIDE
                          ? 'Texto derivado do template com sobrescrita manual.'
                          : 'Texto derivado do template.'}
                      </p>
                      {parseTemplateRenderMetadata(registroEdicao?.render_metadata, registroEdicao?.render_metadata_json)?.rendered_at && (
                        <p className="mt-1 text-[11px] text-slate-500">
                          Gerado via template em {formatDateBR(parseTemplateRenderMetadata(registroEdicao?.render_metadata, registroEdicao?.render_metadata_json).rendered_at)}.
                        </p>
                      )}
                      <Textarea
                        value={formData.texto_publicacao || ''}
                        onChange={e => {
                          setTextoEditadoManualmente(true);
                          handleChange('texto_publicacao', e.target.value);
                        }}
                        className="mt-1.5"
                        rows={4}
                        placeholder="Texto gerado para o BG..."
                      />
                    </div>

                    <div>
                      <Label className="text-sm font-medium text-slate-700">Observações</Label>
                      <Textarea
                        value={formData.observacoes || ''}
                        onChange={e => handleChange('observacoes', e.target.value)}
                        className="mt-1.5"
                        rows={2}
                        placeholder="Observações internas..."
                      />
                    </div>
                  </div>
                )}
              </div>

              {templateObrigatorioAusente && (
                <div
                  className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900 shadow-sm"
                  role="alert"
                >
                  Template obrigatório não encontrado para este tipo de registro. Cadastre um template antes de continuar.
                </div>
              )}

              {hasTemplateConflict && (
                <div
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-900 shadow-sm"
                  role="alert"
                >
                  {TEMPLATE_CONFLITO_MENSAGEM}
                </div>
              )}

              <div className="flex justify-end gap-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    if (isRegistroPublicacaoDOEMS) {
                      setStep(2);
                    } else {
                      setStep(3);
                    }
                  }}
                >
                  Voltar
                </Button>
                <Button
                  type="submit"
                  className="bg-[#1e3a5f] hover:bg-[#2d4a6f]"
                  disabled={saveMutation.isPending || templateObrigatorioAusente || hasTemplateConflict}
                >
                  <Save className="mr-2 h-4 w-4" />
                  {saveMutation.isPending ? 'Salvando...' : isEditing ? 'Salvar Alterações' : 'Salvar'}
                </Button>
              </div>
            </>
          )}
        </form>
      </div>

      <NotaDuplicadaDialog
        open={Boolean(conflitoNota)}
        conflito={conflitoNota?.existente}
        onClose={() => setConflitoNota(null)}
      />
    </div>
  );
}