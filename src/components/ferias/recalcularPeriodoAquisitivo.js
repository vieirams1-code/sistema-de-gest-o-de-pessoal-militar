import { fetchScopedPeriodosAquisitivosBundle } from '@/services/getScopedPeriodosAquisitivosBundleClient';
import { calcularSaldoOperacionalPeriodoComTodosAjustes } from '@/services/saldoFeriasOperacionalService';
import { atualizarEscopado } from '@/services/cudEscopadoClient';

async function withRateLimitRetry(fn, { maxAttempts = 5, baseDelayMs = 600 } = {}) {
  let lastError;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      const msg = String(err?.message || '');
      const isRateLimit = msg.includes('Rate limit') || err?.status === 429 || err?.response?.status === 429;
      if (!isRateLimit) throw err;
      lastError = err;
      const delay = baseDelayMs * Math.pow(2, attempt) + Math.random() * 200;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  throw lastError;
}

function parseDateOnly(date) {
  if (!date) return null;
  return new Date(`${date}T00:00:00`);
}

function isPeriodoVencido(periodo) {
  if (!periodo?.data_limite_gozo) return false;

  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);

  const limite = parseDateOnly(periodo.data_limite_gozo);
  if (!limite) return false;

  return limite < hoje;
}

export function calcularStatusPeriodoAquisitivo({ periodo = {}, dias_previstos = 0, dias_gozados = 0, dias_saldo = 0 }) {
  if (periodo?.inativo || periodo?.status === 'Inativo') return 'Inativo';

  if (dias_gozados > 0 && dias_previstos <= 0 && dias_saldo <= 0) return 'Gozado';

  if (dias_gozados > 0 && (dias_previstos > 0 || dias_saldo > 0)) return 'Parcialmente Gozado';

  if (dias_previstos > 0 && dias_gozados <= 0) return 'Previsto';

  if (dias_gozados <= 0 && dias_previstos <= 0) {
    if (dias_saldo <= 0) {
      return isPeriodoVencido(periodo) ? 'Vencido' : 'Pendente';
    }
    if (periodo?.status === 'Vencido' || isPeriodoVencido(periodo)) {
      return 'Vencido';
    }
    return 'Disponível';
  }

  return periodo?.status || 'Disponível';
}

export function montarPayloadRecalculoPeriodo(periodo = {}, ferias = [], ajustes = []) {
  const saldo = calcularSaldoOperacionalPeriodoComTodosAjustes({ periodo, ajustes, ferias });
  const status = calcularStatusPeriodoAquisitivo({
    periodo,
    dias_previstos: saldo.dias_previstos,
    dias_gozados: saldo.dias_gozados,
    dias_saldo: saldo.saldo_restante,
  });

  // Mantém dias_direito intacto como base imutável do período; sincroniza apenas
  // os campos derivados (dias_saldo, dias_total, dias_gozados, dias_previstos, status).
  return {
    dias_base: saldo.dias_base,
    dias_total: saldo.direito_liquido,
    dias_gozados: saldo.dias_gozados,
    dias_previstos: saldo.dias_previstos,
    dias_saldo: saldo.saldo_restante,
    creditos_ativos: saldo.creditos_ativos,
    debitos_ativos: saldo.debitos_ativos,
    direito_liquido: saldo.direito_liquido,
    saldo_disponivel: saldo.saldo_restante,
    saldo_restante: saldo.saldo_restante,
    status,
  };
}

function carregarPeriodosRelacionados({ periodoId, periodoRef, militarId, periodosAquisitivos = [] }) {
  if (periodoId) {
    return periodosAquisitivos.filter((periodo) => String(periodo?.id || '') === String(periodoId));
  }

  if (periodoRef && militarId) {
    return periodosAquisitivos.filter((periodo) =>
      String(periodo?.militar_id || '') === String(militarId)
      && String(periodo?.ano_referencia || periodo?.referencia || periodo?.periodo_aquisitivo_ref || '') === String(periodoRef)
    );
  }

  return [];
}

export async function recalcularPeriodoAquisitivoVinculado({ periodoId = null, periodoRef = null, militarId = null }) {
  const bundle = await withRateLimitRetry(() => fetchScopedPeriodosAquisitivosBundle());
  const periodos = carregarPeriodosRelacionados({
    periodoId,
    periodoRef,
    militarId,
    periodosAquisitivos: bundle?.periodosAquisitivos || [],
  });

  if (!periodos.length) return [];

  const militarAlvo = militarId || periodos[0]?.militar_id;
  const todasFerias = (bundle?.ferias || []).filter((item) => !militarAlvo || String(item?.militar_id || '') === String(militarAlvo));
  const ajustesSaldoFerias = (bundle?.ajustesSaldoFerias || []).filter((item) => !militarAlvo || String(item?.militar_id || '') === String(militarAlvo));

  const atualizacoes = [];

  for (const periodo of periodos) {
    const payload = montarPayloadRecalculoPeriodo(periodo, todasFerias, ajustesSaldoFerias);
    await atualizarEscopado('PeriodoAquisitivo', periodo.id, payload);
    atualizacoes.push({ periodoId: periodo.id, payload });
  }

  return atualizacoes;
}
