// =====================================================================
// diasNaoUteis — calendário institucional para prazos em dias úteis
// ---------------------------------------------------------------------
// Considera feriados nacionais, feriados de Mato Grosso do Sul, os
// móveis (Sexta-feira Santa, Carnaval e Corpus Christi) e os dias não
// úteis lançados pelo gestor (entidade DiaNaoUtil).
// =====================================================================

const ISO = /^\d{4}-\d{2}-\d{2}$/;

function iso(data: Date): string {
  return data.toISOString().slice(0, 10);
}

function criarData(valor: string): Date | null {
  if (!ISO.test(String(valor || ''))) return null;
  const data = new Date(`${valor}T00:00:00Z`);
  return Number.isNaN(data.getTime()) ? null : data;
}

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher), em UTC. */
function pascoa(ano: number): Date {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(ano, mes - 1, dia));
}

function deslocar(base: Date, dias: number): Date {
  const data = new Date(base.getTime());
  data.setUTCDate(data.getUTCDate() + dias);
  return data;
}

export function feriadosDoAno(ano: number) {
  const fixos = [
    [`${ano}-01-01`, 'Confraternização Universal', 'Feriado Nacional'],
    [`${ano}-04-21`, 'Tiradentes', 'Feriado Nacional'],
    [`${ano}-05-01`, 'Dia do Trabalho', 'Feriado Nacional'],
    [`${ano}-09-07`, 'Independência do Brasil', 'Feriado Nacional'],
    [`${ano}-10-11`, 'Criação do Estado de Mato Grosso do Sul', 'Feriado Estadual'],
    [`${ano}-10-12`, 'Nossa Senhora Aparecida', 'Feriado Nacional'],
    [`${ano}-11-02`, 'Finados', 'Feriado Nacional'],
    [`${ano}-11-15`, 'Proclamação da República', 'Feriado Nacional'],
    [`${ano}-11-20`, 'Consciência Negra', 'Feriado Nacional'],
    [`${ano}-12-25`, 'Natal', 'Feriado Nacional'],
  ];
  const domingoPascoa = pascoa(ano);
  const moveis = [
    [iso(deslocar(domingoPascoa, -48)), 'Carnaval', 'Ponto Facultativo'],
    [iso(deslocar(domingoPascoa, -47)), 'Carnaval', 'Ponto Facultativo'],
    [iso(deslocar(domingoPascoa, -2)), 'Sexta-feira Santa', 'Feriado Nacional'],
    [iso(deslocar(domingoPascoa, 60)), 'Corpus Christi', 'Ponto Facultativo'],
  ];
  return [...fixos, ...moveis].map(([data, nome, tipo]) => ({ data, nome, tipo }));
}

/** Conjunto de datas não úteis (AAAA-MM-DD) do ano, incluindo os dias lançados pelo gestor. */
export function montarCalendario(ano: number, diasLancados: string[] = []): Set<string> {
  const datas = new Set(feriadosDoAno(ano).map((item) => item.data));
  (Array.isArray(diasLancados) ? diasLancados : []).forEach((data) => {
    if (ISO.test(String(data || ''))) datas.add(String(data).slice(0, 10));
  });
  return datas;
}

export function ehDiaUtil(valor: string, naoUteis: Set<string>): boolean {
  const data = criarData(valor);
  if (!data) return false;
  const diaSemana = data.getUTCDay();
  if (diaSemana === 0 || diaSemana === 6) return false;
  return !naoUteis.has(iso(data));
}

/**
 * Soma dias ao prazo. Em dias úteis, sábados, domingos, feriados e pontos
 * facultativos não são contados.
 */
export function somarDias(base: string, dias: number, tipoPrazo: string, naoUteis: Set<string>): string {
  const inicio = criarData(String(base || '').slice(0, 10));
  if (!inicio) return '';
  const quantidade = Number(dias || 0);
  if (tipoPrazo !== 'uteis') {
    return iso(deslocar(inicio, quantidade));
  }
  const data = new Date(inicio.getTime());
  let contados = 0;
  let guarda = 0;
  while (contados < quantidade && guarda < 4000) {
    data.setUTCDate(data.getUTCDate() + 1);
    guarda += 1;
    if (ehDiaUtil(iso(data), naoUteis)) contados += 1;
  }
  return iso(data);
}

/** Quantidade de dias úteis (ou corridos) entre duas datas. */
export function contarDias(inicio: string, fim: string, tipoPrazo: string, naoUteis: Set<string>): number | null {
  const de = criarData(String(inicio || '').slice(0, 10));
  const ate = criarData(String(fim || '').slice(0, 10));
  if (!de || !ate) return null;
  if (tipoPrazo !== 'uteis') {
    return Math.round((ate.getTime() - de.getTime()) / 86400000);
  }
  const data = new Date(de.getTime());
  let total = 0;
  while (data < ate) {
    data.setUTCDate(data.getUTCDate() + 1);
    if (ehDiaUtil(iso(data), naoUteis)) total += 1;
  }
  return total;
}

/** Datas lançadas pelo gestor (entidade DiaNaoUtil) para os anos envolvidos. */
export async function carregarDiasLancados(base44: any, anos: number[]): Promise<string[]> {
  const registros = await base44.asServiceRole.entities.DiaNaoUtil.list('-data', 2000);
  const filtro = new Set(anos.map((ano) => String(ano)));
  return (registros || [])
    .filter((registro: any) => registro?.ativo !== false)
    .map((registro: any) => String(registro?.data || '').slice(0, 10))
    .filter((data: string) => ISO.test(data) && filtro.has(data.slice(0, 4)));
}