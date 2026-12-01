import { base44 } from '@/api/base44Client';

export const CONTEXTO_FILTRO_UNIDADES_FERIAS = 'filtro_ferias_unidades';

export function normalizarUnidades(valor) {
  if (!Array.isArray(valor)) return [];
  return [...new Set(valor.map((unidade) => String(unidade || '').trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

async function buscarPreferencia(email) {
  const registros = await base44.entities.PreferenciaUsuario.filter(
    { user_email: email, contexto: CONTEXTO_FILTRO_UNIDADES_FERIAS },
    '-updated_date',
  );
  return Array.isArray(registros) ? registros[0] || null : null;
}

export async function fetchUnidadesPadraoFerias(userEmail) {
  const email = String(userEmail || '').trim().toLowerCase();
  if (!email) return [];

  const preferencia = await buscarPreferencia(email);
  return normalizarUnidades(preferencia?.valor_json?.unidades);
}

export async function saveUnidadesPadraoFerias({ userEmail, unidades = [] } = {}) {
  const email = String(userEmail || '').trim().toLowerCase();
  if (!email) return [];

  const unidadesNormalizadas = normalizarUnidades(unidades);
  const preferenciaExistente = await buscarPreferencia(email);

  const payload = {
    user_email: email,
    contexto: CONTEXTO_FILTRO_UNIDADES_FERIAS,
    valor_json: { unidades: unidadesNormalizadas },
    updated_at: new Date().toISOString(),
  };

  if (preferenciaExistente?.id) {
    await base44.entities.PreferenciaUsuario.update(preferenciaExistente.id, payload);
  } else {
    await base44.entities.PreferenciaUsuario.create(payload);
  }

  return unidadesNormalizadas;
}