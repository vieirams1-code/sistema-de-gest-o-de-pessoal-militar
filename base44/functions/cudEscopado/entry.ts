import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { TIPOS_RP_PROCEDIMENTO, TIPOS_RP_SEM_MILITAR } from '../../shared/publicacoesProcedimento.ts';
import {
  ENTIDADES_PUBLICACAO_COM_NOTA,
  buscarPorTokenIdempotencia,
  normalizarNota,
  validarUnicidadeNotaPublicacao,
} from '../../shared/publicacoesUnicidade.ts';
import {
  calcularRenovacaoContrato, contratoDesignacaoDeterminado, lerDataCivilContrato, periodoCobertoPeloContratoDeterminado,
} from '../../shared/contratoDesignacaoVigencia.js';

// =====================================================================
// cudEscopado — Backend Hardening Lote 1
// ---------------------------------------------------------------------
// Função genérica de Create/Update/Delete com validação de escopo
// militar OBRIGATÓRIA antes de qualquer operação asServiceRole.
//
// Allowlist RÍGIDA de entidades. Qualquer entidade fora da allowlist
// é rejeitada com 400. Operações fora de {create, update, delete}
// também rejeitadas.
//
// Regras:
//   - autentica usuário real;
//   - resolve effectiveEmail (somente admins reais podem impersonar);
//   - resolve permissões e escopo via UsuarioAcesso/PerfilPermissao;
//   - identifica militar_id alvo:
//       * create  -> data.militar_id
//       * update  -> registro existente.militar_id (canônico)
//       * delete  -> registro existente.militar_id
//   - bloqueia 403 se militar_id fora do escopo (não-admin);
//   - update: bloqueia troca de militar_id por usuário restrito;
//   - admin: passa em todos os casos, mantendo regras de negócio existentes.
//
// NÃO altera regra de negócio, templates, cálculos, fluxos ou comportamento.
// É apenas um portão de segurança que executa CUD com service role
// quando — e somente quando — o militar_id alvo está no escopo.
// =====================================================================

const RETRY_MAX_ATTEMPTS = 3;
const RETRY_BASE_DELAY_MS = 450;
const RETRY_STATUS = new Set([408, 429, 500, 502, 503, 504]);

const ENTIDADES_PERMITIDAS = new Set([
  'Ferias',
  'PeriodoAquisitivo',
  'Atestado',
  'RegistroLivro',
  'PublicacaoExOfficio',
  'CreditoExtraFerias',
  'ContratoDesignacaoMilitar',
  'PerfilPermissao',
  'UsuarioAcesso',
  'MilitarFuncao',
  'MilitarTag',
  'FeriasTag',
  'FuncaoMilitar',
  'TagGrupo',
  'Tag',
  'AcervoFuncionalHistorico',
  'RepositorioDocumental',
  'ConferenciaMilitar',
  'ItemConferenciaMilitar',
  'JISO',
  'QuadroOperacional',
  'ColunaOperacional',
  'CardOperacional',
  'CardComentario',
  'CardChecklistItem',
  'CardVinculo',
  'CardAcao',
  'HistoricoPromocaoMilitarV2',
  'Militar',
  'Medalha',
  'ImpedimentoMedalha',
  'Armamento',
  'SolicitacaoAtualizacao',
  'TipoPublicacaoCustom',
  'Medico',
  'TipoMedalha',
  'SubtipoDOEMS',
  'TemplateTexto',
  'ModeloNotaColetiva',
  'Funcao',
  'Lotacao',
  'Promocao',
  'PromocaoMilitar',
  'ConfiguracaoAntiguidade',
  'GratificacaoFuncao',
]);

const OPERACOES_PERMITIDAS = new Set(['create', 'update', 'delete', 'bulk', 'encerrar', 'remover', 'desativar', 'admin_list', 'admin_get', 'renovar']);
const ENTIDADES_LEITURA_ADMIN_PERMISSOES = new Set(['PerfilPermissao', 'UsuarioAcesso']);

// =====================================================================
// Barreira de integridade da família de Férias.
// ---------------------------------------------------------------------
// Espelha EXATAMENTE a regra canônica de saldoFeriasOperacionalService /
// calculadoraSaldoFeriasService (frontend). NÃO é um motor paralelo:
// replica os mesmos status de impacto, o mesmo vínculo por período e o
// mesmo cálculo de direito líquido (dias_base + créditos - débitos).
// =====================================================================
const STATUS_FERIAS_COM_IMPACTO = new Set(['Gozada', 'Prevista', 'Autorizada', 'Em Curso', 'Interrompida']);
const STATUS_AJUSTE_ATIVO = 'ativo';
const DIAS_BASE_PADRAO_FERIAS = 30;

function toNumberFerias(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}
function hasNumericValueFerias(value) {
  return value !== null && value !== undefined && value !== '' && typeof value !== 'boolean' && Number.isFinite(Number(value));
}
function normalizarIdFerias(value) {
  return String(value ?? '').trim();
}

function obterDiasBaseFerias(periodo) {
  const p = periodo || {};
  if (hasNumericValueFerias(p.dias_direito)) return toNumberFerias(p.dias_direito, DIAS_BASE_PADRAO_FERIAS);
  if (hasNumericValueFerias(p.dias_adquiridos)) return toNumberFerias(p.dias_adquiridos, DIAS_BASE_PADRAO_FERIAS);
  if (hasNumericValueFerias(p.dias_base)) return toNumberFerias(p.dias_base, DIAS_BASE_PADRAO_FERIAS);
  return DIAS_BASE_PADRAO_FERIAS;
}

function isFeriasDoMesmoPeriodo(ferias, periodo) {
  const militarFeriasId = normalizarIdFerias(ferias?.militar_id);
  const militarPeriodoId = normalizarIdFerias(periodo?.militar_id);
  if (militarFeriasId && militarPeriodoId && militarFeriasId !== militarPeriodoId) return false;
  const feriasPeriodoId = normalizarIdFerias(ferias?.periodo_aquisitivo_id);
  const periodoId = normalizarIdFerias(periodo?.id);
  if (feriasPeriodoId) return Boolean(periodoId && feriasPeriodoId === periodoId);
  const feriasRef = normalizarIdFerias(ferias?.periodo_aquisitivo_ref);
  const periodoRef = normalizarIdFerias(periodo?.ano_referencia || periodo?.referencia || periodo?.periodo_aquisitivo_ref);
  return Boolean(feriasRef && periodoRef && feriasRef === periodoRef);
}

function isAjusteDoPeriodo(ajuste, periodo) {
  const periodoId = normalizarIdFerias(periodo?.id);
  const ajustePeriodoId = normalizarIdFerias(ajuste?.periodo_aquisitivo_id);
  if (periodoId && ajustePeriodoId) return ajustePeriodoId === periodoId;
  const periodoRef = normalizarIdFerias(periodo?.ano_referencia || periodo?.referencia || periodo?.periodo_aquisitivo_ref);
  const ajusteRef = normalizarIdFerias(ajuste?.periodo_aquisitivo_ref || ajuste?.ano_referencia);
  const militarId = normalizarIdFerias(periodo?.militar_id);
  const ajusteMilitarId = normalizarIdFerias(ajuste?.militar_id);
  return Boolean(periodoRef && ajusteRef && periodoRef === ajusteRef && (!militarId || !ajusteMilitarId || militarId === ajusteMilitarId));
}

function calcularDireitoOperacional(periodo, ajustes) {
  const base = obterDiasBaseFerias(periodo);
  let creditos = 0;
  let debitos = 0;
  (ajustes || []).forEach((a) => {
    if (String(a?.status || '').trim().toLowerCase() !== STATUS_AJUSTE_ATIVO) return;
    if (!isAjusteDoPeriodo(a, periodo)) return;
    const dias = Math.max(0, toNumberFerias(a?.dias, 0));
    const tipo = String(a?.tipo || '').trim().toLowerCase();
    if (tipo === 'debito') debitos += dias;
    else creditos += dias;
  });
  return base + creditos - debitos;
}

// Valida a soma projetada da família de Férias contra o direito operacional.
// Lança erro com status 400 e code FERIAS_EXCEDEM_DIREITO_PERIODO quando excede.
async function validarIntegridadeFamiliaFerias({ base44, operation, registroId, dataFinal, registroExistente, militarId }) {
  const diasRegistro = Math.max(0, toNumberFerias(dataFinal?.dias, 0));

  // Só valida quando há dias positivos (registros sem impacto não somam).
  // O status do registro em si define impacto — se cancelado, não valida.
  const statusRegistro = String(dataFinal?.status ?? registroExistente?.status ?? '').trim();
  if (!STATUS_FERIAS_COM_IMPACTO.has(statusRegistro)) return;
  if (diasRegistro <= 0) return;

  const periodoId = normalizarIdFerias(dataFinal?.periodo_aquisitivo_id ?? registroExistente?.periodo_aquisitivo_id);
  const periodoRef = normalizarIdFerias(dataFinal?.periodo_aquisitivo_ref ?? registroExistente?.periodo_aquisitivo_ref);
  const alvoMilitarId = normalizarIdFerias(militarId);

  // Resolve o período aquisitivo: prioridade por ID; fallback textual só para legado sem ID.
  let periodo = null;
  if (periodoId) {
    periodo = await base44.asServiceRole.entities.PeriodoAquisitivo.get(periodoId).catch(() => null);
  }
  if (!periodo && !periodoId && periodoRef && alvoMilitarId) {
    const lista = await base44.asServiceRole.entities.PeriodoAquisitivo
      .filter({ militar_id: alvoMilitarId, ano_referencia: periodoRef }, undefined, 1, 0)
      .catch(() => []);
    periodo = (lista || [])[0] || null;
  }
  // Sem período resolvível não há como calcular o direito — não bloqueia (fallback seguro).
  if (!periodo) return;

  // Carrega ajustes e a família de férias do militar.
  const [ajustes, feriasMilitar] = await Promise.all([
    base44.asServiceRole.entities.AjusteSaldoFerias
      .filter({ militar_id: alvoMilitarId }, undefined, 500, 0).catch(() => []),
    base44.asServiceRole.entities.Ferias
      .filter({ militar_id: alvoMilitarId }, undefined, 500, 0).catch(() => []),
  ]);

  const direitoOperacional = calcularDireitoOperacional(periodo, ajustes);

  const idEmEdicao = operation === 'update' ? normalizarIdFerias(registroId) : null;
  const diasExistentes = (feriasMilitar || [])
    .filter((f) => f && isFeriasDoMesmoPeriodo(f, periodo))
    .filter((f) => normalizarIdFerias(f.id) !== idEmEdicao)
    .filter((f) => STATUS_FERIAS_COM_IMPACTO.has(String(f?.status || '').trim()))
    .reduce((acc, f) => acc + Math.max(0, toNumberFerias(f?.dias, 0)), 0);

  const totalProjetado = diasExistentes + diasRegistro;

  if (totalProjetado > direitoOperacional) {
    const erro = new Error(
      `A soma das férias deste período ultrapassa o direito operacional disponível. ` +
      `Já existem ${diasExistentes} dias cadastrados; com este registro, o total seria ${totalProjetado} dias, ` +
      `mas o período permite ${direitoOperacional} dias.`
    );
    erro.status = 400;
    erro.code = 'FERIAS_EXCEDEM_DIREITO_PERIODO';
    erro.detalhes = {
      dias_existentes: diasExistentes,
      dias_registro: diasRegistro,
      total_projetado: totalProjetado,
      direito_operacional: direitoOperacional,
    };
    throw erro;
  }
}
const ENTIDADES_SEM_ESCOPO_MILITAR = new Set([
  'PerfilPermissao',
  'UsuarioAcesso',
  'FuncaoMilitar',
  'TagGrupo',
  'Tag',
  'RepositorioDocumental',
  'QuadroOperacional',
  'ColunaOperacional',
  'TipoPublicacaoCustom',
  'Medico',
  'TipoMedalha',
  'SubtipoDOEMS',
  'TemplateTexto',
  'ModeloNotaColetiva',
  'Funcao',
  'Lotacao',
  'Promocao',
  'ConfiguracaoAntiguidade',
]);
const DUPLICATE_ACCESS_MESSAGE = 'Já existe acesso cadastrado para este e-mail. Edite o registro existente.';

// =====================================================================
// PERMISSIONS_MAP — Validação funcional por entidade × operação
// ---------------------------------------------------------------------
// Chaves extraídas de config/permissionStructure.js (chaves reais já
// existentes no projeto). NÃO inventar permissões novas. Períodos
// Aquisitivos e Créditos Extraordinários usam suas capacidades granulares
// próprias, sem herdar CRUD genérico de Férias.
// Admin sempre passa por bypass — esta tabela só é consultada para
// usuários não-admin.
// =====================================================================
const PERMISSIONS_MAP = {
  Ferias: {
    create: 'criar_ferias',
    update: 'editar_ferias',
    delete: 'excluir_ferias',
  },
  PeriodoAquisitivo: {
    create: 'gerar_periodos_aquisitivos',
    update: 'editar_periodo_aquisitivo',
    delete: 'excluir_periodo_aquisitivo',
  },
  CreditoExtraFerias: {
    create: 'criar_credito_extra_ferias',
    update: 'editar_credito_extra_ferias',
    delete: 'excluir_credito_extra_ferias',
  },
  Atestado: {
    create: 'adicionar_atestados',
    update: 'editar_atestados',
    delete: 'excluir_atestado',
  },
  RegistroLivro: {
    create: 'adicionar_livro',
    update: 'editar_livro',
    delete: 'excluir_livro',
  },
  PublicacaoExOfficio: {
    create: 'adicionar_publicacoes',
    update: 'editar_publicacoes',
    delete: 'excluir_publicacoes',
  },
  ContratoDesignacaoMilitar: {
    create: 'criar_contrato_designacao',
    update: 'editar_metadados_contrato_designacao',
    delete: 'excluir_contrato_designacao',
  },
  PerfilPermissao: {
    create: ['gerir_perfis_permissao', 'gerir_permissoes'],
    update: ['gerir_perfis_permissao', 'gerir_permissoes'],
    delete: ['gerir_perfis_permissao', 'gerir_permissoes'],
  },
  UsuarioAcesso: {
    create: ['gerir_permissoes_usuarios', 'gerir_permissoes'],
    update: ['gerir_permissoes_usuarios', 'gerir_permissoes'],
    delete: 'excluir_usuarios_acesso',
  },
  MilitarFuncao: {
    create: 'adicionar_militares',
    update: 'editar_militares',
    encerrar: 'editar_militares',
    delete: 'excluir_militares',
  },
  MilitarTag: {
    create: 'gerenciar_tags_militar',
    update: 'gerenciar_tags_militar',
    remover: 'gerenciar_tags_militar',
    delete: 'gerenciar_tags_militar',
  },
  FeriasTag: {
    create: 'gerenciar_tags_ferias',
    update: 'gerenciar_tags_ferias',
    remover: 'gerenciar_tags_ferias',
    delete: 'gerenciar_tags_ferias',
  },
  FuncaoMilitar: {
    create: 'gerir_configuracoes',
    update: 'gerir_configuracoes',
    desativar: 'gerir_configuracoes',
    delete: 'gerir_configuracoes',
  },
  TagGrupo: {
    create: 'gerir_configuracoes',
    update: 'gerir_configuracoes',
    desativar: 'gerir_configuracoes',
    delete: 'gerir_configuracoes',
  },
  Tag: {
    create: 'gerir_configuracoes',
    update: 'gerir_configuracoes',
    desativar: 'gerir_configuracoes',
    delete: 'gerir_configuracoes',
  },
  AcervoFuncionalHistorico: {
    create: 'gerir_acervo_historico',
    update: 'gerir_acervo_historico',
    delete: 'gerir_acervo_historico',
  },
  RepositorioDocumental: {
    create: 'gerir_repositorios_documentais',
    update: 'gerir_repositorios_documentais',
    delete: 'gerir_repositorios_documentais',
  },
  ConferenciaMilitar: {
    create: 'gerir_conferencias_militares',
    update: 'gerir_conferencias_militares',
    delete: 'gerir_conferencias_militares',
  },
  ItemConferenciaMilitar: {
    create: 'gerir_conferencias_militares',
    update: 'gerir_conferencias_militares',
    delete: 'gerir_conferencias_militares',
    bulk: 'gerir_conferencias_militares',
  },
  JISO: {
    create: 'registrar_decisao_jiso',
    update: 'registrar_decisao_jiso',
    delete: 'gerir_jiso',
  },
  QuadroOperacional: {
    create: 'gerir_quadro',
    update: 'gerir_quadro',
    delete: 'excluir_quadro_operacional',
  },
  ColunaOperacional: {
    create: 'gerir_colunas',
    update: 'gerir_colunas',
    delete: 'gerir_colunas',
  },
  CardOperacional: {
    create: 'gerir_quadro',
    update: 'gerir_quadro',
    delete: 'excluir_quadro_operacional',
  },
  CardComentario: {
    create: 'visualizar_quadro_operacional',
    update: 'gerir_quadro',
    delete: 'gerir_quadro',
  },
  CardChecklistItem: {
    create: 'gerir_acoes_operacionais',
    update: 'gerir_acoes_operacionais',
    delete: 'gerir_acoes_operacionais',
  },
  CardVinculo: {
    create: 'gerir_quadro',
    update: 'gerir_quadro',
    delete: 'gerir_quadro',
  },
  CardAcao: {
    create: 'gerir_acoes_operacionais',
    update: 'gerir_acoes_operacionais',
    delete: 'excluir_acao_operacional',
  },
  Medalha: {
    create: 'indicar_medalhas',
    update: 'editar_medalhas',
    delete: 'excluir_medalhas',
  },
  ImpedimentoMedalha: {
    create: 'gerir_impedimentos_medalha',
    update: 'gerir_impedimentos_medalha',
    delete: 'gerir_impedimentos_medalha',
  },
  Armamento: {
    create: 'adicionar_armamentos',
    update: 'editar_armamentos',
    delete: 'excluir_armamentos',
  },
  TipoPublicacaoCustom: {
    create: 'gerir_configuracoes',
    update: 'gerir_configuracoes',
    delete: 'gerir_configuracoes',
  },
  TipoMedalha: {
    create: 'editar_medalhas',
    update: 'editar_medalhas',
    delete: 'editar_medalhas',
  },
  TemplateTexto: {
    create: 'gerir_templates',
    update: 'gerir_templates',
    delete: 'gerir_templates',
  },
  Medico: {
    create: 'adicionar_atestados',
  },
  Funcao: {
    create: 'gerir_adicoes_personalizacoes',
  },
  Lotacao: {
    create: 'gerir_estrutura_organizacional',
  },
  GratificacaoFuncao: {
    delete: 'gerir_gratificacoes_funcao',
  },
};

// Compatibilidade com perfis legados: extrai matriz serializada de `descricao`.
// A fonte primária de perfis novos/migrados é `matriz_permissoes` estruturada.
function extrairMatrizPermissoes(descricao) {
  if (typeof descricao !== 'string' || !descricao) return {};
  const start = descricao.indexOf('[SGP_PERMISSIONS_MATRIX]');
  const end = descricao.indexOf('[/SGP_PERMISSIONS_MATRIX]');
  if (start === -1 || end === -1 || end <= start) return {};
  const jsonStr = descricao.slice(start + '[SGP_PERMISSIONS_MATRIX]'.length, end).trim();
  if (!jsonStr) return {};
  try {
    const parsed = JSON.parse(jsonStr);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (_e) {
    return {};
  }
}

function obterMatrizPerfil(perfil) {
  const estruturada = perfil?.matriz_permissoes;
  if (estruturada && typeof estruturada === 'object' && !Array.isArray(estruturada)) {
    const hasPermissionKey = Object.keys(estruturada).some((key) => key.startsWith('perm_') || key.startsWith('acesso_'));
    if (hasPermissionKey) return estruturada;
  }
  return extrairMatrizPermissoes(perfil?.descricao);
}

// Consolida actions (chaves perm_*) por OR aditivo exclusivamente a partir
// dos perfis ativos. Em perfil estruturado, não combinamos campos raiz legados:
// a matriz física nova é a fonte de verdade. UsuarioAcesso define somente
// identidade/escopo, espelhando getUserPermissions.
function consolidarActions(perfis) {
  const actions = {};
  const aplicarFonte = (fonte) => {
    if (!fonte) return;
    Object.entries(fonte).forEach(([key, val]) => {
      if (typeof val !== 'boolean') return;
      if (!key.startsWith('perm_')) return;
      const actionKey = key.replace(/^perm_/, '');
      if (val === true) {
        actions[actionKey] = true;
      } else if (!(actionKey in actions)) {
        actions[actionKey] = false;
      }
    });
  };
  (perfis || []).forEach((p) => {
    if (!p) return;
    const matriz = obterMatrizPerfil(p);
    if (Object.keys(matriz).length > 0) aplicarFonte(matriz);
    else aplicarFonte(p);
  });
  return actions;
}

const CAMPOS_USUARIO_ACESSO = [
  'id',
  'user_email',
  'ativo',
  'tipo_acesso',
  'grupamento_id',
  'subgrupamento_id',
  'militar_id',
  'perfil_id',
];

const normalizeTipo = (t) => String(t || '').trim().toLowerCase();
const normalizeEmail = (e) => String(e || '').trim().toLowerCase();

async function fetchWithRetry(queryFn, label = 'query') {
  let lastError;
  for (let attempt = 1; attempt <= RETRY_MAX_ATTEMPTS; attempt++) {
    try {
      return await queryFn();
    } catch (error) {
      lastError = error;
      const status = error?.response?.status || error?.status || 0;
      const isRetryable = RETRY_STATUS.has(status);
      if (!isRetryable || attempt === RETRY_MAX_ATTEMPTS) break;
      const exp = RETRY_BASE_DELAY_MS * Math.pow(2, attempt - 1);
      const jitter = Math.floor(Math.random() * 200);
      await new Promise((res) => setTimeout(res, exp + jitter));
      console.warn(`[cudEscopado] retry step=${label} attempt=${attempt} status=${status}`);
    }
  }
  throw lastError;
}

async function resolverPermissoes(base44, email) {
  const acessos = await fetchWithRetry(
    () => base44.asServiceRole.entities.UsuarioAcesso.filter(
      { user_email: email, ativo: true },
      undefined,
      100,
      0,
      CAMPOS_USUARIO_ACESSO,
    ),
    `usuarioAcesso.list:${email}`,
  );
  const isAdminByAccess = (acessos || []).some(
    (a) => normalizeTipo(a.tipo_acesso) === 'admin',
  );

  // Carrega perfis ativos para consolidar actions funcionais
  const perfilIds = Array.from(
    new Set((acessos || []).map((a) => a?.perfil_id).filter(Boolean)),
  );
  let perfis = [];
  if (perfilIds.length > 0) {
    perfis = await fetchWithRetry(
      () => base44.asServiceRole.entities.PerfilPermissao.filter({
        id: { $in: perfilIds },
        ativo: true,
      }),
      `perfilPermissao.in:${email}`,
    );
  }

  const actions = consolidarActions(perfis || []);

  return {
    acessos: acessos || [],
    perfis: perfis || [],
    actions,
    isAdminByAccess,
  };
}

const INSTITUCIONAIS = new Set(['comandante', 'subcomandante']);
const BULK_MAX_ITEMS = 1000;
const APLICABILIDADES = new Set(['militar', 'ferias', 'atestado', 'todos']);
const TIPOS_VISUAIS = new Set(['normal', 'destaque', 'alerta', 'favorito', 'critico']);

function normalizarAplicabilidade(value) {
  const raw = String(value || '').trim();
  const normalized = raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (normalized === 'militar') return 'militar';
  if (normalized === 'ferias') return 'ferias';
  if (normalized === 'atestado') return 'atestado';
  if (normalized === 'todos' || normalized === 'ambos' || !normalized) return 'todos';
  return null;
}

function normalizeNome(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

// Replicação simplificada de listarMilitarIdsDoEscopo de moverMilitaresLotacao.js.
// Retorna null para admin (sem restrição) ou Array de IDs permitidos.
async function listarMilitarIdsDoEscopo(base44, acessos) {
  const ids = new Set();

  for (const acesso of acessos || []) {
    const tipo = normalizeTipo(acesso?.tipo_acesso);
    if (tipo === 'admin') return null;

    if (tipo === 'proprio') {
      if (acesso?.militar_id) ids.add(String(acesso.militar_id));
      continue;
    }

    const grupamentoId = acesso?.grupamento_id || null;
    const subgrupamentoId = acesso?.subgrupamento_id || null;

    const filtros = [];
    if (tipo === 'setor' && grupamentoId) {
      filtros.push({ grupamento_raiz_id: grupamentoId });
      filtros.push({ grupamento_id: grupamentoId });
      filtros.push({ estrutura_id: grupamentoId });
    } else if (tipo === 'subsetor' && subgrupamentoId) {
      filtros.push({ estrutura_id: subgrupamentoId });
      filtros.push({ subgrupamento_id: subgrupamentoId });
      try {
        const filhos = await fetchWithRetry(
          () => base44.asServiceRole.entities.Subgrupamento.filter({ parent_id: subgrupamentoId }),
          `subgrupamento.parent:${subgrupamentoId}`,
        );
        for (const filho of (filhos || [])) {
          if (filho?.id) {
            filtros.push({ estrutura_id: filho.id });
            filtros.push({ subgrupamento_id: filho.id });
          }
        }
      } catch (_e) {
        // segue com o que conseguiu coletar
      }
    } else if (tipo === 'unidade' && subgrupamentoId) {
      filtros.push({ estrutura_id: subgrupamentoId });
      filtros.push({ subgrupamento_id: subgrupamentoId });
    }

    for (const filtro of filtros) {
      try {
        const militares = await fetchWithRetry(
          () => base44.asServiceRole.entities.Militar.filter(filtro, undefined, 1000, 0, ['id']),
          `militar.escopo:${JSON.stringify(filtro)}`,
        );
        for (const m of (militares || [])) {
          if (m?.id) ids.add(String(m.id));
        }
      } catch (_e) {
        // mantém o que coletou
      }
    }
  }

  return Array.from(ids);
}


function normalizarTextoContratoDesignacao(valor) {
  return String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

function normalizarStatusContratoDesignacao(status) {
  const normalizado = normalizarTextoContratoDesignacao(status);
  if (['ativo', 'ativa'].includes(normalizado)) return 'ativo';
  if (['encerrado', 'encerrada', 'finalizado', 'finalizada'].includes(normalizado)) return 'encerrado';
  if (['cancelado', 'cancelada'].includes(normalizado)) return 'cancelado';
  return normalizado;
}

function dataTime(valor) {
  if (!valor) return 0;
  const time = new Date(`${String(valor).slice(0, 10)}T00:00:00`).getTime();
  return Number.isFinite(time) ? time : 0;
}

function normalizarTipoPrazoContratoDesignacao(valor) {
  return normalizarTextoContratoDesignacao(valor) === 'determinado' ? 'determinado' : 'indeterminado';
}

function normalizarGeraDireitoFeriasContratoDesignacao(valor) {
  if (valor === null || valor === undefined) return true;
  if (typeof valor === 'boolean') return valor;
  const normalizado = normalizarTextoContratoDesignacao(valor);
  if (['false', 'nao', 'no', '0'].includes(normalizado)) return false;
  if (['true', 'sim', 'yes', '1'].includes(normalizado)) return true;
  return true;
}

function normalizarRegraGeracaoPeriodosContratoDesignacao(valor) {
  const normalizado = normalizarTextoContratoDesignacao(valor);
  if (normalizado === 'bloqueada') return 'bloqueada';
  if (normalizado === 'manual') return 'manual';
  return 'normal';
}

function prepararCamposFeriasContratoDesignacao(data = {}) {
  const tipoPrazoContrato = normalizarTipoPrazoContratoDesignacao(data?.tipo_prazo_contrato);
  const dataBaseFerias = data?.data_inclusao_para_ferias || data?.data_inicio_contrato || '';
  if (tipoPrazoContrato === 'indeterminado') {
    return {
      ...data,
      data_fim_contrato: '',
      data_inclusao_para_ferias: dataBaseFerias,
      tipo_prazo_contrato: 'indeterminado',
      gera_direito_ferias: true,
      regra_geracao_periodos: 'normal',
      motivo_nao_gera_ferias: '',
    };
  }

  const geraDireitoFerias = normalizarGeraDireitoFeriasContratoDesignacao(data?.gera_direito_ferias);
  const regraGeracaoPeriodos = normalizarRegraGeracaoPeriodosContratoDesignacao(data?.regra_geracao_periodos);
  return {
    ...data,
    data_inclusao_para_ferias: dataBaseFerias,
    tipo_prazo_contrato: 'determinado',
    gera_direito_ferias: geraDireitoFerias,
    regra_geracao_periodos: regraGeracaoPeriodos,
    motivo_nao_gera_ferias: geraDireitoFerias ? '' : String(data?.motivo_nao_gera_ferias || '').trim(),
  };
}

function validarCamposFeriasContratoDesignacao(data = {}, erros = []) {
  const tipoPrazoContrato = normalizarTipoPrazoContratoDesignacao(data?.tipo_prazo_contrato);
  const geraDireitoFerias = tipoPrazoContrato === 'indeterminado' ? true : normalizarGeraDireitoFeriasContratoDesignacao(data?.gera_direito_ferias);
  const regraGeracaoPeriodos = normalizarRegraGeracaoPeriodosContratoDesignacao(data?.regra_geracao_periodos);

  if (tipoPrazoContrato === 'indeterminado') {
    if (data?.gera_direito_ferias !== undefined && normalizarGeraDireitoFeriasContratoDesignacao(data.gera_direito_ferias) !== true) {
      erros.push('Contrato indeterminado deve gerar direito a férias.');
    }
    if (data?.regra_geracao_periodos !== undefined && regraGeracaoPeriodos !== 'normal') {
      erros.push('Contrato indeterminado deve usar regra_geracao_periodos normal.');
    }
  }

  if (tipoPrazoContrato === 'determinado') {
    if (!geraDireitoFerias && !String(data?.motivo_nao_gera_ferias || '').trim()) {
      erros.push('motivo_nao_gera_ferias é obrigatório quando contrato determinado não gera direito a férias.');
    }
  }
  return erros;
}

function validarPeriodoAutomaticoContrato(periodo, contratos) {
  const ativos = contratos.filter((contrato) => normalizarStatusContratoDesignacao(contrato.status_contrato) === 'ativo');
  if (ativos.length > 1) throw Object.assign(new Error('Há mais de um contrato de designação ativo para o militar.'), { status: 409 });
  const contrato = ativos[0];
  if (!contratoDesignacaoDeterminado(contrato)) return;
  if (contrato.gera_direito_ferias === false || contrato.regra_geracao_periodos === 'bloqueada') {
    throw Object.assign(new Error('A geração de períodos está bloqueada pelo contrato de designação.'), { status: 409 });
  }
  if (!periodoCobertoPeloContratoDeterminado(contrato, periodo.inicio_aquisitivo, periodo.fim_aquisitivo)) {
    throw Object.assign(new Error('O período aquisitivo precisa corresponder a um ciclo anual integral coberto pela vigência do contrato.'), { status: 409 });
  }
}

async function agruparContratosParaGeracao(base44, militarIds) {
  const porMilitar = new Map();
  for (let i = 0; i < militarIds.length; i += 100) {
    const contratos = await base44.asServiceRole.entities.ContratoDesignacaoMilitar.filter(
      { militar_id: { $in: militarIds.slice(i, i + 100) }, status_contrato: 'ativo' }, undefined, 1000, 0,
    );
    for (const contrato of contratos || []) {
      const chave = String(contrato.militar_id);
      porMilitar.set(chave, [...(porMilitar.get(chave) || []), contrato]);
    }
  }
  return porMilitar;
}

async function renovarContratoDesignacao(entity, id, dados, autor) {
  const atual = await entity.get(id);
  if (!atual || !contratoDesignacaoDeterminado(atual) || normalizarStatusContratoDesignacao(atual.status_contrato) !== 'ativo') {
    throw Object.assign(new Error('Somente contratos ativos por prazo determinado podem ser renovados.'), { status: 409 });
  }
  const fimAnterior = String(dados.data_fim_esperada || '').trim();
  const renovacao = calcularRenovacaoContrato(fimAnterior);
  const dataPublicacao = String(dados.data_publicacao || '').trim();
  const boletim = String(dados.boletim_referencia || '').trim();
  const observacoes = String(dados.observacoes || '').trim();
  if (!renovacao || !lerDataCivilContrato(atual.data_inicio_contrato) || fimAnterior < atual.data_inicio_contrato
    || (dataPublicacao && !lerDataCivilContrato(dataPublicacao))) {
    throw Object.assign(new Error('Confira as datas de vigência e da publicação da renovação.'), { status: 400 });
  }
  const historico = Array.isArray(atual.historico_renovacoes) ? atual.historico_renovacoes : [];
  if (fimAnterior !== atual.data_fim_contrato) {
    const anterior = historico.find((evento) => evento.data_fim_anterior === fimAnterior);
    if (anterior && (anterior.boletim_referencia || '') === boletim && (anterior.data_publicacao || '') === dataPublicacao
      && (anterior.observacoes || '') === observacoes) return atual;
    throw Object.assign(new Error('A vigência do contrato foi alterada. Atualize a tela antes de renovar.'), { status: 409 });
  }

  const evento = {
    tipo: 'renovacao', data_fim_anterior: fimAnterior, data_inicio_renovacao: renovacao.inicio, data_fim_nova: renovacao.fim,
    boletim_referencia: boletim, data_publicacao: dataPublicacao, observacoes,
    registrado_em: new Date().toISOString(), registrado_por: autor,
  };
  const atualizacao = {
    data_fim_contrato: renovacao.fim,
    gera_direito_ferias: true,
    motivo_nao_gera_ferias: '',
    ...(atual.gera_direito_ferias === false ? { regra_geracao_periodos: 'normal' } : {}),
    historico_renovacoes: [...historico, evento],
    atualizado_por: autor,
  };
  return fetchWithRetry(() => entity.update(id, atualizacao), `ContratoDesignacaoMilitar.renovar:${id}`);
}

function possuiActionContratoDesignacao(actions, ...keys) {
  return keys.some((key) => actions?.[key] === true);
}

function validarMatriculaContratoDesignacao(data) {
  const matriculaMilitarId = String(data?.matricula_militar_id || '').trim();
  if (matriculaMilitarId && matriculaMilitarId.includes(':')) {
    const erro = new Error('matricula_militar_id deve conter somente o ID real da matrícula, sem o formato id:matricula.');
    erro.status = 400;
    throw erro;
  }
  return matriculaMilitarId;
}


async function garantirContratoAtivoUnico(base44, militarId, registroIdIgnorado = null) {
  const ativos = await fetchWithRetry(
    () => base44.asServiceRole.entities.ContratoDesignacaoMilitar.filter({ militar_id: militarId, status_contrato: 'ativo' }, undefined, 1000, 0),
    `ContratoDesignacaoMilitar.ativos:${militarId}`,
  );
  const conflito = (ativos || []).find((contrato) => String(contrato?.id || '') !== String(registroIdIgnorado || ''));
  if (conflito) {
    const erro = new Error('Já existe contrato de designação ativo para este militar.');
    erro.status = 400;
    throw erro;
  }
}

async function prepararFuncaoMilitar({ base44, operation, id, data, registroAtual, militarId }) {
  const svc = base44.asServiceRole.entities.MilitarFuncao;
  if (operation === 'create' || operation === 'update') {
    const funcaoId = String(data?.funcao_militar_id || registroAtual?.funcao_militar_id || '');
    if (!funcaoId) throw new Error('funcao_militar_id é obrigatório.');
    const [funcao] = await base44.asServiceRole.entities.FuncaoMilitar.filter({ id: funcaoId }, undefined, 1, 0);
    if (!funcao) throw new Error('Função não encontrada.');
    if (!funcao.ativa) throw new Error('Função inativa.');

    const ativas = await base44.asServiceRole.entities.MilitarFuncao.filter({ militar_id: militarId, status: 'ativa' }, undefined, 1000, 0);
    const chave = String(funcao?.institucional_chave || '').toLowerCase();
    if (INSTITUCIONAIS.has(chave)) {
      const idsParaConsultar = Array.from(new Set((ativas || []).filter((v) => String(v.id) !== String(id || '')).map((v) => v.funcao_militar_id).filter(Boolean)));
      if (idsParaConsultar.length > 0) {
        const funcoes = await base44.asServiceRole.entities.FuncaoMilitar.filter({ id: { $in: idsParaConsultar } }, undefined, 1000, 0);
        if ((funcoes || []).some((f) => String(f?.institucional_chave || '').toLowerCase() === chave)) {
          throw new Error(`Já existe vínculo ativo de ${chave} para este militar.`);
        }
      }
    }
    if (data?.principal === true) {
      const outrosPrincipais = (ativas || []).filter((v) => v.principal === true && String(v.id) !== String(id || ''));
      await Promise.all(outrosPrincipais.map((v) => svc.update(String(v.id), { principal: false })));
    }
    if (operation === 'create') return { ...data, militar_id: militarId, status: 'ativa' };
    return { ...data, militar_id: militarId };
  }
  if (operation === 'encerrar') {
    return {
      status: 'encerrada',
      principal: false,
      data_fim: data?.data_fim || new Date().toISOString().slice(0, 10),
      motivo: data?.motivo || registroAtual?.motivo || null,
    };
  }
  return data;
}

async function prepararMilitarTag({ base44, operation, id, data, registroAtual, militarId }) {
  if (operation === 'create' || operation === 'update') {
    const tagId = String(data?.tag_id || registroAtual?.tag_id || '');
    if (!tagId) throw new Error('tag_id é obrigatório.');
    const [tag] = await base44.asServiceRole.entities.Tag.filter({ id: tagId }, undefined, 1, 0);
    if (!tag) throw new Error('Tag não encontrada.');
    if (!tag.ativo) throw new Error('Tag inativa.');
    if (!['militar', 'todos', 'ambos'].includes(String(tag.aplicabilidade || ''))) throw new Error('Tag incompatível para militar.');

    const duplicadas = await base44.asServiceRole.entities.MilitarTag.filter({ militar_id: militarId, tag_id: tagId, status: 'ativa' }, undefined, 1000, 0);
    if ((duplicadas || []).some((d) => String(d.id) !== String(id || ''))) throw new Error('Tag ativa já vinculada para este militar.');

    if (operation === 'create') return { ...data, militar_id: militarId, status: 'ativa' };
    return { ...data, militar_id: militarId };
  }
  if (operation === 'remover') {
    return {
      status: 'removida',
      data_remocao: data?.data_remocao || new Date().toISOString().slice(0, 10),
      motivo: data?.motivo || registroAtual?.motivo || null,
    };
  }
  return data;
}

async function prepararFeriasTag({ base44, operation, id, data, registroAtual, feriasId }) {
  if (operation === 'create' || operation === 'update') {
    const tagId = String(data?.tag_id || registroAtual?.tag_id || '');
    if (!tagId) throw new Error('tag_id é obrigatório.');
    const [tag] = await base44.asServiceRole.entities.Tag.filter({ id: tagId }, undefined, 1, 0);
    if (!tag) throw new Error('Tag não encontrada.');
    if (!tag.ativo) throw new Error('Tag inativa.');
    if (!['ferias', 'todos', 'ambos'].includes(String(tag.aplicabilidade || ''))) throw new Error('Tag incompatível para férias.');

    const duplicadas = await base44.asServiceRole.entities.FeriasTag.filter({ ferias_id: feriasId, tag_id: tagId, status: 'ativa' }, undefined, 1000, 0);
    if ((duplicadas || []).some((d) => String(d.id) !== String(id || ''))) throw new Error('Tag ativa já vinculada para esta férias.');

    if (operation === 'create') return { ...data, ferias_id: feriasId, status: 'ativa' };
    return { ...data, ferias_id: feriasId };
  }
  if (operation === 'remover') {
    return {
      status: 'removida',
      data_remocao: data?.data_remocao || new Date().toISOString().slice(0, 10),
      motivo: data?.motivo || registroAtual?.motivo || null,
    };
  }
  return data;
}

async function prepararFuncaoMilitarCatalogo({ base44, operation, id, data, registroAtual }) {
  const svc = base44.asServiceRole.entities.FuncaoMilitar;
  if (operation === 'desativar') {
    const chaveAtual = normalizeTipo(registroAtual?.institucional_chave);
    if (INSTITUCIONAIS.has(chaveAtual)) throw new Error('Funções institucionais não podem ser desativadas.');
    const ativa = typeof data?.ativa === 'boolean' ? data.ativa : false;
    return { ativa };
  }

  const nome = String(data?.nome ?? registroAtual?.nome ?? '').trim();
  if (!nome) throw new Error('nome é obrigatório.');
  const institucionalChave = normalizeTipo(data?.institucional_chave ?? registroAtual?.institucional_chave ?? '');
  const prioridade = Number(data?.prioridade_lista ?? registroAtual?.prioridade_lista ?? 10);
  if (!Number.isFinite(prioridade)) throw new Error('prioridade_lista inválida.');

  const todasAtivas = await base44.asServiceRole.entities.FuncaoMilitar.filter({ ativa: true }, undefined, 1000, 0);
  const nomeNorm = normalizeNome(nome);
  if ((todasAtivas || []).some((f) => String(f.id) !== String(id || '') && normalizeNome(f.nome) === nomeNorm)) {
    throw new Error('Já existe função ativa com este nome.');
  }

  if (INSTITUCIONAIS.has(institucionalChave)) {
    if (institucionalChave === 'comandante' && prioridade !== 1) throw new Error('Comandante deve possuir prioridade 1.');
    if (institucionalChave === 'subcomandante' && prioridade !== 2) throw new Error('Subcomandante deve possuir prioridade 2.');
    const atualChave = normalizeTipo(registroAtual?.institucional_chave);
    if (operation === 'update' && atualChave && atualChave !== institucionalChave) throw new Error('Não é permitido trocar institucional_chave de função institucional.');
    if ((todasAtivas || []).some((f) => String(f.id) !== String(id || '') && normalizeTipo(f.institucional_chave) === institucionalChave)) {
      throw new Error(`Já existe função ativa com institucional_chave ${institucionalChave}.`);
    }
  } else {
    if (institucionalChave) throw new Error('Função personalizada não pode ter institucional_chave.');
    if (prioridade < 10) throw new Error('Função personalizada deve ter prioridade_lista >= 10.');
  }

  return { ...data, nome, prioridade_lista: prioridade, institucional_chave: institucionalChave || null, ativa: true };
}

async function prepararTagGrupoCatalogo({ base44, operation, id, data, registroAtual }) {
  if (operation === 'desativar') {
    const ativa = typeof data?.ativo === 'boolean' ? data.ativo : false;
    return { ativo: ativa };
  }
  if (operation === 'delete') return null;

  const nome = String(data?.nome ?? registroAtual?.nome ?? '').trim();
  if (!nome) throw new Error('nome é obrigatório.');
  const aplicabilidade = normalizarAplicabilidade(data?.aplicabilidade ?? registroAtual?.aplicabilidade ?? '');
  const tipoVisualRaw = String(data?.tipo_visual ?? registroAtual?.tipo_visual ?? 'normal').trim();
  const tipoVisual = tipoVisualRaw === 'chip' ? 'normal' : tipoVisualRaw;
  if (!aplicabilidade) throw new Error('Aplicabilidade deve ser Militar, Férias, Atestado ou Todos.');
  if (!TIPOS_VISUAIS.has(tipoVisual)) throw new Error('tipo_visual inválido.');

  const gruposAtivos = await base44.asServiceRole.entities.TagGrupo.filter({ ativo: true }, undefined, 1000, 0);
  const nomeNorm = normalizeNome(nome);
  if ((gruposAtivos || []).some((g) => String(g.id) !== String(id || '') && normalizeNome(g.nome) === nomeNorm)) {
    throw new Error('Já existe grupo ativo com este nome.');
  }
  return { ...data, nome, aplicabilidade, tipo_visual: tipoVisual, ativo: true };
}

async function prepararTagCatalogo({ base44, operation, id, data, registroAtual }) {
  if (operation === 'desativar') {
    const ativa = typeof data?.ativo === 'boolean' ? data.ativo : false;
    return { ativo: ativa };
  }
  if (operation === 'delete') return null;

  const nome = String(data?.nome ?? registroAtual?.nome ?? '').trim();
  if (!nome) throw new Error('nome é obrigatório.');
  const grupoId = String(data?.grupo_id ?? registroAtual?.grupo_id ?? '').trim() || null;
  const aplicabilidade = normalizarAplicabilidade(data?.aplicabilidade ?? registroAtual?.aplicabilidade ?? '');
  const tipoVisualRaw = String(data?.tipo_visual ?? registroAtual?.tipo_visual ?? 'normal').trim();
  const tipoVisual = tipoVisualRaw === 'chip' ? 'normal' : tipoVisualRaw;

  if (!aplicabilidade) throw new Error('Aplicabilidade deve ser Militar, Férias, Atestado ou Todos.');
  if (!TIPOS_VISUAIS.has(tipoVisual)) throw new Error('tipo_visual inválido.');

  if (grupoId) {
    const [grupo] = await base44.asServiceRole.entities.TagGrupo.filter({ id: grupoId }, undefined, 1, 0);
    if (!grupo) throw new Error('Grupo não encontrado.');
    if (!grupo.ativo) throw new Error('Grupo inativo.');
    const grupoApl = normalizarAplicabilidade(grupo.aplicabilidade);
    if (grupoApl === 'militar' && !['militar', 'todos'].includes(aplicabilidade)) throw new Error('Grupo militar só aceita tag militar/todos.');
    if (grupoApl === 'ferias' && !['ferias', 'todos'].includes(aplicabilidade)) throw new Error('Grupo ferias só aceita tag ferias/todos.');
  }

  const ativas = await base44.asServiceRole.entities.Tag.filter({ ativo: true }, undefined, 2000, 0);
  const nomeNorm = normalizeNome(nome);
  const duplicada = (ativas || []).some((t) => {
    if (String(t.id) === String(id || '')) return false;
    if (normalizeNome(t.nome) !== nomeNorm) return false;
    const tg = String(t.grupo_id || '').trim() || null;
    return tg === grupoId;
  });
  if (duplicada) throw new Error('Já existe tag ativa com este nome no mesmo grupo.');

  return { ...data, nome, grupo_id: grupoId, aplicabilidade, tipo_visual: tipoVisual, ativo: true };
}

async function prepararContratoDesignacaoMilitar({ base44, operation, registroId, data, registroExistente, militarAlvoId, userEmail }) {
  const dadosRecebidos = data || {};
  data = dadosRecebidos;
  if (operation === 'create') data = prepararCamposFeriasContratoDesignacao(data);
  if (Object.hasOwn(data, 'historico_renovacoes')) {
    throw Object.assign(new Error('Use a ação Renovar contrato para alterar o histórico de vigência.'), { status: 409 });
  }
  if (operation === 'delete') {
    return null;
  }

  const nowUser = userEmail || '';
  const statusPayload = data && Object.prototype.hasOwnProperty.call(data, 'status_contrato')
    ? normalizarStatusContratoDesignacao(data.status_contrato)
    : normalizarStatusContratoDesignacao(registroExistente?.status_contrato);

  if (operation === 'create') {
    const erros = [];
    if (!data?.militar_id) erros.push('militar_id é obrigatório.');
    if (String(data?.matricula_militar_id || '').trim() && String(data.matricula_militar_id).includes(':')) erros.push('matricula_militar_id deve conter somente o ID real da matrícula, sem o formato id:matricula.');
    if (!String(data?.matricula_designacao || '').trim()) erros.push('matricula_designacao é obrigatória.');
    if (!data?.data_inicio_contrato) erros.push('data_inicio_contrato é obrigatória.');
    if (!data?.data_inclusao_para_ferias) erros.push('data_inclusao_para_ferias é obrigatória.');
    if (!String(dadosRecebidos?.tipo_prazo_contrato || '').trim()) erros.push('tipo_prazo_contrato é obrigatório.');
    if (dadosRecebidos?.gera_direito_ferias === undefined || dadosRecebidos?.gera_direito_ferias === null || dadosRecebidos?.gera_direito_ferias === '') erros.push('gera_direito_ferias é obrigatório.');
    if (!String(dadosRecebidos?.regra_geracao_periodos || '').trim()) erros.push('regra_geracao_periodos é obrigatória.');
    validarCamposFeriasContratoDesignacao(data, erros);
    if (data?.data_inicio_contrato && data?.data_fim_contrato && dataTime(data.data_fim_contrato) < dataTime(data.data_inicio_contrato)) erros.push('data_fim_contrato não pode ser anterior à data_inicio_contrato.');
    if (erros.length) {
      const erro = new Error(erros.join(' '));
      erro.status = 400;
      throw erro;
    }
    const matriculaMilitarId = validarMatriculaContratoDesignacao(data);
    if (statusPayload === 'ativo') await garantirContratoAtivoUnico(base44, militarAlvoId);
    return {
      ...data,
      data_inclusao_para_ferias: data.data_inclusao_para_ferias || data.data_inicio_contrato || '',
      data_fim_contrato: normalizarTipoPrazoContratoDesignacao(data.tipo_prazo_contrato) === 'indeterminado' ? '' : data.data_fim_contrato,
      matricula_militar_id: matriculaMilitarId,
      matricula_designacao: String(data.matricula_designacao || ''),
      status_contrato: statusPayload,
      criado_por: data?.criado_por || nowUser,
      atualizado_por: nowUser,
    };
  }

  if (!registroExistente) return data;
  const statusAtual = normalizarStatusContratoDesignacao(registroExistente.status_contrato);
  const payloadFinal = { ...(data || {}) };

  if (statusPayload === 'encerrado' && statusAtual !== 'encerrado') {
    if (statusAtual !== 'ativo') {
      const erro = new Error('Somente contrato ativo pode ser encerrado.');
      erro.status = 400;
      throw erro;
    }
    if (!payloadFinal.data_fim_contrato && !payloadFinal.data_encerramento_operacional) {
      const erro = new Error('Informe data_fim_contrato ou data_encerramento_operacional para encerrar o contrato.');
      erro.status = 400;
      throw erro;
    }
    if (!String(payloadFinal.motivo_encerramento || '').trim()) {
      const erro = new Error('motivo_encerramento é obrigatório para encerrar contrato.');
      erro.status = 400;
      throw erro;
    }
    payloadFinal.status_contrato = 'encerrado';
    payloadFinal.encerrado_por = payloadFinal.encerrado_por || nowUser;
  } else if (statusPayload === 'cancelado' && statusAtual !== 'cancelado') {
    if (!String(payloadFinal.motivo_cancelamento || '').trim()) {
      const erro = new Error('motivo_cancelamento é obrigatório para cancelar contrato.');
      erro.status = 400;
      throw erro;
    }
    payloadFinal.status_contrato = 'cancelado';
    payloadFinal.cancelado_por = payloadFinal.cancelado_por || nowUser;
  } else if (statusPayload === 'ativo') {
    if (!payloadFinal.data_inclusao_para_ferias && !registroExistente.data_inclusao_para_ferias && (payloadFinal.data_inicio_contrato || registroExistente.data_inicio_contrato)) {
      payloadFinal.data_inclusao_para_ferias = payloadFinal.data_inicio_contrato || registroExistente.data_inicio_contrato;
    }
    if (!payloadFinal.data_inclusao_para_ferias && !registroExistente.data_inclusao_para_ferias) {
      const erro = new Error('data_inclusao_para_ferias é obrigatória quando status_contrato = ativo.');
      erro.status = 400;
      throw erro;
    }
    await garantirContratoAtivoUnico(base44, militarAlvoId, registroId);
  }

  if (normalizarTipoPrazoContratoDesignacao(payloadFinal.tipo_prazo_contrato || registroExistente.tipo_prazo_contrato) === 'indeterminado') {
    payloadFinal.data_fim_contrato = '';
  }

  const contratoCombinado = { ...registroExistente, ...payloadFinal };
  if (operation === 'update' && statusAtual === 'ativo' && statusPayload === 'ativo'
    && contratoDesignacaoDeterminado(registroExistente) && contratoDesignacaoDeterminado(contratoCombinado)
    && lerDataCivilContrato(registroExistente.data_fim_contrato)
    && contratoCombinado.data_fim_contrato !== registroExistente.data_fim_contrato
    && (contratoCombinado.data_fim_contrato > registroExistente.data_fim_contrato
      || !lerDataCivilContrato(contratoCombinado.data_fim_contrato) || registroExistente.historico_renovacoes?.length)) {
    throw Object.assign(new Error('Use Renovar contrato para prorrogar a vigência do contrato.'), { status: 409 });
  }
  const errosFeriasContrato = validarCamposFeriasContratoDesignacao(contratoCombinado, []);
  if (errosFeriasContrato.length) {
    const erro = new Error(errosFeriasContrato.join(' '));
    erro.status = 400;
    throw erro;
  }
  if (contratoCombinado.data_inicio_contrato && contratoCombinado.data_fim_contrato && dataTime(contratoCombinado.data_fim_contrato) < dataTime(contratoCombinado.data_inicio_contrato)) {
    const erro = new Error('data_fim_contrato não pode ser anterior à data_inicio_contrato.');
    erro.status = 400;
    throw erro;
  }

  if (Object.prototype.hasOwnProperty.call(payloadFinal, 'matricula_militar_id')) {
    payloadFinal.matricula_militar_id = validarMatriculaContratoDesignacao(payloadFinal);
  }
  payloadFinal.atualizado_por = nowUser;
  payloadFinal.militar_id = militarAlvoId;
  return payloadFinal;
}

const ENTIDADES_FILHAS_CARD = new Set(['CardComentario', 'CardChecklistItem', 'CardVinculo', 'CardAcao']);

async function buscarCardPaiQuadro(base44, cardId) {
  const id = String(cardId || '').trim();
  if (!id) return null;
  const cards = await base44.asServiceRole.entities.CardOperacional.filter(
    { id },
    undefined,
    1,
    0,
    ['id', 'militar_id', 'origem_tipo', 'criado_automaticamente'],
  ).catch(() => []);
  return cards?.[0] || null;
}

async function resolverMilitarIdPorCard(base44, cardId) {
  const card = await buscarCardPaiQuadro(base44, cardId);
  return card?.militar_id ? String(card.militar_id) : null;
}

function ehCardJisoAutomatico(card) {
  return Boolean(card?.criado_automaticamente && (String(card?.origem_tipo || '') === 'Atestado/JISO' || card?.tipo_automacao === 'JISO_INDEPENDENTE'));
}

function possuiAlgumaAction(actions, ...chaves) {
  return chaves.some((chave) => actions?.[chave] === true);
}

function getEntity(base44, entityName) {
  return base44.asServiceRole.entities[entityName];
}

async function buscarUsuarioAcessoPorEmail(base44, email) {
  const emailNormalizado = normalizeEmail(email);
  if (!emailNormalizado) return null;

  const acessos = await fetchWithRetry(
    () => base44.asServiceRole.entities.UsuarioAcesso.list(),
    'UsuarioAcesso.list:duplicate-check',
  );
  return (acessos || []).find((acesso) => normalizeEmail(acesso?.user_email) === emailNormalizado) || null;
}

async function buscarRegistroExistente(base44, entityName, registroId) {
  const entity = getEntity(base44, entityName);
  try {
    return await fetchWithRetry(
      () => entity.get(registroId),
      `${entityName}.get:${registroId}`,
    );
  } catch (e) {
    const status = e?.response?.status || e?.status || 0;
    if (status === 404) {
      // Fallback via filter (algumas entidades respondem melhor)
      const lista = await entity.filter({ id: registroId }, undefined, 1, 0).catch(() => []);
      return lista?.[0] || null;
    }
    throw e;
  }
}

// Correção de publicação já cadastrada é exclusiva do usuário marcado com a
// flag `pode_corrigir_publicacoes` no registro User (nem administradores comuns).
const CAMPOS_EXCLUSIVOS_CORRECAO_PUBLICACAO = new Set([
  'texto_corrigido_manualmente',
  'correcao_manual',
  'excluida_logicamente',
  'excluida_em',
  'excluida_por_email',
  'motivo_exclusao',
]);

async function possuiPermissaoCorrecaoPublicacao(base44, email) {
  const usuarios = await base44.asServiceRole.entities.User
    .filter({ email }, undefined, 1, 0, ['id', 'email', 'pode_corrigir_publicacoes'])
    .catch(() => []);
  return usuarios?.[0]?.pode_corrigir_publicacoes === true;
}

import { syncJisoPublication, validatePublication, publicationStatus } from '../../shared/jisoRules.ts';
import { operarPublicacaoColetiva } from '../../shared/publicacoesColetivas.ts';
import { operarModeloNotaColetiva } from '../../shared/modelosNotaColetiva.ts';

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);

    const authUser = await base44.auth.me();
    if (!authUser) {
      return Response.json({ error: 'Não autenticado.' }, { status: 401 });
    }

    let payload = {};
    try {
      payload = await req.json();
    } catch (_e) {
      payload = {};
    }

    const entityName = String(payload?.entityName || '').trim();
    const operation = String(payload?.operation || '').trim().toLowerCase();
    const registroId = payload?.registroId ? String(payload.registroId) : null;
    const data = payload?.data && typeof payload.data === 'object' ? payload.data : {};
    const effectiveEmailRaw = payload?.effectiveEmail;
    // Independent JISO writes must pass its lifecycle gateway, including for admins and bulk.
    if (entityName === 'JISO') return Response.json({ error: 'Use o fluxo independente de JISO.', code: 'USE_JISO_GATEWAY' }, { status: 409 });
    if (entityName === 'PublicacaoExOfficio' && operation === 'bulk') return Response.json({ error: 'Publicações exigem validação individual.' }, { status: 409 });

    // ---- Validação de allowlist ----
    if (!entityName || !ENTIDADES_PERMITIDAS.has(entityName)) {
      return Response.json(
        { error: `Entidade "${entityName}" não é permitida nesta função.` },
        { status: 400 },
      );
    }
    if (entityName === 'ContratoDesignacaoMilitar' && operation === 'bulk') {
      return Response.json({ error: 'Contratos de designação exigem alteração individual.' }, { status: 409 });
    }
    if (operation === 'renovar' && entityName !== 'ContratoDesignacaoMilitar') {
      return Response.json({ error: 'Renovação disponível apenas para contratos de designação.' }, { status: 400 });
    }
    if (!operation || !OPERACOES_PERMITIDAS.has(operation)) {
      return Response.json(
        { error: `Operação "${operation}" inválida. Use create, update ou delete.` },
        { status: 400 },
      );
    }
    if ((operation === 'update' || operation === 'delete' || operation === 'admin_get' || operation === 'renovar') && !registroId) {
      return Response.json(
        { error: `registroId é obrigatório para operação ${operation}.` },
        { status: 400 },
      );
    }

    // ---- Resolução de auth/effective ----
    const authUserEmail = normalizeEmail(authUser.email);
    const effectiveEmailNorm = normalizeEmail(effectiveEmailRaw);
    const wantsImpersonation = Boolean(effectiveEmailNorm) && effectiveEmailNorm !== authUserEmail;

    const authPerms = await resolverPermissoes(base44, authUser.email);
    const authIsAdminByRole = String(authUser.role || '').toLowerCase() === 'admin';
    const authIsAdmin = authIsAdminByRole;

    if (wantsImpersonation && !authIsAdmin) {
      return Response.json(
        { error: 'Ação não permitida: somente administradores podem usar effectiveEmail.' },
        { status: 403 },
      );
    }

    const isImpersonating = wantsImpersonation && authIsAdmin;
    const targetEmail = isImpersonating ? effectiveEmailNorm : authUser.email;
    const targetPerms = isImpersonating
      ? await resolverPermissoes(base44, targetEmail)
      : authPerms;
    // Escopo global (tipo_acesso=admin) NÃO é privilégio funcional absoluto.
    // Bypass funcional cabe apenas ao administrador real da plataforma e
    // nunca deve ser herdado pelo usuário efetivo durante impersonação.
    const targetIsAdmin = !isImpersonating && authIsAdminByRole;

    // Correção/exclusão lógica de publicação já cadastrada: exclusiva da flag
    // `pode_corrigir_publicacoes`. Aplica-se a TODOS, inclusive admin.
    if (entityName === 'PublicacaoExOfficio' && (operation === 'update' || operation === 'delete')) {
      const tocaCorrecaoExclusiva = Object.keys(data || {})
        .some((chave) => CAMPOS_EXCLUSIVOS_CORRECAO_PUBLICACAO.has(chave));
      if (tocaCorrecaoExclusiva && !(await possuiPermissaoCorrecaoPublicacao(base44, authUser.email))) {
        return Response.json(
          {
            error: 'Acesso negado: correção de publicações é exclusiva do usuário autorizado.',
            requiredPermission: 'pode_corrigir_publicacoes',
          },
          { status: 403 },
        );
      }
    }

    if (entityName === 'ModeloNotaColetiva') {
      return operarModeloNotaColetiva({ base44, operation, registroId, data, permitido: targetIsAdmin || targetPerms.actions?.gerir_templates === true });
    }

    // ---- Leitura administrativa de permissões (service-only) ----
    // Mantém PerfilPermissao/UsuarioAcesso com RLS fechada e concentra a leitura
    // no mesmo gateway já utilizado pelas gravações administrativas.
    if (operation === 'admin_list' || operation === 'admin_get') {
      if (!ENTIDADES_LEITURA_ADMIN_PERMISSOES.has(entityName)) {
        return Response.json(
          { error: `Leitura administrativa não permitida para ${entityName}.` },
          { status: 400 },
        );
      }

      const requiredActions = entityName === 'PerfilPermissao'
        ? ['gerir_perfis_permissao', 'gerir_permissoes']
        : ['gerir_permissoes_usuarios', 'gerir_permissoes'];
      const allowed = targetIsAdmin || requiredActions.some((action) => targetPerms.actions?.[action] === true);
      if (!allowed) {
        return Response.json(
          { error: `Acesso negado: permissão administrativa insuficiente para consultar ${entityName}.` },
          { status: 403 },
        );
      }

      if (operation === 'admin_get') {
        const row = await base44.asServiceRole.entities[entityName].get(registroId).catch(() => null);
        if (!row) return Response.json({ error: `${entityName} ${registroId} não encontrado.` }, { status: 404 });
        return Response.json({ ok: true, data: row });
      }

      const sort = entityName === 'PerfilPermissao' ? 'nome_perfil' : 'nome_usuario';
      const rows = await base44.asServiceRole.entities[entityName].list(sort, 1000, 0);
      return Response.json({ ok: true, data: Array.isArray(rows) ? rows : [] });
    }

    // ---- Identificar militar_id alvo ----
    // Entidades administrativas não pertencem ao escopo de um militar específico.
    let exigeEscopoMilitar = !ENTIDADES_SEM_ESCOPO_MILITAR.has(entityName);
    let militarAlvoId = null;
    let registroExistente = null;

    if (operation === 'bulk') {
      // No bulk, a validação de escopo é interna ao loop de itens
    } else if (operation === 'create') {
      militarAlvoId = data?.militar_id ? String(data.militar_id) : null;
      if (!militarAlvoId && entityName === 'FeriasTag') {
        const feriasId = String(data?.ferias_id || '');
        if (feriasId) {
          const [f] = await base44.asServiceRole.entities.Ferias.filter({ id: feriasId }, undefined, 1, 0, ['militar_id']);
          militarAlvoId = f?.militar_id ? String(f.militar_id) : null;
        }
      }
      if (!militarAlvoId && ENTIDADES_FILHAS_CARD.has(entityName)) {
        militarAlvoId = await resolverMilitarIdPorCard(base44, data?.card_id);
      }
    } else {
      // update / delete: buscar registro existente para obter militar_id canônico
      registroExistente = await buscarRegistroExistente(base44, entityName, registroId);
      if (!registroExistente) {
        return Response.json(
          { error: `${entityName} ${registroId} não encontrado.` },
          { status: 404 },
        );
      }
      militarAlvoId = registroExistente.militar_id ? String(registroExistente.militar_id) : null;
      if (!militarAlvoId && entityName === 'FeriasTag') {
        const feriasId = String(registroExistente?.ferias_id || '');
        if (feriasId) {
          const [f] = await base44.asServiceRole.entities.Ferias.filter({ id: feriasId }, undefined, 1, 0, ['militar_id']);
          militarAlvoId = f?.militar_id ? String(f.militar_id) : null;
        }
      }
      if (!militarAlvoId && ENTIDADES_FILHAS_CARD.has(entityName)) {
        militarAlvoId = await resolverMilitarIdPorCard(base44, registroExistente?.card_id);
      }
    }

    if (entityName === 'PublicacaoExOfficio' && (registroExistente?.coletiva === true || data.coletiva === true || Object.hasOwn(data, 'militares_ids') || Object.hasOwn(data, 'militares_vinculados'))) {
      if (registroExistente?.procedimento_id || data.procedimento_id || TIPOS_RP_PROCEDIMENTO.includes(data.tipo)) {
        return Response.json({ error: 'Atos de procedimento são registrados na própria ficha.' }, { status: 409 });
      }
      const permissaoColetiva = await base44.functions.invoke('getUserPermissions', isImpersonating ? { effectiveEmail: targetEmail } : {});
      const authzColetiva = permissaoColetiva?.data ?? permissaoColetiva;
      if (authzColetiva?.error) return Response.json({ error: authzColetiva.error }, { status: 403 });
      return await operarPublicacaoColetiva({ base44, operation, data, registro: registroExistente, authz: authzColetiva, admin: targetIsAdmin, email: targetEmail, userId: authUser.id, listarEscopo: listarMilitarIdsDoEscopo });
    }

    const publicacaoProcedimento = entityName === 'PublicacaoExOfficio'
      && (operation === 'create' ? data.procedimento_id : registroExistente?.procedimento_id)
      && TIPOS_RP_SEM_MILITAR.includes(operation === 'create' ? data.tipo : registroExistente?.tipo);
    const militarNovo = publicacaoProcedimento && operation === 'update' && Object.hasOwn(data, 'militar_id')
      ? String(data.militar_id || '').trim()
      : militarAlvoId;
    const alterouMilitarProcedimento = publicacaoProcedimento && operation === 'update'
      && (militarNovo || '') !== (militarAlvoId || '');

    if (publicacaoProcedimento && ((!militarAlvoId && !militarNovo) || alterouMilitarProcedimento)) {
      if (alterouMilitarProcedimento && !targetIsAdmin && targetPerms.actions?.editar_publicacoes !== true) {
        return Response.json({ error: 'A alteração do militar exige permissão para editar publicações.' }, { status: 403 });
      }
      if (operation !== 'create') {
        const acesso = await base44.functions.invoke('procedimentosEscopado', {
          action: 'validarAcessoPublicacao', id: registroExistente.procedimento_id,
          ...(isImpersonating ? { effectiveEmail: targetEmail } : {}),
        }).catch((error) => error?.response);
        if (acesso?.data?.ok !== true) {
          return Response.json({ error: acesso?.data?.error || 'Sem acesso ao procedimento da publicação.' }, { status: 403 });
        }
      }
      if (alterouMilitarProcedimento && !targetIsAdmin) {
        const permitidos = await listarMilitarIdsDoEscopo(base44, targetPerms.acessos);
        if (permitidos !== null && [militarAlvoId, militarNovo].some((id) => id && !permitidos.includes(id))) {
          return Response.json({ error: 'Acesso negado: militar fora do seu escopo.' }, { status: 403 });
        }
      }
      exigeEscopoMilitar = false;
    }

    // Operações 'bulk' não possuem um único militarAlvoId no topo;
    // a validação de escopo é realizada individualmente por item no loop bulk.
    if (
      exigeEscopoMilitar
      && !militarAlvoId
      && operation !== 'bulk'
      && !targetIsAdmin
      && !targetPerms.isAdminByAccess
    ) {
      return Response.json(
        { error: 'Não foi possível identificar o militar_id alvo desta operação dentro de um escopo restrito.' },
        { status: 400 },
      );
    }

    // ---- Bloqueio de troca de militar_id em update por restrito ----
    if (exigeEscopoMilitar && operation === 'update' && !targetIsAdmin && !targetPerms.isAdminByAccess) {
      if (data && Object.prototype.hasOwnProperty.call(data, 'militar_id')) {
        const militarIdNoPayload = data.militar_id ? String(data.militar_id) : null;
        if (militarIdNoPayload && militarIdNoPayload !== militarAlvoId) {
          return Response.json(
            { error: 'Acesso negado: você não pode alterar o militar_id de um registro existente.' },
            { status: 403 },
          );
        }
      }
    }

    // ---- Validação de escopo ----
    if (exigeEscopoMilitar && !targetIsAdmin && operation !== 'bulk') {
      const idsPermitidos = await listarMilitarIdsDoEscopo(base44, targetPerms.acessos);
      if (idsPermitidos !== null) {
        const setPermitidos = new Set(idsPermitidos.map(String));
        if (!setPermitidos.has(militarAlvoId)) {
          console.warn('[cudEscopado] tentativa fora do escopo', {
            targetEmail,
            entityName,
            operation,
            militarAlvoId,
          });
          return Response.json(
            { error: 'Acesso negado: militar fora do seu escopo.', militarAlvoId },
            { status: 403 },
          );
        }
      }
    }

    // ---- Validação de permissão funcional (PERMISSIONS_MAP) ----
    // Admin: bypass. Não-admin: precisa ter a action mapeada.
    if (!targetIsAdmin) {
      if (entityName === 'ContratoDesignacaoMilitar' && operation !== 'bulk') {
        const statusContratoPayload = normalizarStatusContratoDesignacao(data?.status_contrato);
        let allowed = false;
        let requiredPermission = null;
        if (operation === 'create') {
          requiredPermission = 'criar_contrato_designacao';
          allowed = possuiActionContratoDesignacao(targetPerms.actions, 'criar_contrato_designacao');
        } else if (operation === 'update' && statusContratoPayload === 'encerrado') {
          requiredPermission = 'encerrar_contrato_designacao';
          allowed = possuiActionContratoDesignacao(targetPerms.actions, 'encerrar_contrato_designacao');
        } else if (operation === 'update' && statusContratoPayload === 'cancelado') {
          requiredPermission = 'cancelar_contrato_designacao';
          allowed = possuiActionContratoDesignacao(targetPerms.actions, 'cancelar_contrato_designacao');
        } else if (operation === 'update' || operation === 'renovar') {
          requiredPermission = 'editar_metadados_contrato_designacao';
          allowed = possuiActionContratoDesignacao(targetPerms.actions, 'editar_metadados_contrato_designacao');
        } else if (operation === 'delete') {
          requiredPermission = 'excluir_contrato_designacao';
          allowed = possuiActionContratoDesignacao(targetPerms.actions, 'excluir_contrato_designacao');
        }
        if (!allowed) {
          return Response.json(
            { error: 'Acesso negado: permissão funcional insuficiente.', requiredPermission },
            { status: 403 },
          );
        }
      } else if (entityName === 'JISO' && operation !== 'bulk') {
        let allowed = false;
        let requiredPermission = null;
        if (operation === 'create' || operation === 'update') {
          requiredPermission = 'registrar_decisao_jiso';
          allowed = targetPerms.actions?.['registrar_decisao_jiso'] === true;
        } else if (operation === 'delete') {
          requiredPermission = 'gerir_jiso';
          allowed = targetPerms.actions?.['gerir_jiso'] === true;
        }
        if (!allowed) {
          return Response.json(
            { error: 'Acesso negado: permissão funcional insuficiente.', requiredPermission },
            { status: 403 },
          );
        }
      } else if (entityName === 'RegistroLivro' && operation === 'update') {
        const statusDestino = String(data?.status || '').trim().toLowerCase();
        const alteraBg = Object.prototype.hasOwnProperty.call(data || {}, 'numero_bg')
          || Object.prototype.hasOwnProperty.call(data || {}, 'data_bg')
          || statusDestino === 'publicado';
        const chavesRegistroLivro = Object.keys(data || {});
        const apenasApostilamento = chavesRegistroLivro.length > 0
          && chavesRegistroLivro.every((key) => ['apostilada_por_id', 'foi_apostilada'].includes(key));
        const apenasTornarSemEfeito = chavesRegistroLivro.length > 0
          && chavesRegistroLivro.every((key) => ['tornada_sem_efeito_por_id', 'foi_tornada_sem_efeito'].includes(key));
        const requiredPermission = alteraBg
          ? 'publicar_bg'
          : apenasApostilamento
            ? 'apostilar_publicacao'
            : apenasTornarSemEfeito
              ? 'tornar_sem_efeito_publicacao'
              : 'editar_livro';
        if (targetPerms.actions?.[requiredPermission] !== true) {
          return Response.json(
            { error: 'Acesso negado: permissão funcional insuficiente.', requiredPermission },
            { status: 403 },
          );
        }
      } else if (entityName === 'Atestado' && operation === 'update') {
        const chaves = Object.keys(data || {});
        const apenas = (permitidas) => chaves.length > 0 && chaves.every((chave) => permitidas.has(chave));
        const statusPublicacaoDestino = String(data?.status_publicacao || '').trim().toLowerCase();
        const alteraBg = Object.prototype.hasOwnProperty.call(data || {}, 'numero_bg')
          || Object.prototype.hasOwnProperty.call(data || {}, 'data_bg')
          || statusPublicacaoDestino === 'publicado';

        const camposApostilamento = new Set(['apostilada_por_id', 'foi_apostilada']);
        const camposTornarSemEfeito = new Set(['tornada_sem_efeito_por_id', 'foi_tornada_sem_efeito']);
        const ehApostilamento = apenas(camposApostilamento);
        const ehTornarSemEfeito = apenas(camposTornarSemEfeito);

        const camposGestaoJiso = new Set(['necessita_jiso', 'status_jiso', 'data_jiso_agendada', 'hora_jiso_agendada']);
        const statusGestaoPermitidos = new Set(['Aguardando JISO', 'Em análise']);
        const ehGestaoJiso = apenas(camposGestaoJiso)
          && (data?.necessita_jiso === undefined || data?.necessita_jiso === true)
          && (data?.status_jiso === undefined || statusGestaoPermitidos.has(String(data.status_jiso)));

        const camposDecisaoJiso = new Set(['dias_original', 'dias_jiso', 'data_termino_jiso', 'data_retorno_jiso', 'jiso_id']);
        const ehReflexoDecisaoJiso = apenas(camposDecisaoJiso);

        const camposAtaJiso = new Set(['status_jiso', 'status_publicacao', 'arquivo_ata_jiso']);
        const ehPublicacaoAtaJiso = apenas(camposAtaJiso)
          && data?.status_jiso === 'Homologado pela JISO';

        const camposHomologacao = new Set(['homologado_comandante', 'status_jiso', 'status_publicacao']);
        const ehPublicacaoHomologacao = apenas(camposHomologacao)
          && data?.homologado_comandante === true
          && data?.status_jiso === 'Homologado pelo Comandante';

        let allowed = false;
        let requiredPermission = 'editar_atestados';
        if (alteraBg) {
          requiredPermission = 'publicar_bg';
          allowed = targetPerms.actions?.['publicar_bg'] === true;
        } else if (ehApostilamento) {
          requiredPermission = 'apostilar_publicacao';
          allowed = targetPerms.actions?.['apostilar_publicacao'] === true;
        } else if (ehTornarSemEfeito) {
          requiredPermission = 'tornar_sem_efeito_publicacao';
          allowed = targetPerms.actions?.['tornar_sem_efeito_publicacao'] === true;
        } else if (ehGestaoJiso) {
          requiredPermission = 'gerir_jiso';
          allowed = targetPerms.actions?.['gerir_jiso'] === true;
        } else if (ehReflexoDecisaoJiso) {
          requiredPermission = 'registrar_decisao_jiso';
          allowed = targetPerms.actions?.['registrar_decisao_jiso'] === true;
        } else if (ehPublicacaoAtaJiso) {
          requiredPermission = 'publicar_ata_jiso';
          allowed = targetPerms.actions?.['publicar_ata_jiso'] === true;
        } else if (ehPublicacaoHomologacao) {
          requiredPermission = 'publicar_homologacao';
          allowed = targetPerms.actions?.['publicar_homologacao'] === true;
        } else {
          allowed = targetPerms.actions?.['editar_atestados'] === true;
        }

        if (!allowed) {
          return Response.json(
            { error: 'Acesso negado: permissão funcional insuficiente.', requiredPermission },
            { status: 403 },
          );
        }
      } else if (entityName === 'CardComentario' && operation === 'create') {
        const cardPai = await buscarCardPaiQuadro(base44, data?.card_id);
        const comentarioAutomatico = data?.origem_automatica === true;
        const permitido = comentarioAutomatico
          ? possuiAlgumaAction(
              targetPerms.actions,
              'visualizar_quadro_operacional',
              'gerir_quadro',
              'mover_card',
              'arquivar_card',
              'gerir_jiso',
              'adicionar_atestados',
              'editar_atestados',
            )
          : targetPerms.actions?.['visualizar_quadro_operacional'] === true;
        if (!permitido) {
          return Response.json(
            { error: 'Acesso negado: permissão funcional insuficiente.', requiredPermission: comentarioAutomatico ? 'ação compatível com a origem automática do card' : 'visualizar_quadro_operacional' },
            { status: 403 },
          );
        }
        if (comentarioAutomatico && !ehCardJisoAutomatico(cardPai) && targetPerms.actions?.['gerir_quadro'] !== true && targetPerms.actions?.['mover_card'] !== true && targetPerms.actions?.['arquivar_card'] !== true) {
          return Response.json({ error: 'Acesso negado: comentário automático incompatível com a origem do card.' }, { status: 403 });
        }
      } else if (entityName === 'CardChecklistItem' && operation === 'create') {
        const cardPai = await buscarCardPaiQuadro(base44, data?.card_id);
        const permitido = targetPerms.actions?.['gerir_acoes_operacionais'] === true
          || (ehCardJisoAutomatico(cardPai) && possuiAlgumaAction(targetPerms.actions, 'gerir_jiso', 'adicionar_atestados', 'editar_atestados'))
          || targetPerms.actions?.['gerir_quadro'] === true;
        if (!permitido) {
          return Response.json(
            { error: 'Acesso negado: permissão funcional insuficiente.', requiredPermission: 'gerir_acoes_operacionais' },
            { status: 403 },
          );
        }
      } else if (entityName === 'CardVinculo' && operation !== 'bulk') {
        const cardIdVinculo = operation === 'create' ? data?.card_id : registroExistente?.card_id;
        const cardPai = await buscarCardPaiQuadro(base44, cardIdVinculo);
        const tipoVinculo = String((operation === 'create' ? data?.tipo_vinculo : registroExistente?.tipo_vinculo) || '');
        const permitidoAutomacaoJiso = tipoVinculo === 'Atestado'
          && ehCardJisoAutomatico(cardPai)
          && possuiAlgumaAction(targetPerms.actions, 'gerir_jiso', 'adicionar_atestados', 'editar_atestados');
        const permitido = targetPerms.actions?.['gerir_quadro'] === true || permitidoAutomacaoJiso;
        if (!permitido) {
          return Response.json(
            { error: 'Acesso negado: permissão funcional insuficiente.', requiredPermission: 'gerir_quadro' },
            { status: 403 },
          );
        }
      } else if (entityName === 'CardOperacional' && operation === 'create') {
        const ehAutomacaoJiso = data?.criado_automaticamente === true && String(data?.origem_tipo || '') === 'Atestado/JISO';
        const permitido = targetPerms.actions?.['gerir_quadro'] === true
          || (ehAutomacaoJiso && possuiAlgumaAction(targetPerms.actions, 'gerir_jiso', 'adicionar_atestados', 'editar_atestados'));
        if (!permitido) {
          return Response.json(
            { error: 'Acesso negado: permissão funcional insuficiente.', requiredPermission: ehAutomacaoJiso ? 'permissão de Atestados/JISO compatível' : 'gerir_quadro' },
            { status: 403 },
          );
        }
      } else if (entityName === 'CardOperacional' && operation === 'update') {
        const chaves = Object.keys(data || {});
        const apenas = (permitidas) => chaves.length > 0 && chaves.every((chave) => permitidas.has(chave));
        let requiredPermission = 'gerir_quadro';
        if (apenas(new Set(['comentarios_count']))) requiredPermission = 'visualizar_quadro_operacional';
        else if (Object.prototype.hasOwnProperty.call(data || {}, 'arquivado')) requiredPermission = 'arquivar_card';
        else if (apenas(new Set(['coluna_id', 'ordem', 'comentarios_count']))) requiredPermission = 'mover_card';
        else if (apenas(new Set(['prazo']))) requiredPermission = 'gerir_jiso';

        const cardAtual = registroExistente || {};
        const camposSyncJiso = new Set([
          'titulo', 'descricao', 'militar_nome_snapshot', 'prazo', 'protocolo',
          'referencia_externa_id', 'origem_tipo', 'criado_automaticamente', 'coluna_id',
          'status', 'origem_status', 'comentarios_count', 'checklist_resumo',
        ]);
        const ehSyncJiso = ehCardJisoAutomatico(cardAtual)
          && chaves.length > 0
          && chaves.every((chave) => camposSyncJiso.has(chave));
        const possuiSyncJiso = ehSyncJiso
          && possuiAlgumaAction(targetPerms.actions, 'gerir_jiso', 'adicionar_atestados', 'editar_atestados');

        if (!possuiSyncJiso && targetPerms.actions?.[requiredPermission] !== true) {
          return Response.json(
            { error: 'Acesso negado: permissão funcional insuficiente.', requiredPermission },
            { status: 403 },
          );
        }
        if (possuiSyncJiso && data?.origem_tipo !== undefined && String(data.origem_tipo) !== String(registroExistente?.origem_tipo || 'Atestado/JISO')) {
          return Response.json({ error: 'Acesso negado: automação JISO não pode alterar a origem do card.' }, { status: 403 });
        }
      } else if (entityName === 'HistoricoPromocaoMilitarV2') {
        if (!targetIsAdmin) {
          return Response.json(
            { error: 'Acesso negado: alterações no histórico de promoções são restritas ao administrador da plataforma.', requiredPermission: 'platform_admin' },
            { status: 403 },
          );
        }
        if (
          ['update', 'delete'].includes(operation)
          && String(registroExistente?.promocao_id || '').trim()
        ) {
          return Response.json(
            {
              error: 'Registro vinculado a promoção oficial. Faça a manutenção pela tela da promoção para preservar a cadeia documental.',
              motivo: 'historico_vinculado_promocao_bloqueado',
              promocao_id: String(registroExistente.promocao_id),
            },
            { status: 409 },
          );
        }
      } else if (entityName === 'Militar' && operation === 'update') {
        const chaves = Object.keys(data || {});
        const camposAntiguidadeAdmin = new Set(['posto_graduacao', 'quadro']);
        const somenteAntiguidade = chaves.length > 0 && chaves.every((chave) => camposAntiguidadeAdmin.has(chave));
        if (!targetIsAdmin || !somenteAntiguidade) {
          return Response.json(
            { error: 'Acesso negado: esta rota de Militar aceita somente correção administrativa de posto/quadro.', requiredPermission: 'platform_admin' },
            { status: 403 },
          );
        }
      } else if (entityName === 'SolicitacaoAtualizacao' && operation === 'create') {
        // Solicitar correção não altera diretamente a ficha: basta estar autenticado e
        // possuir o militar alvo dentro do próprio escopo organizacional já validado acima.
        // A decisão/aplicação permanece exclusiva do fluxo administrativo portal_servicos.
      } else if (['Promocao', 'PromocaoMilitar', 'ConfiguracaoAntiguidade'].includes(entityName)) {
        if (!targetIsAdmin) {
          return Response.json({ error: 'Acesso negado: gestão de promoções/antiguidade é restrita ao administrador da plataforma.', requiredPermission: 'platform_admin' }, { status: 403 });
        }
      } else if (entityName === 'Medico' && operation !== 'create') {
        if (!targetIsAdmin) {
          return Response.json({ error: 'Acesso negado: manutenção do cadastro de médicos é administrativa.', requiredPermission: 'platform_admin' }, { status: 403 });
        }
      } else if (entityName === 'SubtipoDOEMS') {
        if (!targetIsAdmin) {
          return Response.json({ error: 'Acesso negado: manutenção de subtipos DOEMS é administrativa.', requiredPermission: 'platform_admin' }, { status: 403 });
        }
      } else if (entityName === 'Medalha' && operation !== 'bulk') {
        const origemRegistro = String(data?.origem_registro || registroExistente?.origem_registro || '').trim().toUpperCase();
        const ehFluxoIndicacao = origemRegistro.startsWith('INDICACAO_') || origemRegistro.startsWith('APURACAO_');
        let requiredPermission = operation === 'delete'
          ? 'excluir_medalhas'
          : (operation === 'create' && ehFluxoIndicacao ? 'indicar_medalhas' : 'adicionar_medalhas');
        const statusFinal = String(data?.status || registroExistente?.status || '').trim().toUpperCase();
        if (operation === 'update') {
          requiredPermission = statusFinal === 'INDICADA' && ehFluxoIndicacao
            ? 'indicar_medalhas'
            : 'editar_medalhas';
        }
        if (statusFinal === 'CONCEDIDA') requiredPermission = 'conceder_medalhas';
        if (statusFinal === 'CANCELADA' && String(data?.observacoes || '').includes('[RESET]')) requiredPermission = 'resetar_indicacoes_medalhas';
        if (data?.override_admin === true) requiredPermission = 'editar_medalhas';
        if (targetPerms.actions?.[requiredPermission] !== true) {
          return Response.json(
            { error: 'Acesso negado: permissão funcional insuficiente.', requiredPermission },
            { status: 403 },
          );
        }
      } else if (entityName === 'PublicacaoExOfficio' && operation === 'create') {
        const tipoPublicacao = String(data?.tipo || '').trim();
        let requiredPermissions = ['adicionar_publicacoes'];
        if (tipoPublicacao === 'Ata JISO') requiredPermissions = ['publicar_ata_jiso'];
        else if (tipoPublicacao === 'Homologação de Atestado') requiredPermissions = ['publicar_homologacao'];
        else if (tipoPublicacao === 'Apostila') requiredPermissions = ['apostilar_publicacao'];
        else if (tipoPublicacao === 'Tornar sem Efeito') requiredPermissions = ['tornar_sem_efeito_publicacao'];

        const informaBg = (data?.numero_bg && data?.data_bg) || String(data?.status || '').trim().toLowerCase() === 'publicado';
        if (informaBg && !['Ata JISO', 'Homologação de Atestado'].includes(tipoPublicacao)) {
          requiredPermissions = [...requiredPermissions, 'publicar_bg'];
        }
        const faltantes = [...new Set(requiredPermissions)].filter((permission) => targetPerms.actions?.[permission] !== true);
        if (faltantes.length > 0) {
          return Response.json(
            { error: 'Acesso negado: permissão funcional insuficiente.', requiredPermission: faltantes.join(' e ') },
            { status: 403 },
          );
        }
      } else if (entityName === 'PublicacaoExOfficio' && operation === 'update') {
        const statusDestino = String(data?.status || '').trim().toLowerCase();
        const alteraBg = Object.prototype.hasOwnProperty.call(data || {}, 'numero_bg')
          || Object.prototype.hasOwnProperty.call(data || {}, 'data_bg')
          || statusDestino === 'publicado';
        const apenasApostilamento = Object.keys(data || {}).length > 0
          && Object.keys(data || {}).every((key) => ['apostilada_por_id', 'foi_apostilada'].includes(key));
        const apenasTornarSemEfeito = Object.keys(data || {}).length > 0
          && Object.keys(data || {}).every((key) => ['tornada_sem_efeito_por_id', 'foi_tornada_sem_efeito'].includes(key));
        const requiredPermission = alteraBg
          ? 'publicar_bg'
          : apenasApostilamento
            ? 'apostilar_publicacao'
            : apenasTornarSemEfeito
              ? 'tornar_sem_efeito_publicacao'
              : 'editar_publicacoes';
        if (targetPerms.actions?.[requiredPermission] !== true) {
          return Response.json(
            { error: 'Acesso negado: permissão funcional insuficiente.', requiredPermission },
            { status: 403 },
          );
        }
      } else if (entityName === 'PeriodoAquisitivo' && operation === 'update') {
        const requiredPermission = Object.prototype.hasOwnProperty.call(data || {}, 'status')
          ? 'alterar_status_periodo_aquisitivo'
          : 'editar_periodo_aquisitivo';
        if (targetPerms.actions?.[requiredPermission] !== true) {
          return Response.json(
            { error: 'Acesso negado: permissão funcional insuficiente.', requiredPermission },
            { status: 403 },
          );
        }
      } else if (entityName === 'CreditoExtraFerias' && operation === 'update') {
        const statusCredito = String(data?.status || '').trim().toUpperCase();
        const possuiGozo = Object.prototype.hasOwnProperty.call(data || {}, 'gozo_ferias_id');
        let requiredPermission = 'editar_credito_extra_ferias';
        if (statusCredito === 'CANCELADO') requiredPermission = 'cancelar_credito_extra_ferias';
        else if (possuiGozo && String(data?.gozo_ferias_id || '').trim()) requiredPermission = 'vincular_credito_extra_ferias';
        else if (possuiGozo) requiredPermission = 'remover_vinculo_credito_extra_ferias';
        if (targetPerms.actions?.[requiredPermission] !== true) {
          return Response.json(
            { error: 'Acesso negado: permissão funcional insuficiente.', requiredPermission },
            { status: 403 },
          );
        }
      } else {
      const mapaEntidade = PERMISSIONS_MAP[entityName];
      const requiredPermission = mapaEntidade ? mapaEntidade[operation] : null;
      if (!requiredPermission) {
        console.warn('[cudEscopado] operação não mapeada', { entityName, operation });
        return Response.json(
          { error: 'Acesso negado: operação não mapeada para esta entidade.' },
          { status: 403 },
        );
      }
      const requiredPermissions = Array.isArray(requiredPermission) ? requiredPermission : [requiredPermission];
      const possui = requiredPermissions.some((permission) => targetPerms.actions?.[permission] === true);
      if (!possui) {
        console.warn('[cudEscopado] permissão funcional insuficiente', {
          targetEmail,
          entityName,
          operation,
          requiredPermissions,
        });
        return Response.json(
          { error: 'Acesso negado: permissão funcional insuficiente.', requiredPermission: requiredPermissions.join(' ou ') },
          { status: 403 },
        );
      }
      }
    }

    if (operation === 'renovar') {
      const contrato = await renovarContratoDesignacao(base44.asServiceRole.entities.ContratoDesignacaoMilitar, registroId, data, targetEmail);
      return Response.json({ ok: true, data: contrato });
    }

    let dataValidada = data;
    if (entityName === 'PeriodoAquisitivo' && operation === 'create' && data.origem_geracao === 'automatica') {
      const porMilitar = await agruparContratosParaGeracao(base44, [String(militarAlvoId)]);
      validarPeriodoAutomaticoContrato(data, porMilitar.get(String(militarAlvoId)) || []);
      const { origem_geracao, ...periodo } = data;
      dataValidada = periodo;
    }

    // ========== BULK ==========
    if (operation === 'bulk') {
      const itensBulk = Array.isArray(payload?.itens) ? payload.itens : [];
      if (itensBulk.length > BULK_MAX_ITEMS) return Response.json({ error: `Limite de ${BULK_MAX_ITEMS} itens por chamada bulk.` }, { status: 400 });

      const militarIdsEscopo = targetIsAdmin ? null : await listarMilitarIdsDoEscopo(base44, targetPerms.acessos);
      const isInScope = (mid) => militarIdsEscopo === null || (mid && militarIdsEscopo.includes(String(mid)));

      const svcBulk = base44.asServiceRole.entities[entityName];
      const resultados = [];
      const militaresGeracao = entityName === 'PeriodoAquisitivo'
        ? [...new Set(itensBulk.filter((item) => item.origem_geracao === 'automatica' && item.militar_id && isInScope(item.militar_id))
          .map((item) => String(item.militar_id)))]
        : [];
      const contratosGeracao = await agruparContratosParaGeracao(base44, militaresGeracao);

      // Pre-carregar dados para validação em lote se necessário
      const feriasPorId = new Map();
      if (entityName === 'FeriasTag') {
        const fids = Array.from(new Set(itensBulk.map((it) => String(it?.ferias_id || '')).filter(Boolean)));
        for (let i = 0; i < fids.length; i += 100) {
          const grupo = fids.slice(i, i + 100);
          const lista = await base44.asServiceRole.entities.Ferias.filter({ id: { $in: grupo } }, undefined, 200, 0, ['id', 'militar_id']);
          (lista || []).forEach((f) => feriasPorId.set(String(f.id), f));
        }
      }

      for (const raw of itensBulk) {
        try {
          const itemAcao = String(raw?.acao || 'create').trim().toLowerCase();
          const subOp = itemAcao === 'aplicar' ? 'create' : (itemAcao === 'encerrar' || itemAcao === 'remover') ? 'update' : itemAcao;

          // 1) Permissão funcional do item
          let requiredPermission = entityName === 'CardOperacional' && subOp === 'update'
            ? 'mover_card'
            : PERMISSIONS_MAP[entityName]?.[subOp];
          if (entityName === 'PeriodoAquisitivo' && subOp === 'update' && Object.prototype.hasOwnProperty.call(raw || {}, 'status')) {
            requiredPermission = 'alterar_status_periodo_aquisitivo';
          }
          if (entityName === 'CreditoExtraFerias' && subOp === 'update') {
            const statusCredito = String(raw?.status || '').trim().toUpperCase();
            const possuiGozo = Object.prototype.hasOwnProperty.call(raw || {}, 'gozo_ferias_id');
            requiredPermission = statusCredito === 'CANCELADO'
              ? 'cancelar_credito_extra_ferias'
              : possuiGozo && String(raw?.gozo_ferias_id || '').trim()
                ? 'vincular_credito_extra_ferias'
                : possuiGozo
                  ? 'remover_vinculo_credito_extra_ferias'
                  : 'editar_credito_extra_ferias';
          }
          if (entityName === 'Medalha' && subOp === 'update') {
            const statusItem = String(raw?.status || '').trim().toUpperCase();
            requiredPermission = statusItem === 'CANCELADA' && String(raw?.observacoes || '').includes('[RESET]')
              ? 'resetar_indicacoes_medalhas'
              : statusItem === 'CONCEDIDA'
                ? 'conceder_medalhas'
                : 'editar_medalhas';
          }
          const requiredPermissions = Array.isArray(requiredPermission) ? requiredPermission : [requiredPermission].filter(Boolean);
          if (!targetIsAdmin && (requiredPermissions.length === 0 || !requiredPermissions.some((permission) => targetPerms.actions?.[permission] === true))) {
            resultados.push({ ok: false, error: 'Sem permissão para esta ação no item.', item: raw });
            continue;
          }

          // 2) Escopo do item
          let mid = raw?.militar_id;
          let registroBulkExistente = null;
          if (entityName === 'FeriasTag') mid = feriasPorId.get(String(raw?.ferias_id))?.militar_id;
          if ((entityName === 'CardOperacional' || entityName === 'Medalha') && subOp === 'update') {
            const itemIdSeguro = String(raw?.id || '').trim();
            if (!itemIdSeguro) {
              resultados.push({ ok: false, error: 'ID do registro é obrigatório para atualização em lote.', item: raw });
              continue;
            }
            registroBulkExistente = await buscarRegistroExistente(base44, entityName, itemIdSeguro);
            if (!registroBulkExistente) {
              resultados.push({ ok: false, error: 'Registro não encontrado.', item: raw });
              continue;
            }
            mid = registroBulkExistente?.militar_id || null;
          }

          const exigeScope = !ENTIDADES_SEM_ESCOPO_MILITAR.has(entityName);
          if (exigeScope && !isInScope(mid)) {
            resultados.push({ ok: false, error: 'Militar fora do escopo.', item: raw });
            continue;
          }

          // 3) Preparar e Executar (sequencial dentro do bulk para garantir regras de negócio como unset principal)
          let itemData = { ...raw };
          delete itemData.acao;
          const itemId = itemData.id;
          delete itemData.id;
          if ((entityName === 'CardOperacional' || entityName === 'Medalha') && subOp === 'update') {
            // Nunca aceitar troca de militar_id pelo payload do bulk; o vínculo
            // canônico vem exclusivamente do registro existente no backend.
            delete itemData.militar_id;
          }

          if (entityName === 'MilitarFuncao') {
            itemData = await prepararFuncaoMilitar({ base44, operation: subOp, id: itemId, data: itemData, militarId: mid });
          } else if (entityName === 'MilitarTag') {
            itemData = await prepararMilitarTag({ base44, operation: subOp, id: itemId, data: itemData, militarId: mid });
          } else if (entityName === 'FeriasTag') {
            itemData = await prepararFeriasTag({ base44, operation: subOp, id: itemId, data: itemData, feriasId: raw.ferias_id });
          }

          if (entityName === 'PeriodoAquisitivo' && subOp === 'create' && itemData.origem_geracao === 'automatica') {
            validarPeriodoAutomaticoContrato(itemData, contratosGeracao.get(String(mid)) || []);
            delete itemData.origem_geracao;
          }

          let res;
          if (subOp === 'create') {
            res = await svcBulk.create(itemData);
          } else {
            res = await svcBulk.update(itemId, itemData);
          }
          resultados.push({ ok: true, id: res.id || itemId, item: raw });
        } catch (e) {
          resultados.push({ ok: false, error: e.message, item: raw });
        }
      }

      return Response.json({ total: resultados.length, sucesso: resultados.filter((r) => r.ok).length, resultados });
    }

    if (entityName === 'UsuarioAcesso' && operation === 'create') {
      const emailNormalizado = normalizeEmail(data?.user_email);
      if (!emailNormalizado) {
        return Response.json({ error: 'user_email é obrigatório para criar UsuarioAcesso.' }, { status: 400 });
      }
      const acessoExistente = await buscarUsuarioAcessoPorEmail(base44, emailNormalizado);
      if (acessoExistente) {
        return Response.json({ error: DUPLICATE_ACCESS_MESSAGE }, { status: 409 });
      }
      dataValidada = { ...data, user_email: emailNormalizado };
    }
    if (entityName === 'HistoricoPromocaoMilitarV2' && operation === 'create') {
      dataValidada = { ...data, created_by: data?.created_by || targetEmail, updated_by: targetEmail };
    } else if (entityName === 'HistoricoPromocaoMilitarV2' && operation === 'update') {
      dataValidada = { ...data, updated_by: targetEmail };
    } else if (entityName === 'ContratoDesignacaoMilitar') {
      dataValidada = await prepararContratoDesignacaoMilitar({
        base44,
        operation,
        registroId,
        data,
        registroExistente,
        militarAlvoId,
        userEmail: targetEmail,
      });
    } else if (entityName === 'MilitarFuncao') {
      dataValidada = await prepararFuncaoMilitar({ base44, operation, id: registroId, data, registroAtual: registroExistente, militarId: militarAlvoId });
    } else if (entityName === 'MilitarTag') {
      dataValidada = await prepararMilitarTag({ base44, operation, id: registroId, data, registroAtual: registroExistente, militarId: militarAlvoId });
    } else if (entityName === 'FeriasTag') {
      const feriasId = String(data?.ferias_id || registroExistente?.ferias_id || '');
      dataValidada = await prepararFeriasTag({ base44, operation, id: registroId, data, registroAtual: registroExistente, feriasId });
    } else if (entityName === 'FuncaoMilitar') {
      dataValidada = await prepararFuncaoMilitarCatalogo({ base44, operation, id: registroId, data, registroAtual: registroExistente });
    } else if (entityName === 'TagGrupo') {
      dataValidada = await prepararTagGrupoCatalogo({ base44, operation, id: registroId, data, registroAtual: registroExistente });
    } else if (entityName === 'Tag') {
      dataValidada = await prepararTagCatalogo({ base44, operation, id: registroId, data, registroAtual: registroExistente });
    }

    // ---- Barreira de integridade da família de Férias (autoridade final) ----
    // Aplica-se a create/update de Ferias. Impede que a soma da família
    // ultrapasse o direito operacional real do período (motor canônico).
    if (entityName === 'Ferias' && (operation === 'create' || operation === 'update')) {
      await validarIntegridadeFamiliaFerias({
        base44,
        operation,
        registroId,
        dataFinal: operation === 'update' ? { ...registroExistente, ...dataValidada } : dataValidada,
        registroExistente,
        militarId: militarAlvoId,
      });
    }

    if (['operacao_token','operacao_promocao_token','cadastro_anterior_promocao'].some(c => Object.hasOwn(dataValidada || {},c))) {
      return Response.json({error:'Campo interno de operação oficial.',motivo:'campo_operacional_protegido'}, {status:409});
    }
    // Operações oficiais passam pelas funções coordenadas, nunca por CRUD genérico.
    const statusOficiaisPromocao = ['publicada_parcial','publicada','publicado','consolidada','consolidado','ativa','ativo','historica','homologada'];
    const oficialExistente = statusOficiaisPromocao.includes(String(registroExistente?.status || '').trim().toLowerCase());
    if (entityName === 'Promocao' && operation === 'update' && oficialExistente) {
      const camposOficiais = ['status','posto_graduacao','quadro','data_promocao','data_publicacao','boletim_referencia','ato_referencia','observacoes','total_militares_vinculados'];
      if (camposOficiais.some(campo => Object.hasOwn(dataValidada || {},campo) && String(dataValidada[campo] ?? '').trim() !== String(registroExistente[campo] ?? '').trim())) {
        return Response.json({error:'Use a manutenção coordenada da promoção publicada.',motivo:'manutencao_oficial_exige_sincronizacao'}, {status:409});
      }
    }
    if (entityName === 'PromocaoMilitar' && ['create','update'].includes(operation)) {
      const camposProtegidos = ['status','publicado','historico_promocao_v2_id','atualizar_cadastro_militar','resultado_aplicacao_cadastro','ordem','cadastro_anterior_promocao'];
      const possuiCadeia = oficialExistente || registroExistente?.publicado === true || Boolean(registroExistente?.historico_promocao_v2_id);
      const alterouProtegido = camposProtegidos.some(campo => Object.hasOwn(dataValidada || {},campo) && String(dataValidada[campo] ?? '').trim() !== String(registroExistente?.[campo] ?? '').trim());
      const publicouDiretamente = dataValidada?.publicado === true || Boolean(dataValidada?.historico_promocao_v2_id) || statusOficiaisPromocao.includes(String(dataValidada?.status || '').trim().toLowerCase());
      if ((operation === 'create' && publicouDiretamente) || (operation === 'update' && alterouProtegido && (possuiCadeia || publicouDiretamente))) {
        return Response.json({error:'Vínculo oficial deve ser mantido pelo fluxo de publicação ou reversão.',motivo:'vinculo_oficial_protegido'}, {status:409});
      }
    }

    // ---- Barreiras de integridade de Promoções/Antiguidade ----
    // A validação vive no backend para impedir que chamadas diretas, concorrentes
    // ou telas antigas criem filhos órfãos ou apaguem parte da cadeia oficial.
    if (entityName === 'PromocaoMilitar' && ['create', 'update'].includes(operation)) {
      const promocaoId = String(dataValidada?.promocao_id || registroExistente?.promocao_id || '').trim();
      const militarId = String(dataValidada?.militar_id || registroExistente?.militar_id || '').trim();

      if (operation === 'update') {
        if (
          Object.prototype.hasOwnProperty.call(dataValidada || {}, 'promocao_id')
          && promocaoId !== String(registroExistente?.promocao_id || '').trim()
        ) {
          return Response.json(
            { error: 'Não é permitido mover um militar entre promoções. Remova-o do rascunho e faça um novo vínculo.' },
            { status: 409 },
          );
        }
        if (
          Object.prototype.hasOwnProperty.call(dataValidada || {}, 'militar_id')
          && militarId !== String(registroExistente?.militar_id || '').trim()
        ) {
          return Response.json(
            { error: 'Não é permitido trocar o militar de um vínculo de promoção existente.' },
            { status: 409 },
          );
        }
      }

      if (!promocaoId || !await buscarRegistroExistente(base44, 'Promocao', promocaoId)) {
        return Response.json(
          { error: 'Promoção pai não encontrada. O vínculo não foi gravado para evitar registro órfão.', motivo: 'promocao_pai_ausente' },
          { status: 409 },
        );
      }
      if (!militarId || !await buscarRegistroExistente(base44, 'Militar', militarId)) {
        return Response.json(
          { error: 'Militar não encontrado. O vínculo não foi gravado para evitar registro órfão.', motivo: 'militar_ausente' },
          { status: 409 },
        );
      }
    }

    if (
      entityName === 'HistoricoPromocaoMilitarV2'
      && operation === 'create'
      && String(dataValidada?.promocao_id || '').trim()
    ) {
      const promocaoId = String(dataValidada.promocao_id).trim();
      if (!await buscarRegistroExistente(base44, 'Promocao', promocaoId)) {
        return Response.json(
          { error: 'Promoção pai não encontrada. O histórico oficial não foi criado.', motivo: 'promocao_pai_ausente' },
          { status: 409 },
        );
      }
    }

    if (entityName === 'Promocao' && operation === 'delete') {
      const [itensVinculados, historicosVinculados] = await Promise.all([
        base44.asServiceRole.entities.PromocaoMilitar.filter(
          { promocao_id: registroId },
          undefined,
          1,
          0,
          ['id'],
        ),
        base44.asServiceRole.entities.HistoricoPromocaoMilitarV2.filter(
          { promocao_id: registroId },
          undefined,
          1,
          0,
          ['id'],
        ),
      ]);
      if ((itensVinculados || []).length > 0 || (historicosVinculados || []).length > 0) {
        return Response.json(
          {
            error: 'Exclusão bloqueada: a promoção possui militares ou históricos vinculados.',
            motivo: 'promocao_com_dependencias',
          },
          { status: 409 },
        );
      }
    }

    if (entityName === 'PromocaoMilitar' && operation === 'delete') {
      const promocaoId = String(registroExistente?.promocao_id || '').trim();
      const militarId = String(registroExistente?.militar_id || '').trim();
      const possuiVinculoOficial = Boolean(
        registroExistente?.publicado
        || String(registroExistente?.historico_promocao_v2_id || '').trim()
        || ['publicado', 'publicada', 'retificado', 'retificada', 'cancelado', 'cancelada'].includes(
          String(registroExistente?.status || '').trim().toLowerCase(),
        )
      );
      const historicosRelacionados = promocaoId && militarId
        ? await base44.asServiceRole.entities.HistoricoPromocaoMilitarV2.filter(
          { promocao_id: promocaoId, militar_id: militarId },
          undefined,
          1,
          0,
          ['id'],
        )
        : [];

      if (possuiVinculoOficial || (historicosRelacionados || []).length > 0) {
        return Response.json(
          {
            error: 'Exclusão direta bloqueada: use a reversão ou a exclusão administrativa da cadeia da promoção.',
            motivo: 'item_promocao_com_cadeia_oficial',
          },
          { status: 409 },
        );
      }
    }

    // ---- Preservação da trilha documental de promoções publicadas ----
    // A tela envia o formulário completo. Se uma versão antiga/concorrente
    // vier com ato ou boletim em branco, preservamos o valor já publicado;
    // assim um salvamento de outro campo não apaga a referência oficial.
    if (entityName === 'Promocao' && operation === 'update' && registroExistente) {
      const statusFinal = String(dataValidada?.status ?? registroExistente?.status ?? '').trim().toLowerCase();
      const promocaoPublicada = ['publicada', 'publicado', 'consolidada', 'consolidado', 'publicada_parcial'].includes(statusFinal);
      if (promocaoPublicada) {
        dataValidada = { ...dataValidada };
        for (const campo of ['boletim_referencia', 'ato_referencia']) {
          const valorNovo = String(dataValidada?.[campo] ?? '').trim();
          const valorAtual = String(registroExistente?.[campo] ?? '').trim();
          if (!valorNovo && valorAtual) dataValidada[campo] = registroExistente[campo];
        }
      }
    }

    if (entityName === 'Atestado' && operation === 'delete') {
      const links = await base44.asServiceRole.entities.JISOAtestado.filter({ atestado_id: registroId, status: 'Ativo' }, undefined, 1, 0);
      if (links?.length) return Response.json({ error: 'O atestado está vinculado a uma JISO. Preserve o histórico ou retire o vínculo antes da exclusão.', code: 'ATESTADO_VINCULADO_JISO' }, { status: 409 });
    }
    if (entityName === 'PublicacaoExOfficio' && (data?.jiso_id || registroExistente?.jiso_id)) {
      if (operation === 'create') return Response.json({ error: 'Crie a ata pelo processo JISO.', code: 'USE_JISO_GATEWAY' }, { status: 409 });
      if (data.jiso_id && data.jiso_id !== registroExistente?.jiso_id) return Response.json({ error: 'Não é permitido trocar o processo JISO da ata.' }, { status: 409 });
      validatePublication({ ...registroExistente, ...dataValidada });
      if (operation === 'update') dataValidada.status = publicationStatus({ ...registroExistente, ...dataValidada });
    }
    const tipoRPPertenceAProcedimento = entityName === 'PublicacaoExOfficio'
      && TIPOS_RP_PROCEDIMENTO.includes(dataValidada?.tipo);

    if (entityName === 'PublicacaoExOfficio' && operation === 'create'
      && (tipoRPPertenceAProcedimento || data.procedimento_id || data.procedimento_prazo_id)) {
      const validacao = await base44.functions.invoke('procedimentosEscopado', {
        action: 'validarPublicacao',
        id: data.procedimento_id,
        ...(isImpersonating ? { effectiveEmail: targetEmail } : {}),
        data: { tipo: dataValidada.tipo, militar_id: militarAlvoId, procedimento_prazo_id: data.procedimento_prazo_id },
      }).catch((error) => error?.response);
      if (validacao?.data?.ok !== true) {
        return Response.json({ error: validacao?.data?.error || 'Não foi possível validar o ato do procedimento.' }, { status: 409 });
      }
    }
    if (entityName === 'PublicacaoExOfficio' && operation === 'update') {
      const camposVinculo = ['procedimento_id', 'procedimento_prazo_id'];
      const alterouVinculo = camposVinculo.some((campo) =>
        Object.hasOwn(data, campo) && String(data[campo] || '') !== String(registroExistente?.[campo] || ''),
      );
      const mudouTipo = dataValidada.tipo && dataValidada.tipo !== registroExistente?.tipo;
      if (alterouVinculo || (mudouTipo && (tipoRPPertenceAProcedimento || registroExistente?.procedimento_id))) {
        return Response.json({ error: 'O vínculo e o tipo do ato de procedimento não podem ser alterados.' }, { status: 409 });
      }
    }
    if (publicacaoProcedimento && (operation === 'create' || alterouMilitarProcedimento)) {
      dataValidada = { ...dataValidada, militar_id: militarNovo || '' };
      if (!militarNovo) {
        for (const campo of ['militar_nome', 'militar_posto', 'militar_matricula', 'militar_matricula_atual', 'militar_matricula_vinculo']) {
          dataValidada[campo] = '';
        }
      }
    }
    // ---- Idempotência do salvamento ----
    // Reenvio do mesmo formulário (clique duplo, retry após erro de rede ou
    // rate limit) devolve o registro já criado em vez de duplicá-lo.
    if (operation === 'create' && dataValidada?.token_idempotencia) {
      const jaCriado = await buscarPorTokenIdempotencia({
        base44,
        entityName,
        token: dataValidada.token_idempotencia,
      });
      if (jaCriado) {
        return Response.json({
          ok: true,
          entityName,
          operation,
          registroId: jaCriado.id,
          data: jaCriado,
          idempotente: true,
          meta: {
            authUserEmail: authUser.email,
            effectiveUserEmail: targetEmail,
            isImpersonating,
            targetIsAdmin,
            militarAlvoId,
            generatedAt: new Date().toISOString(),
          },
        });
      }
    }

    // ---- Trava de unicidade da nota para BG ----
    // Vale na criação e na alteração do número da nota. Publicações excluídas
    // logicamente não contam; a família (coletiva e vínculos) compartilha o número.
    if (ENTIDADES_PUBLICACAO_COM_NOTA.includes(entityName)) {
      const notaNova = normalizarNota(dataValidada?.nota_para_bg);
      const notaAtual = normalizarNota(registroExistente?.nota_para_bg);
      const deveValidarNota = operation === 'create'
        ? Boolean(notaNova)
        : Boolean(notaNova) && notaNova !== notaAtual;
      if (deveValidarNota) {
        const unicidade = await validarUnicidadeNotaPublicacao({
          base44,
          entityName,
          nota: dataValidada.nota_para_bg,
          registroAtual: registroExistente,
          usuario: authUser,
          operacao: operation,
          origem: 'cudEscopado',
        });
        if (!unicidade.ok) {
          return Response.json(
            { error: unicidade.mensagem, code: unicidade.code, existente: unicidade.existente },
            { status: 409 },
          );
        }
      }
    }

    // ---- Execução com service role ----
    const entity = getEntity(base44, entityName);
    let resultado = null;

    if (operation === 'create') {
      resultado = await fetchWithRetry(
        () => entity.create(dataValidada),
        `${entityName}.create`,
      );
    } else if (operation === 'update' || operation === 'encerrar' || operation === 'remover' || operation === 'desativar') {
      // Em update por restrito, garantimos que militar_id permaneça o canônico.
      const dataSegura = exigeEscopoMilitar && !targetIsAdmin && dataValidada
        ? { ...dataValidada, militar_id: militarAlvoId }
        : dataValidada;
      resultado = await fetchWithRetry(
        () => entity.update(registroId, dataSegura),
        `${entityName}.update:${registroId}`,
      );
    } else if (operation === 'delete') {
      if (entityName === 'ContratoDesignacaoMilitar') {
        console.info('[cudEscopado] exclusão controlada de contrato de designação', {
          registroId,
          militarAlvoId,
          targetEmail,
          authUserEmail: authUser.email,
          generatedAt: new Date().toISOString(),
        });
      }
      resultado = await fetchWithRetry(
        () => entity.delete(registroId),
        `${entityName}.delete:${registroId}`,
      );
    }

    if (entityName === 'PublicacaoExOfficio' && registroExistente?.jiso_id) {
      await syncJisoPublication(base44, operation === 'delete' ? registroExistente : { ...registroExistente, ...resultado }, operation === 'delete');
    }
    return Response.json({
      ok: true,
      entityName,
      operation,
      registroId: registroId || resultado?.id || null,
      data: resultado || null,
      meta: {
        authUserEmail: authUser.email,
        effectiveUserEmail: targetEmail,
        isImpersonating,
        targetIsAdmin,
        militarAlvoId,
        generatedAt: new Date().toISOString(),
      },
    });
  } catch (error) {
    const status = error?.response?.status || error?.status || 500;
    console.error('[cudEscopado] erro fatal', {
      message: error?.message,
      status,
    });
    const body = { error: error?.message || 'Erro interno em cudEscopado.' };
    if (error?.code) body.code = error.code;
    if (error?.detalhes) body.detalhes = error.detalhes;
    return Response.json(body, { status });
  }
}