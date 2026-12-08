/**
 * Apoio à Folha de Alteração para Fins de Promoção (Praças):
 * semestre padrão e formatação de datas do documento.
 * A composição das folhas é feita no backend (folhaAlteracaoPromocaoGateway).
 */

/**
 * Semestre cujo prazo de envio está em aberto: 15/07 (1º) e 15/01 (2º).
 */
export function resolverSemestrePadrao(data = new Date()) {
  const mes = data.getMonth() + 1;
  const ano = data.getFullYear();
  if (mes >= 7) return { semestre: 2, ano };
  if (mes === 1) return { semestre: 2, ano: ano - 1 };
  return { semestre: 1, ano };
}

function normalizarDataISO(valor) {
  if (!valor) return '';
  if (valor instanceof Date) {
    if (Number.isNaN(valor.getTime())) return '';
    return valor.toISOString().slice(0, 10);
  }

  const texto = String(valor).trim();
  if (!texto) return '';

  const iso = texto.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  const br = texto.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;

  return '';
}

const MESES_EXTENSO = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

export function formatarDataExtenso(valor) {
  const iso = normalizarDataISO(valor);
  if (!iso) return '';
  const [ano, mes, dia] = iso.split('-');
  return `${dia} de ${MESES_EXTENSO[Number(mes) - 1]} de ${ano}`;
}