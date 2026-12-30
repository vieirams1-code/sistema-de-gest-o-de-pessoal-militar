import { base44 as defaultBase44 } from '../api/base44Client.js';
import { isDataIsoDateOnly } from './contratosDesignacaoMilitarService.js';

let client = defaultBase44;

export function __setCudEscopadoClientDepsForTests(newClient) {
  client = newClient;
}

export function __resetCudEscopadoClientDepsForTests() {
  client = defaultBase44;
}

// =====================================================================
// cudEscopadoClient — Backend Hardening Lote 1
// ---------------------------------------------------------------------
// Cliente frontend para a Deno Function `cudEscopado`.
// Substitui chamadas diretas a base44.entities.X.create/update/delete
// para entidades sensíveis com validação de escopo militar no backend.
//
// Allowlist (espelha o backend):
//   - Ferias
//   - PeriodoAquisitivo
//   - Atestado
//   - RegistroLivro
//   - PublicacaoExOfficio
//   - ContratoDesignacaoMilitar (create/update/delete controlado)
//
// Em caso de falha (403 fora do escopo, 400 payload inválido, etc.),
// uma exceção é lançada com mensagem amigável extraída de response.data.error.
// =====================================================================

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


const CAMPOS_DATA_ISO_POR_ENTIDADE = {
  JISO: [
    'data_jiso',
  ],
  MilitarTag: [
    'data_aplicacao',
    'data_remocao',
  ],
  FeriasTag: [
    'data_aplicacao',
    'data_remocao',
  ],
  MilitarFuncao: [
    'data_inicio',
    'data_fim',
  ],
  ContratoDesignacaoMilitar: [
    'data_inicio_contrato',
    'data_inclusao_para_ferias',
    'data_fim_contrato',
    'data_publicacao',
  ],
  MilitarFuncao: ['data_inicio', 'data_fim'],
  MilitarTag: ['data_aplicacao', 'data_remocao'],
  FeriasTag: ['data_aplicacao', 'data_remocao'],
};

function validarDatasIsoEntity(entityName, data = {}) {
  const campos = CAMPOS_DATA_ISO_POR_ENTIDADE[entityName] || [];
  campos.forEach((campo) => {
    const valor = data?.[campo];
    if (valor && !isDataIsoDateOnly(valor)) {
      throw new Error(`cudEscopado: ${campo} deve estar no formato ISO yyyy-MM-dd.`);
    }
  });
}

function assertEntidadePermitida(entityName) {
  if (!ENTIDADES_PERMITIDAS.has(entityName)) {
    throw new Error(`cudEscopado: entidade "${entityName}" não é permitida no cliente.`);
  }
}

function extrairMensagemErro(err, fallback) {
  const data = err?.response?.data || err?.data;
  if (data?.error) return data.error;
  if (typeof data === 'string' && data) return data;
  return err?.message || fallback;
}

async function invocar(payload) {
  let response;
  try {
    response = await client.functions.invoke('cudEscopado', payload);
  } catch (err) {
    const msg = extrairMensagemErro(err, 'Falha ao executar cudEscopado.');
    const e = new Error(msg);
    const errorData = err?.response?.data || err?.data;
    if (errorData && typeof errorData === 'object') {
      Object.assign(e, errorData);
      e.message = msg;
    }
    e.cause = err;
    throw e;
  }

  const body = response?.data ?? response;
  if (body?.error) {
    const e = new Error(body.error);
    // Preserva dados de conflito (ex.: nota duplicada) para a tela.
    if (body?.code) e.code = body.code;
    if (body?.existente) e.existente = body.existente;
    throw e;
  }
  return body;
}

export async function listarAdminEscopado(entityName) {
  assertEntidadePermitida(entityName);
  if (!['PerfilPermissao', 'UsuarioAcesso'].includes(entityName)) {
    throw new Error(`cudEscopado: leitura administrativa não permitida para "${entityName}".`);
  }
  const resp = await invocar({ entityName, operation: 'admin_list' });
  const rows = resp?.data ?? resp;
  return Array.isArray(rows) ? rows : [];
}

export async function obterAdminEscopado(entityName, registroId) {
  assertEntidadePermitida(entityName);
  if (!['PerfilPermissao', 'UsuarioAcesso'].includes(entityName)) {
    throw new Error(`cudEscopado: leitura administrativa não permitida para "${entityName}".`);
  }
  if (!registroId) throw new Error('cudEscopado: registroId é obrigatório em obterAdminEscopado.');
  const resp = await invocar({
    entityName,
    operation: 'admin_get',
    registroId: String(registroId),
  });
  return resp?.data ?? resp ?? null;
}

export async function criarEscopado(entityName, data) {
  assertEntidadePermitida(entityName);
  validarDatasIsoEntity(entityName, data || {});
  const resp = await invocar({ entityName, operation: 'create', data: data || {} });
  return resp?.data || resp;
}

export async function atualizarEscopado(entityName, registroId, data) {
  assertEntidadePermitida(entityName);
  if (!registroId) throw new Error('cudEscopado: registroId é obrigatório em atualizar.');
  validarDatasIsoEntity(entityName, data || {});
  const resp = await invocar({
    entityName,
    operation: 'update',
    registroId: String(registroId),
    data: data || {},
  });
  return resp?.data || resp;
}

export async function renovarContratoDesignacaoEscopado(registroId, data, effectiveEmail) {
  if (!registroId) throw new Error('Selecione o contrato a renovar.');
  const resp = await invocar({
    entityName: 'ContratoDesignacaoMilitar',
    operation: 'renovar',
    registroId: String(registroId),
    data,
    ...(effectiveEmail ? { effectiveEmail } : {}),
  });
  return resp?.data || resp;
}

export async function bulkEscopado(entityName, itens) {
  assertEntidadePermitida(entityName);
  if (!Array.isArray(itens)) throw new Error('cudEscopado: itens deve ser um array.');
  const resp = await invocar({
    entityName,
    operation: 'bulk',
    itens,
  });
  return resp?.data || resp;
}

export async function encerrarEscopado(entityName, registroId, data) {
  assertEntidadePermitida(entityName);
  if (!registroId) throw new Error('cudEscopado: registroId é obrigatório em encerrar.');
  const resp = await invocar({
    entityName,
    operation: 'encerrar',
    registroId: String(registroId),
    data: data || {},
  });
  return resp?.data || resp;
}

export async function removerEscopado(entityName, registroId, data) {
  assertEntidadePermitida(entityName);
  if (!registroId) throw new Error('cudEscopado: registroId é obrigatório em remover.');
  const resp = await invocar({
    entityName,
    operation: 'remover',
    registroId: String(registroId),
    data: data || {},
  });
  return resp?.data || resp;
}

export async function desativarEscopado(entityName, registroId, data) {
  assertEntidadePermitida(entityName);
  if (!registroId) throw new Error('cudEscopado: registroId é obrigatório em desativar.');
  const resp = await invocar({
    entityName,
    operation: 'desativar',
    registroId: String(registroId),
    data: data || {},
  });
  return resp?.data || resp;
}

export async function excluirEscopado(entityName, registroId) {
  assertEntidadePermitida(entityName);
  if (!registroId) throw new Error('cudEscopado: registroId é obrigatório em excluir.');
  const resp = await invocar({
    entityName,
    operation: 'delete',
    registroId: String(registroId),
  });
  return resp?.data || resp;
}