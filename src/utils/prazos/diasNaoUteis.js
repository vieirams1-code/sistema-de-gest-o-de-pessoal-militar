// =====================================================================
// diasNaoUteis (frontend) — mesmo calendário usado no backend
// ---------------------------------------------------------------------
// Feriados nacionais, feriados de Mato Grosso do Sul, móveis
// (Sexta-feira Santa, Carnaval e Corpus Christi) e os pontos
// facultativos lançados em Configurações.
// =====================================================================

const ISO = /^\d{4}-\d{2}-\d{2}$/;

const iso = (data) => data.toISOString().slice(0, 10);

function criarData(valor) {
  if (!ISO.test(String(valor || ''))) return null;
  const data = new Date(`${valor}T00:00:00Z`);
  return Number.isNaN(data.getTime()) ? null : data;
}

function pascoa(ano) {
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

function deslocar(base, dias) {
  const data = new Date(base.getTime());
  data.setUTCDate(data.getUTCDate() + dias);
  return data;
}

export function feriadosDoAno(ano) {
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

export function montarCalendario(ano, diasLancados = []) {
  const datas = new Set(feriadosDoAno(ano).map((item) => item.data));
  (Array.isArray(diasLancados) ? diasLancados : []).forEach((data) => {
    if (ISO.test(String(data || ''))) datas.add(String(data).slice(0, 10));
  });
  return datas;
}

export function ehDiaUtil(valor, naoUteis) {
  const data = criarData(valor);
  if (!data) return false;
  const diaSemana = data.getUTCDay();
  if (diaSemana === 0 || diaSemana === 6) return false;
  return !naoUteis.has(iso(data));
}

export function somarDias(base, dias, tipoPrazo, naoUteis) {
  const inicio = criarData(String(base || '').slice(0, 10));
  if (!inicio) return '';
  const quantidade = Number(dias || 0);
  if (tipoPrazo !== 'uteis') return iso(deslocar(inicio, quantidade));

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

export function contarDias(inicio, fim, tipoPrazo, naoUteis) {
  const de = criarData(String(inicio || '').slice(0, 10));
  const ate = criarData(String(fim || '').slice(0, 10));
  if (!de || !ate) return null;
  if (tipoPrazo !== 'uteis') return Math.round((ate.getTime() - de.getTime()) / 86400000);
  const data = new Date(de.getTime());
  let total = 0;
  while (data < ate) {
    data.setUTCDate(data.getUTCDate() + 1);
    if (ehDiaUtil(iso(data), naoUteis)) total += 1;
  }
  return total;
}