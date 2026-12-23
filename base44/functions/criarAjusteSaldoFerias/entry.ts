import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

const TIPOS_VALIDOS = new Set(['credito', 'debito']);
const STATUS_GOZADA = new Set(['Gozada']);
const STATUS_PREVISTA = new Set(['Prevista', 'Autorizada', 'Em Curso', 'Interrompida']);
const STATUS_IMPACTO_FERIAS = new Set(['Gozada', 'Prevista', 'Autorizada', 'Em Curso', 'Interrompida']);
const STATUS_FERIAS_BLOQUEIA_DEBITO = STATUS_IMPACTO_FERIAS;
const STATUS_TRANSICAO_INDISPONIVEIS = new Set([
  'CANCELADO_POR_TRANSICAO',
  'MIGRADO_PARA_NOVA_CADEIA',
  'RECLASSIFICADO_LEGADO_ATIVA',
  'EXCLUIDO_DA_CADEIA',
  'INATIVADO_POR_TRANSICAO',
]);
const normalizeEmail = (e) => String(e || '').trim().toLowerCase();
const normalize = (v) => String(v ?? '').trim();

function hasNumericValue(value) {
  return value !== null && value !== undefined && value !== '' && typeof value !== 'boolean' && Number.isFinite(Number(value));
}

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

async function resolverAutorizacao(base44, payload, militarId) {
  const request = {
    ...(payload?.effectiveEmail ? { effectiveEmail: payload.effectiveEmail } : {}),
    ...(militarId ? { scopeMilitarIds: [militarId] } : {}),
  };
  const response = await base44.functions.invoke('getUserPermissions', request);
  const authz = response?.data ?? response ?? {};
  if (authz?.error) throw Object.assign(new Error(authz.error), { status: 403 });
  if (authz?.isAdmin !== true && authz?.actions?.criar_ajuste_saldo_ferias !== true) {
    throw Object.assign(new Error('Acesso negado: requer criar_ajuste_saldo_ferias.'), { status: 403 });
  }
  if (militarId && authz?.scopeCheck?.allAllowed !== true) {
    throw Object.assign(new Error('Acesso negado: militar fora do escopo organizacional.'), { status: 403 });
  }
  return authz;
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

function feriasImpactaPeriodo(item = {}, periodo = {}) {
  if (!STATUS_IMPACTO_FERIAS.has(normalize(item?.status))) return false;
  return vinculadaAoPeriodo(item, periodo);
}

function totaisPeriodo(periodo, ajustes = [], ferias = []) {
  const base = diasBase(periodo);
  const ativos = (ajustes || []).filter((a) => normalize(a?.status).toLowerCase() === 'ativo' && vinculadaAoPeriodo(a, periodo));
  const creditos = ativos.filter((a) => normalize(a?.tipo).toLowerCase() === 'credito').reduce((acc, a) => acc + Math.max(0, Number(a?.dias) || 0), 0);
  const debitos = ativos.filter((a) => normalize(a?.tipo).toLowerCase() === 'debito').reduce((acc, a) => acc + Math.max(0, Number(a?.dias) || 0), 0);
  const feriasDoPeriodo = (ferias || []).filter((f) => feriasImpactaPeriodo(f, periodo));
  const diasGozados = feriasDoPeriodo.filter((f) => STATUS_GOZADA.has(normalize(f?.status))).reduce((acc, f) => acc + Math.max(0, Number(f?.dias) || 0), 0);
  const diasPrevistos = feriasDoPeriodo.filter((f) => STATUS_PREVISTA.has(normalize(f?.status))).reduce((acc, f) => acc + Math.max(0, Number(f?.dias) || 0), 0);
  const gozadosPrevistos = diasGozados + diasPrevistos;
  const direitoLiquido = base + creditos - debitos;

  return { base, creditos, debitos, diasGozados, diasPrevistos, gozadosPrevistos, direitoLiquido, saldoRestante: direitoLiquido - gozadosPrevistos };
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

function nomeMilitar(militar = {}) {
  return [militar?.posto_graduacao, militar?.nome_guerra || militar?.nome_completo || militar?.nome]
    .map(normalize).filter(Boolean).join(' ') || normalize(militar?.nome_completo);
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const authUser = await base44.auth.me();
    if (!authUser) return Response.json({ error: 'Não autenticado.' }, { status: 401 });

    let payload = {};
    try { payload = await req.json(); } catch (_e) { payload = {}; }

    const militarId = normalize(payload?.militar_id);
    const periodoId = normalize(payload?.periodo_aquisitivo_id);
    const tipo = normalize(payload?.tipo).toLowerCase();
    const dias = Number(payload?.dias);
    const motivo = normalize(payload?.motivo);
    const observacoes = normalize(payload?.observacoes);

    const erros = [];
    if (!militarId) erros.push('militar_id é obrigatório.');
    if (!periodoId) erros.push('periodo_aquisitivo_id é obrigatório.');
    if (!TIPOS_VALIDOS.has(tipo)) erros.push('tipo deve ser credito ou debito.');
    if (!Number.isInteger(dias) || dias <= 0) erros.push('dias deve ser um número inteiro maior que 0.');
    if (!motivo) erros.push('motivo é obrigatório.');
    if (erros.length) return Response.json({ error: erros.join(' ') }, { status: 400 });

    const authz = await resolverAutorizacao(base44, payload, militarId);
    const effectiveEmail = normalizeEmail(authz?.effectiveUserEmail || authUser.email);

    const militar = await base44.asServiceRole.entities.Militar.get(militarId).catch(() => null);
    if (!militar) return Response.json({ error: 'Militar não encontrado.' }, { status: 404 });

    const periodo = await base44.asServiceRole.entities.PeriodoAquisitivo.get(periodoId).catch(() => null);
    if (!periodo) return Response.json({ error: 'Período aquisitivo não encontrado.' }, { status: 404 });
    if (String(periodo?.militar_id || '') !== militarId) {
      return Response.json({ error: 'Período aquisitivo não pertence ao militar informado.' }, { status: 400 });
    }
    if (!isPeriodoDisponivelOperacional(periodo)) {
      return Response.json({ error: 'Não é permitido lançar ajuste em período aquisitivo inativo, legado ou cancelado.' }, { status: 400 });
    }

    const [ajustesMilitar, ferias] = await Promise.all([
      base44.asServiceRole.entities.AjusteSaldoFerias.filter({ militar_id: militarId }).catch(() => []),
      base44.asServiceRole.entities.Ferias.filter({ militar_id: militarId }).catch(() => []),
    ]);
    const warnings = [];
    if (tipo === 'debito') {
      const feriasBloqueadoras = (ferias || []).filter((f) => (
        STATUS_FERIAS_BLOQUEIA_DEBITO.has(normalize(f?.status)) && vinculadaAoPeriodo(f, periodo)
      ));
      if (feriasBloqueadoras.length > 0) {
        const qtd = feriasBloqueadoras.length;
        const plural = qtd === 1 ? 'férias cadastrada' : `${qtd} frações de férias cadastradas`;
        return Response.json({
          error: `Este período possui ${plural}. Remova ou cancele as férias existentes, registre o débito e depois cadastre novamente as férias com o saldo atualizado.`,
          code: 'PERIODO_COM_FERIAS_CADASTRADAS',
          ferias_encontradas: qtd,
        }, { status: 400 });
      }
      const totaisProjetados = totaisPeriodo(
        periodo,
        [...(ajustesMilitar || []), { militar_id: militarId, periodo_aquisitivo_id: periodoId, tipo, dias, status: 'ativo' }],
        ferias || [],
      );
      if (totaisProjetados.direitoLiquido < 0) {
        return Response.json({ error: 'Débito não permitido: deixaria o direito líquido negativo.' }, { status: 400 });
      }
    }

    const ajusteSaldoFerias = await base44.asServiceRole.entities.AjusteSaldoFerias.create({
      militar_id: militarId,
      militar_nome: nomeMilitar(militar),
      periodo_aquisitivo_id: periodoId,
      periodo_aquisitivo_ref: normalize(periodo?.ano_referencia || periodo?.referencia || periodo?.periodo_aquisitivo_ref || periodoId),
      tipo,
      dias,
      motivo,
      origem: 'manual',
      status: 'ativo',
      observacoes,
      criado_por_email: effectiveEmail,
      created_by: effectiveEmail,
    });

    // Sincroniza campos derivados no PeriodoAquisitivo mantendo dias_direito intacto (base imutável)
    const totaisFinais = totaisPeriodo(periodo, [...(ajustesMilitar || []), ajusteSaldoFerias], ferias || []);
    const novoStatus = calcularStatusPeriodo(periodo, totaisFinais);
    const periodoAtualizado = await base44.asServiceRole.entities.PeriodoAquisitivo.update(periodoId, {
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

    return Response.json({ ok: true, ajusteSaldoFerias, periodoAtualizado, warnings });
  } catch (error) {
    const status = error?.status || error?.response?.status || 500;
    console.error('[criarAjusteSaldoFerias] erro', { message: error?.message, status });
    return Response.json({ error: error?.message || 'Erro ao criar ajuste de saldo de férias.' }, { status });
  }
});
