import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

const TIPO_DESCONTO = 'Dispensa com Desconto em Férias';
const TIPO_TSE = 'Tornar sem Efeito';
const STATUS_FERIAS_BLOQUEIO = ['Gozada', 'Finalizada', 'Retornada', 'Concluída', 'Encerrada'];
const STATUS_GOZADA = new Set(['Gozada']);
const STATUS_PREVISTA = new Set(['Prevista', 'Autorizada', 'Em Curso', 'Interrompida']);
const STATUS_IMPACTO_FERIAS = new Set(['Gozada', 'Prevista', 'Autorizada', 'Em Curso', 'Interrompida']);
const normalizeEmail = (e) => String(e || '').trim().toLowerCase();
const normalize = (v) => String(v ?? '').trim();
const isPublicado = (p = {}) => String(p.status || '').trim() === 'Publicado' || Boolean(p.numero_bg && p.data_bg);
const erro = (message, status = 400) => Response.json({ error: message }, { status });

function hasNumericValue(value) {
  return value !== null && value !== undefined && value !== '' && typeof value !== 'boolean' && Number.isFinite(Number(value));
}

function diasBasePeriodo(periodo = {}) {
  for (const campo of ['dias_direito', 'dias_adquiridos', 'dias_base']) {
    if (hasNumericValue(periodo?.[campo])) return Number(periodo[campo]);
  }
  return 30;
}

function pertenceAoPeriodo(item = {}, periodo = {}) {
  const mItem = normalize(item?.militar_id);
  const mPer = normalize(periodo?.militar_id);
  if (mItem && mPer && mItem !== mPer) return false;
  if (item?.periodo_aquisitivo_id) return String(item.periodo_aquisitivo_id) === String(periodo.id || '');
  const refItem = normalize(item?.periodo_aquisitivo_ref || item?.ano_referencia);
  const refPer = normalize(periodo?.ano_referencia || periodo?.referencia || periodo?.periodo_aquisitivo_ref);
  return Boolean(refItem && refPer && refItem === refPer);
}

function isPeriodoVencido(periodo = {}) {
  if (!periodo?.data_limite_gozo) return false;
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const limite = new Date(`${String(periodo.data_limite_gozo).slice(0, 10)}T00:00:00`);
  return !Number.isNaN(limite.getTime()) && limite < hoje;
}

async function sincronizarPeriodoAquisitivo(base44, periodo, militarId) {
  if (!periodo?.id || !militarId) return null;
  const [ajustes, ferias] = await Promise.all([
    base44.asServiceRole.entities.AjusteSaldoFerias.filter({ militar_id: militarId }).catch(() => []),
    base44.asServiceRole.entities.Ferias.filter({ militar_id: militarId }).catch(() => []),
  ]);
  const base = diasBasePeriodo(periodo);
  const ativos = (ajustes || []).filter((a) => normalize(a?.status).toLowerCase() === 'ativo' && pertenceAoPeriodo(a, periodo));
  const creditos = ativos.filter((a) => normalize(a?.tipo).toLowerCase() === 'credito').reduce((acc, a) => acc + Math.max(0, Number(a?.dias) || 0), 0);
  const debitos = ativos.filter((a) => normalize(a?.tipo).toLowerCase() === 'debito').reduce((acc, a) => acc + Math.max(0, Number(a?.dias) || 0), 0);
  const feriasDoPeriodo = (ferias || []).filter((f) => STATUS_IMPACTO_FERIAS.has(normalize(f?.status)) && pertenceAoPeriodo(f, periodo));
  const diasGozados = feriasDoPeriodo.filter((f) => STATUS_GOZADA.has(normalize(f?.status))).reduce((acc, f) => acc + Math.max(0, Number(f?.dias) || 0), 0);
  const diasPrevistos = feriasDoPeriodo.filter((f) => STATUS_PREVISTA.has(normalize(f?.status))).reduce((acc, f) => acc + Math.max(0, Number(f?.dias) || 0), 0);
  const direitoLiquido = base + creditos - debitos;
  const saldoRestante = direitoLiquido - (diasGozados + diasPrevistos);

  let status = periodo?.status || 'Disponível';
  if (periodo?.inativo || normalize(periodo?.status) === 'Inativo') status = 'Inativo';
  else if (diasGozados > 0 && diasPrevistos <= 0 && saldoRestante <= 0) status = 'Gozado';
  else if (diasGozados > 0 && (diasPrevistos > 0 || saldoRestante > 0)) status = 'Parcialmente Gozado';
  else if (diasPrevistos > 0 && diasGozados <= 0) status = 'Previsto';
  else if (diasGozados <= 0 && diasPrevistos <= 0) {
    if (saldoRestante <= 0) status = isPeriodoVencido(periodo) ? 'Vencido' : 'Pendente';
    else status = (normalize(periodo?.status) === 'Vencido' || isPeriodoVencido(periodo)) ? 'Vencido' : 'Disponível';
  }

  return base44.asServiceRole.entities.PeriodoAquisitivo.update(periodo.id, {
    dias_base: base,
    dias_total: direitoLiquido,
    dias_gozados: diasGozados,
    dias_previstos: diasPrevistos,
    dias_saldo: saldoRestante,
    creditos_ativos: creditos,
    debitos_ativos: debitos,
    direito_liquido: direitoLiquido,
    saldo_disponivel: saldoRestante,
    saldo_restante: saldoRestante,
    status,
  });
}

async function resolverAutorizacao(base44, payload, militarId = null) {
  const response = await base44.functions.invoke('getUserPermissions', {
    ...(payload?.effectiveEmail ? { effectiveEmail: payload.effectiveEmail } : {}),
    ...(militarId ? { scopeMilitarIds: [militarId] } : {}),
  });
  const authz = response?.data ?? response ?? {};
  if (authz?.error) throw Object.assign(new Error(authz.error), { status: 403 });
  if (authz?.isAdmin !== true && authz?.actions?.publicar_bg !== true) {
    throw Object.assign(new Error('Acesso negado: requer publicar_bg.'), { status: 403 });
  }
  if (militarId && authz?.scopeCheck?.allAllowed !== true) {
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
    status: 'revertido',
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
    if (!authUser) return erro('Não autenticado.', 401);
    let payload = {};
    try { payload = await req.json(); } catch (_e) { payload = {}; }
    const publicacaoId = String(payload?.publicacao_id || '').trim();
    if (!publicacaoId) return erro('publicacao_id é obrigatório.');
    await resolverAutorizacao(base44, payload);

    const tse = await base44.asServiceRole.entities.PublicacaoExOfficio.get(publicacaoId).catch(() => null);
    if (!tse) return erro('Publicação Tornar sem Efeito não encontrada.', 404);
    if (String(tse.tipo || '') !== TIPO_TSE) return Response.json({ ok: true, aplicado: false, motivo: 'tipo_nao_aplicavel' });
    if (!tse.publicacao_referencia_id) return erro('Tornar sem Efeito sem publicação de referência.');
    if (!isPublicado(tse)) return Response.json({ ok: true, aplicado: false, motivo: 'tse_nao_publicado' });

    if (String(tse.status || '').trim() !== 'Publicado' && tse.numero_bg && tse.data_bg) {
      await base44.asServiceRole.entities.PublicacaoExOfficio.update(tse.id, { status: 'Publicado' });
    }

    const original = await base44.asServiceRole.entities.PublicacaoExOfficio.get(tse.publicacao_referencia_id).catch(() => null);
    if (!original) return erro('Publicação original não encontrada.', 404);
    if (String(original.tipo || '') !== TIPO_DESCONTO) return Response.json({ ok: true, aplicado: false, motivo: 'original_nao_desconto_ferias' });

    const [desconto] = await base44.asServiceRole.entities.DescontoFerias.filter({ publicacao_id: original.id }).catch(() => []);
    if (!desconto) return erro('Desconto em férias vinculado à publicação original não encontrado.', 404);
    const authz = await resolverAutorizacao(base44, payload, String(desconto?.militar_id || ''));
    const acionadoPor = normalizeEmail(authz?.effectiveUserEmail || authUser.email);

    if (String(desconto.status || '') === 'revertido') {
      const ajusteSaldoFerias = await upsertAjusteDescontoFerias(base44, desconto, { status: 'revertido' });
      const periodoIdemp = await base44.asServiceRole.entities.PeriodoAquisitivo
        .get(desconto.periodo_aquisitivo_id).catch(() => null);
      if (periodoIdemp) {
        await sincronizarPeriodoAquisitivo(base44, periodoIdemp, String(desconto.militar_id || ''));
      }
      return Response.json({ ok: true, aplicado: false, ja_aplicado: true, descontoFerias: desconto, ajusteSaldoFerias });
    }
    if (String(desconto.status || '') !== 'ativo') return erro('Somente desconto ativo pode ser revertido.');

    const ferias = await base44.asServiceRole.entities.Ferias.filter({ periodo_aquisitivo_id: desconto.periodo_aquisitivo_id }).catch(() => []);
    if ((ferias || []).some((f) => STATUS_FERIAS_BLOQUEIO.includes(String(f?.status || '').trim()))) {
      return erro('Não é permitido reverter desconto de período com férias já gozada/finalizada/retornada/concluída/encerrada.');
    }
    const feriasIds = new Set((ferias || []).map((f) => String(f?.id || '')).filter(Boolean));
    const registros = await base44.asServiceRole.entities.RegistroLivro.filter({ militar_id: desconto.militar_id }).catch(() => []);
    if ((registros || []).some((r) => String(r?.tipo_registro || '') === 'Retorno Férias' && (feriasIds.has(String(r?.ferias_id || '')) || String(r?.periodo_aquisitivo_id || '') === String(desconto.periodo_aquisitivo_id)))) {
      return erro('Não é permitido reverter desconto com Retorno Férias vinculado ao mesmo período/família.');
    }

    const periodo = await base44.asServiceRole.entities.PeriodoAquisitivo.get(desconto.periodo_aquisitivo_id).catch(() => null);
    if (!periodo) return erro('Período aquisitivo vinculado não encontrado.', 404);
    const dias = Math.max(0, Number(desconto.dias) || 0);
    if (dias <= 0) return erro('Desconto sem dias válidos para reverter.');
    const diasDireitoAtual = diasBasePeriodo(periodo);
    const carimbo = new Date().toISOString();
    const auditoriaTexto = `[${carimbo}] Desconto revertido por Tornar sem Efeito ${tse.id} (BG ${tse.numero_bg || '—'} de ${tse.data_bg || '—'}). AjusteSaldoFerias de ${dias}d marcado como revertido para o período ${periodo.ano_referencia || periodo.id} e saldo operacional sincronizado (dias_direito base mantido em ${diasDireitoAtual}). Acionado por ${acionadoPor}.`;
    const descontoAtualizado = await base44.asServiceRole.entities.DescontoFerias.update(desconto.id, {
      status: 'revertido',
      saldo_aplicado: false,
      observacoes: [String(desconto.observacoes || '').trim(), auditoriaTexto].filter(Boolean).join('\n'),
    });
    const ajusteSaldoFerias = await upsertAjusteDescontoFerias(base44, descontoAtualizado, {
      status: 'revertido',
      observacoes: descontoAtualizado.observacoes || '',
    });
    const periodoAtualizado = await sincronizarPeriodoAquisitivo(base44, periodo, String(descontoAtualizado.militar_id || ''));

    return Response.json({
      ok: true,
      aplicado: true,
      descontoFerias: descontoAtualizado,
      ajusteSaldoFerias,
      periodoAtualizado,
      periodo: { id: periodo.id, dias_direito_anterior: diasDireitoAtual, dias_direito_novo: diasDireitoAtual },
    });
  } catch (error) {
    const status = error?.response?.status || error?.status || 500;
    console.error('[ativarReversaoDescontoFeriasPublicado] erro', { message: error?.message, status });
    return Response.json({ error: error?.message || 'Erro ao ativar reversão de desconto em férias.' }, { status });
  }
});
