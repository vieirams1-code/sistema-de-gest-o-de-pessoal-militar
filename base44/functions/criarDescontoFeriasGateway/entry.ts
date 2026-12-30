import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { normalizarNota, validarUnicidadeNotaPublicacao } from '../../shared/publicacoesUnicidade.ts';

// =====================================================================
// criarDescontoFeriasGateway — Fase 1 (Fundação e Gateway)
// ---------------------------------------------------------------------
// Gateway ÚNICO de criação de Desconto em Férias.
// Cria, de forma atômica do ponto de vista do frontend:
//   1) uma PublicacaoExOfficio do tipo interno "Dispensa com Desconto em Férias";
//   2) um registro DescontoFerias vinculado (publicacao_id).
//
// Regras desta fase:
//   - DescontoFerias nasce SEMPRE como status=pendente_publicacao, saldo_aplicado=false;
//   - NÃO altera saldo do PeriodoAquisitivo (mesmo que a publicação já nasça Publicado);
//   - status da publicação segue a regra padrão do RP (sem nota / com nota / com BG);
//   - idempotência: não cria DescontoFerias duplicado para a mesma publicacao_id;
//   - exige capacidades funcionais explícitas e escopo do militar alvo;
// =====================================================================

const TIPO_INTERNO = 'Dispensa com Desconto em Férias';
const STATUS_TRANSICAO_INDISPONIVEIS = new Set([
  'CANCELADO_POR_TRANSICAO',
  'MIGRADO_PARA_NOVA_CADEIA',
  'RECLASSIFICADO_LEGADO_ATIVA',
  'EXCLUIDO_DA_CADEIA',
  'INATIVADO_POR_TRANSICAO',
]);
const normalizeEmail = (e) => String(e || '').trim().toLowerCase();
const normalize = (v) => String(v ?? '').trim();

function isPeriodoDisponivelOperacional(periodo = {}) {
  if (!periodo) return false;
  if (periodo.inativo === true || normalize(periodo.status) === 'Inativo') return false;
  if (periodo.excluido_da_cadeia_designacao === true) return false;
  if (periodo.cancelado_transicao_contrato_id) return false;
  const statusTransicao = normalize(periodo.status_transicao_designacao).toUpperCase();
  if (statusTransicao && STATUS_TRANSICAO_INDISPONIVEIS.has(statusTransicao)) return false;
  if (periodo.origem_legado_designacao === true || periodo.legado_designacao === true) return false;
  return true;
}

function calcStatusPublicacao({ numero_bg, data_bg, nota_para_bg }) {
  if (numero_bg && data_bg) return 'Publicado';
  if (nota_para_bg) return 'Aguardando Publicação';
  return 'Aguardando Nota';
}

function calcDataFim(dataInicio, dias) {
  const base = new Date(`${String(dataInicio).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(base.getTime())) return '';
  base.setDate(base.getDate() + (Number(dias) - 1));
  return base.toISOString().slice(0, 10);
}

async function resolverAutorizacao(base44, payload, militarId, exigePublicarBg = false) {
  const response = await base44.functions.invoke('getUserPermissions', {
    ...(payload?.effectiveEmail ? { effectiveEmail: payload.effectiveEmail } : {}),
    scopeMilitarIds: [militarId],
  });
  const authz = response?.data ?? response ?? {};
  if (authz?.error) throw Object.assign(new Error(authz.error), { status: 403 });
  if (authz?.isAdmin !== true) {
    const required = ['criar_credito_extra_ferias', 'adicionar_publicacoes'];
    if (exigePublicarBg) required.push('publicar_bg');
    const faltantes = required.filter((action) => authz?.actions?.[action] !== true);
    if (faltantes.length) {
      throw Object.assign(new Error(`Acesso negado: requer ${faltantes.join(' e ')}.`), { status: 403 });
    }
  }
  if (authz?.scopeCheck?.allAllowed !== true) {
    throw Object.assign(new Error('Acesso negado: militar fora do escopo organizacional.'), { status: 403 });
  }
  return authz;
}

async function upsertAjusteDescontoFerias(base44, desconto, overrides = {}) {
  if (!desconto?.id) return null;
  const existentes = await base44.asServiceRole.entities.AjusteSaldoFerias
    .filter({ entidade_origem: 'DescontoFerias', entidade_origem_id: desconto.id })
    .catch(() => []);
  const existente = (existentes || [])[0];
  const nomeFormatado = [desconto.militar_posto, desconto.militar_nome].map(normalize).filter(Boolean).join(' ') || normalize(desconto.militar_nome);
  const data = {
    militar_id: desconto.militar_id || '',
    militar_nome: nomeFormatado,
    periodo_aquisitivo_id: desconto.periodo_aquisitivo_id || '',
    periodo_aquisitivo_ref: desconto.periodo_aquisitivo_ref || '',
    tipo: 'debito',
    dias: Math.max(0, Number(desconto.dias) || 0),
    motivo: 'Desconto em férias',
    origem: 'desconto_ferias',
    status: 'pendente_publicacao',
    publicacao_id: desconto.publicacao_id || '',
    entidade_origem: 'DescontoFerias',
    entidade_origem_id: desconto.id,
    observacoes: desconto.observacoes || '',
    criado_por_email: desconto.criado_por_email || '',
    ...overrides,
  };
  if (existente?.id) return base44.asServiceRole.entities.AjusteSaldoFerias.update(existente.id, data);
  return base44.asServiceRole.entities.AjusteSaldoFerias.create(data);
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const authUser = await base44.auth.me();
    if (!authUser) return Response.json({ error: 'Não autenticado.' }, { status: 401 });

    let payload = {};
    try { payload = await req.json(); } catch (_e) { payload = {}; }

    // ---- Validação de entrada ----
    const militarId = String(payload?.militar_id || '').trim();
    const periodoAquisitivoId = String(payload?.periodo_aquisitivo_id || '').trim();
    const dias = Number(payload?.dias);
    const dataInicio = String(payload?.data_inicio || '').slice(0, 10);
    const observacoes = String(payload?.observacoes || '');
    const notaParaBg = String(payload?.nota_para_bg || '');
    const numeroBg = String(payload?.numero_bg || '');
    const dataBg = String(payload?.data_bg || '').slice(0, 10);
    const textoPublicacao = String(payload?.texto_publicacao || '');

    const erros = [];
    if (!militarId) erros.push('militar_id é obrigatório.');
    if (!periodoAquisitivoId) erros.push('periodo_aquisitivo_id é obrigatório.');
    if (!Number.isInteger(dias) || dias <= 0) erros.push('dias deve ser um número inteiro maior que 0.');
    if (!dataInicio) erros.push('data_inicio é obrigatória.');
    if (erros.length) return Response.json({ error: erros.join(' ') }, { status: 400 });

    const authz = await resolverAutorizacao(base44, payload, militarId, Boolean(numeroBg && dataBg));
    const effectiveEmail = normalizeEmail(authz?.effectiveUserEmail || authUser.email);

    // ---- Carregar entidades de referência ----
    const periodo = await base44.asServiceRole.entities.PeriodoAquisitivo.get(periodoAquisitivoId).catch(() => null);
    if (!periodo) return Response.json({ error: 'Período aquisitivo não encontrado.' }, { status: 404 });
    if (String(periodo.militar_id) !== militarId) {
      return Response.json({ error: 'Período aquisitivo não pertence ao militar informado.' }, { status: 400 });
    }
    if (!isPeriodoDisponivelOperacional(periodo)) {
      return Response.json({ error: 'Não é permitido lançar desconto em período aquisitivo inativo, legado ou cancelado.' }, { status: 400 });
    }

    const militar = await base44.asServiceRole.entities.Militar.get(militarId).catch(() => null);
    if (!militar) return Response.json({ error: 'Militar não encontrado.' }, { status: 404 });

    // ---- Limite acumulado de 8 dias por período (ativos + pendentes) ----
    const existentes = await base44.asServiceRole.entities.DescontoFerias
      .filter({ periodo_aquisitivo_id: periodoAquisitivoId }).catch(() => []);
    const diasAcumulados = (existentes || [])
      .filter((d) => ['ativo', 'pendente_publicacao'].includes(String(d?.status || '')))
      .reduce((acc, d) => acc + Math.max(0, Number(d?.dias) || 0), 0);
    if (diasAcumulados + dias > 8) {
      return Response.json({
        error: `Limite de 8 dias por período aquisitivo excedido. Já acumulados: ${diasAcumulados}d, solicitados: ${dias}d.`,
      }, { status: 400 });
    }

    const dataFim = calcDataFim(dataInicio, dias);

    // ---- 0) Trava de unicidade da nota para BG ----
    if (normalizarNota(notaParaBg)) {
      const unicidade = await validarUnicidadeNotaPublicacao({
        base44,
        entityName: 'PublicacaoExOfficio',
        nota: notaParaBg,
        registroAtual: null,
        usuario: authUser,
        operacao: 'create',
        origem: 'desconto_ferias',
      });
      if (!unicidade.ok) {
        return Response.json(
          { error: unicidade.mensagem, code: unicidade.code, existente: unicidade.existente },
          { status: 409 },
        );
      }
    }

    // ---- 1) Criar PublicacaoExOfficio ----
    const statusPublicacao = calcStatusPublicacao({ numero_bg: numeroBg, data_bg: dataBg, nota_para_bg: notaParaBg });
    const publicacao = await base44.asServiceRole.entities.PublicacaoExOfficio.create({
      militar_id: militarId,
      militar_nome: militar.nome_completo || '',
      militar_posto: militar.posto_graduacao || '',
      militar_matricula: militar.matricula || '',
      tipo: TIPO_INTERNO,
      data_publicacao: dataBg || dataInicio,
      texto_publicacao: textoPublicacao,
      nota_para_bg: notaParaBg,
      numero_bg: numeroBg,
      data_bg: dataBg,
      status: statusPublicacao,
      observacoes,
      criado_por_email: effectiveEmail,
    });

    // ---- 2) Criar DescontoFerias vinculado (idempotente por publicacao_id) ----
    const jaExiste = await base44.asServiceRole.entities.DescontoFerias
      .filter({ publicacao_id: publicacao.id }).catch(() => []);
    if (jaExiste && jaExiste.length > 0) {
      const ajusteSaldoFerias = await upsertAjusteDescontoFerias(base44, jaExiste[0], {
        status: 'pendente_publicacao',
        publicacao_id: publicacao.id,
      });
      return Response.json({ ok: true, publicacao, descontoFerias: jaExiste[0], ajusteSaldoFerias, idempotente: true });
    }

    const descontoFerias = await base44.asServiceRole.entities.DescontoFerias.create({
      militar_id: militarId,
      militar_nome: militar.nome_completo || '',
      militar_posto: militar.posto_graduacao || '',
      militar_matricula: militar.matricula || '',
      periodo_aquisitivo_id: periodoAquisitivoId,
      periodo_aquisitivo_ref: periodo.ano_referencia || '',
      publicacao_id: publicacao.id,
      dias,
      data_inicio: dataInicio,
      data_fim: dataFim,
      status: 'pendente_publicacao',
      saldo_aplicado: false,
      observacoes,
      criado_por_email: effectiveEmail,
      criado_em: new Date().toISOString(),
    });
    const ajusteSaldoFerias = await upsertAjusteDescontoFerias(base44, descontoFerias);

    return Response.json({ ok: true, publicacao, descontoFerias, ajusteSaldoFerias });
  } catch (error) {
    const status = error?.response?.status || error?.status || 500;
    console.error('[criarDescontoFeriasGateway] erro', { message: error?.message, status });
    return Response.json({ error: error?.message || 'Erro ao criar desconto em férias.' }, { status });
  }
});