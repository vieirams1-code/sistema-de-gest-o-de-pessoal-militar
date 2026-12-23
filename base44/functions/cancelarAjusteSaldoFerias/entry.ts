import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

const STATUS_CANCELAVEIS = new Set(['ativo', 'rascunho', 'pendente_publicacao', 'pendente']);
const STATUS_GOZADA = new Set(['Gozada']);
const STATUS_PREVISTA = new Set(['Prevista', 'Autorizada', 'Em Curso', 'Interrompida']);
const STATUS_IMPACTO_FERIAS = new Set(['Gozada', 'Prevista', 'Autorizada', 'Em Curso', 'Interrompida']);
const ALERTA_PUBLICACAO = 'Ajuste cancelado no sistema. Verifique necessidade de regularização documental no RP.';
const normalizeEmail = (e) => String(e || '').trim().toLowerCase();
const normalize = (v) => String(v ?? '').trim();

function hasNumericValue(value) {
  return value !== null && value !== undefined && value !== '' && typeof value !== 'boolean' && Number.isFinite(Number(value));
}

function diasBase(periodo = {}) {
  for (const campo of ['dias_direito', 'dias_adquiridos', 'dias_base']) {
    if (hasNumericValue(periodo?.[campo])) return Number(periodo[campo]);
  }
  return 30;
}

function vinculadaAoPeriodo(item = {}, periodo = {}) {
  const militarItem = normalize(item?.militar_id);
  const militarPeriodo = normalize(periodo?.militar_id);
  if (militarItem && militarPeriodo && militarItem !== militarPeriodo) return false;
  if (item?.periodo_aquisitivo_id) return String(item.periodo_aquisitivo_id) === String(periodo.id || '');
  const refItem = normalize(item?.periodo_aquisitivo_ref || item?.ano_referencia);
  const refPeriodo = normalize(periodo?.ano_referencia || periodo?.referencia || periodo?.periodo_aquisitivo_ref);
  return Boolean(refItem && refPeriodo && refItem === refPeriodo);
}

function totaisPeriodo(periodo, ajustes = [], ferias = []) {
  const base = diasBase(periodo);
  const ativos = (ajustes || []).filter((a) => normalize(a?.status).toLowerCase() === 'ativo' && vinculadaAoPeriodo(a, periodo));
  const creditos = ativos.filter((a) => normalize(a?.tipo).toLowerCase() === 'credito').reduce((acc, a) => acc + Math.max(0, Number(a?.dias) || 0), 0);
  const debitos = ativos.filter((a) => normalize(a?.tipo).toLowerCase() === 'debito').reduce((acc, a) => acc + Math.max(0, Number(a?.dias) || 0), 0);
  const feriasDoPeriodo = (ferias || []).filter((f) => STATUS_IMPACTO_FERIAS.has(normalize(f?.status)) && vinculadaAoPeriodo(f, periodo));
  const diasGozados = feriasDoPeriodo.filter((f) => STATUS_GOZADA.has(normalize(f?.status))).reduce((acc, f) => acc + Math.max(0, Number(f?.dias) || 0), 0);
  const diasPrevistos = feriasDoPeriodo.filter((f) => STATUS_PREVISTA.has(normalize(f?.status))).reduce((acc, f) => acc + Math.max(0, Number(f?.dias) || 0), 0);
  const direitoLiquido = base + creditos - debitos;

  return {
    base,
    creditos,
    debitos,
    diasGozados,
    diasPrevistos,
    gozadosPrevistos: diasGozados + diasPrevistos,
    direitoLiquido,
    saldoRestante: direitoLiquido - (diasGozados + diasPrevistos),
  };
}

function isPeriodoVencido(periodo = {}) {
  if (!periodo?.data_limite_gozo) return false;
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const limite = new Date(`${String(periodo.data_limite_gozo).slice(0, 10)}T00:00:00`);
  return !Number.isNaN(limite.getTime()) && limite < hoje;
}

function calcularStatusPeriodo(periodo = {}, totais = {}) {
  if (periodo?.inativo || normalize(periodo?.status) === 'Inativo') return 'Inativo';
  const diasGozados = Number(totais?.diasGozados || 0);
  const diasPrevistos = Number(totais?.diasPrevistos || 0);
  const saldoRestante = Number(totais?.saldoRestante || 0);
  if (diasGozados > 0 && diasPrevistos <= 0 && saldoRestante <= 0) return 'Gozado';
  if (diasGozados > 0 && (diasPrevistos > 0 || saldoRestante > 0)) return 'Parcialmente Gozado';
  if (diasPrevistos > 0 && diasGozados <= 0) return 'Previsto';
  if (diasGozados <= 0 && diasPrevistos <= 0) {
    if (saldoRestante <= 0) return isPeriodoVencido(periodo) ? 'Vencido' : 'Pendente';
    if (normalize(periodo?.status) === 'Vencido' || isPeriodoVencido(periodo)) return 'Vencido';
    return 'Disponível';
  }
  return periodo?.status || 'Disponível';
}

async function resolverAutorizacao(base44, payload, militarId = null) {
  const request = {
    ...(payload?.effectiveEmail ? { effectiveEmail: payload.effectiveEmail } : {}),
    ...(militarId ? { scopeMilitarIds: [militarId] } : {}),
  };
  const response = await base44.functions.invoke('getUserPermissions', request);
  const authz = response?.data ?? response ?? {};
  if (authz?.error) throw Object.assign(new Error(authz.error), { status: 403 });
  if (authz?.isAdmin !== true && authz?.actions?.cancelar_ajuste_saldo_ferias !== true) {
    throw Object.assign(new Error('Acesso negado: requer cancelar_ajuste_saldo_ferias.'), { status: 403 });
  }
  if (militarId && authz?.scopeCheck?.allAllowed !== true) {
    throw Object.assign(new Error('Acesso negado: militar fora do escopo organizacional.'), { status: 403 });
  }
  return authz;
}

function anexarAuditoriaObservacoes(observacoes, texto) {
  return [normalize(observacoes), texto].filter(Boolean).join('\n');
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const authUser = await base44.auth.me();
    if (!authUser) return Response.json({ error: 'Não autenticado.' }, { status: 401 });

    let payload = {};
    try { payload = await req.json(); } catch (_e) { payload = {}; }

    const ajusteId = normalize(payload?.ajuste_id);
    const motivoCancelamento = normalize(payload?.motivo_cancelamento);

    if (!ajusteId) return Response.json({ error: 'ajuste_id é obrigatório.' }, { status: 400 });
    if (!motivoCancelamento) return Response.json({ error: 'motivo_cancelamento é obrigatório.' }, { status: 400 });

    await resolverAutorizacao(base44, payload);
    const ajuste = await base44.asServiceRole.entities.AjusteSaldoFerias.get(ajusteId).catch(() => null);
    if (!ajuste) return Response.json({ error: 'Ajuste de saldo de férias não encontrado.' }, { status: 404 });
    const authz = await resolverAutorizacao(base44, payload, String(ajuste?.militar_id || ''));
    const effectiveEmail = normalizeEmail(authz?.effectiveUserEmail || authUser.email);

    const statusAtual = normalize(ajuste?.status).toLowerCase();
    if (!STATUS_CANCELAVEIS.has(statusAtual)) {
      return Response.json({ error: 'Status atual não permite cancelamento.' }, { status: 409 });
    }

    // Bloqueio rigoroso de cancelamento direto para origens não manuais
    const origemAtual = normalize(ajuste?.origem).toLowerCase();
    const entidadeOrigem = normalize(ajuste?.entidade_origem);
    if (origemAtual === 'desconto_ferias' || entidadeOrigem === 'DescontoFerias') {
      return Response.json({
        error: 'Ajustes originados de Desconto em Férias não podem ser cancelados diretamente. Use o módulo Descontos em Férias para solicitar reversão via Tornar sem Efeito (BG).',
        code: 'ORIGEM_DESCONTO_FERIAS_BLOQUEADA',
      }, { status: 409 });
    }
    if (origemAtual && origemAtual !== 'manual') {
      return Response.json({
        error: `Ajustes com origem "${origemAtual}" não podem ser cancelados diretamente nesta tela. Gerencie pelo módulo de origem.`,
        code: 'ORIGEM_NAO_MANUAL_BLOQUEADA',
      }, { status: 409 });
    }

    const militarId = normalize(ajuste?.militar_id);
    const periodoId = normalize(ajuste?.periodo_aquisitivo_id);
    const periodo = periodoId
      ? await base44.asServiceRole.entities.PeriodoAquisitivo.get(periodoId).catch(() => null)
      : null;

    let ajustesMilitar = [];
    let feriasMilitar = [];
    if (periodo && militarId) {
      [ajustesMilitar, feriasMilitar] = await Promise.all([
        base44.asServiceRole.entities.AjusteSaldoFerias.filter({ militar_id: militarId }).catch(() => []),
        base44.asServiceRole.entities.Ferias.filter({ militar_id: militarId }).catch(() => []),
      ]);

      // Impede cancelar um crédito ativo se isso deixar o direito líquido negativo ou abaixo das férias já comprometidas
      if (statusAtual === 'ativo' && normalize(ajuste?.tipo).toLowerCase() === 'credito') {
        const ajustesSemEste = (ajustesMilitar || []).map((item) => (
          String(item?.id || '') === ajusteId ? { ...item, status: 'cancelado' } : item
        ));
        const totaisSemEste = totaisPeriodo(periodo, ajustesSemEste, feriasMilitar);
        if (totaisSemEste.direitoLiquido < 0) {
          return Response.json({
            error: 'Não é permitido cancelar este crédito porque deixaria o direito líquido do período negativo.',
            code: 'DIREITO_LIQUIDO_NEGATIVO',
          }, { status: 409 });
        }
        if (totaisSemEste.saldoRestante < 0) {
          return Response.json({
            error: `Não é permitido cancelar este crédito porque o período já possui ${totaisSemEste.gozadosPrevistos} dia(s) de férias cadastrados/gozados e o direito líquido cairia para ${totaisSemEste.direitoLiquido} dia(s). Ajuste ou remova as férias primeiro.`,
            code: 'FERIAS_EXCEDEM_DIREITO_APOS_CANCELAMENTO',
          }, { status: 409 });
        }
      }
    }

    const carimbo = new Date().toISOString();
    const auditoria = `[${carimbo}] Ajuste cancelado por ${effectiveEmail}. Motivo: ${motivoCancelamento}.`;
    const alerta = ajuste?.publicacao_id ? ALERTA_PUBLICACAO : '';
    const observacoes = anexarAuditoriaObservacoes(ajuste?.observacoes, [alerta, auditoria].filter(Boolean).join(' '));

    const ajusteSaldoFerias = await base44.asServiceRole.entities.AjusteSaldoFerias.update(ajusteId, {
      status: 'cancelado',
      cancelado_em: carimbo,
      cancelado_por_email: effectiveEmail,
      motivo_cancelamento: motivoCancelamento,
      observacoes,
    });

    // Sincroniza campos derivados no PeriodoAquisitivo mantendo dias_direito intacto
    let periodoAtualizado = null;
    if (periodo && periodoId) {
      const ajustesAtualizados = (ajustesMilitar || []).map((item) => (
        String(item?.id || '') === ajusteId ? ajusteSaldoFerias : item
      ));
      const totaisFinais = totaisPeriodo(periodo, ajustesAtualizados, feriasMilitar);
      const novoStatus = calcularStatusPeriodo(periodo, totaisFinais);
      periodoAtualizado = await base44.asServiceRole.entities.PeriodoAquisitivo.update(periodoId, {
        dias_base: totaisFinais.base,
        dias_total: totaisFinais.direitoLiquido,
        dias_gozados: totaisFinais.diasGozados,
        dias_previstos: totaisFinais.diasPrevistos,
        dias_saldo: totaisFinais.saldoRestante,
        creditos_ativos: totaisFinais.creditos,
        debitos_ativos: totaisFinais.debitos,
        direito_liquido: totaisFinais.direitoLiquido,
        saldo_disponivel: totaisFinais.saldoRestante,
        saldo_restante: totaisFinais.saldoRestante,
        status: novoStatus,
      });
    }

    return Response.json({ ok: true, ajusteSaldoFerias, periodoAtualizado });
  } catch (error) {
    const status = error?.status || error?.response?.status || 500;
    console.error('[cancelarAjusteSaldoFerias] erro', { message: error?.message, status });
    return Response.json({ error: error?.message || 'Erro ao cancelar ajuste de saldo de férias.' }, { status });
  }
});
