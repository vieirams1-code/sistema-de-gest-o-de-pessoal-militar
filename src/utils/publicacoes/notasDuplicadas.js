/**
 * Levantamento de notas duplicadas das publicações.
 *
 * A duplicidade é entre publicações DISTINTAS: registros da mesma família
 * (coletiva com o mesmo token, ou vínculo de Apostila / Tornar sem Efeito)
 * compartilham o número legitimamente e não contam como duplicata.
 * Publicações excluídas logicamente não reservam o número.
 */

export function normalizarNota(valor) {
  return String(valor ?? '').replace(/\D+/g, '');
}

const texto = (valor) => String(valor ?? '').trim();

export function mesmaFamiliaPublicacao(a, b) {
  if (!a || !b) return false;
  if (texto(a.id) && texto(a.id) === texto(b.id)) return true;

  const tokenA = texto(a.coletiva_token);
  const tokenB = texto(b.coletiva_token);
  if (tokenA && tokenA === tokenB) return true;

  const refA = texto(a.publicacao_referencia_id);
  const refB = texto(b.publicacao_referencia_id);
  if (texto(b.id) && refA && refA === texto(b.id)) return true;
  if (texto(a.id) && refB && refB === texto(a.id)) return true;

  return false;
}

function agruparFamilias(lista) {
  const pai = lista.map((_, indice) => indice);
  const encontrar = (indice) => (pai[indice] === indice ? indice : (pai[indice] = encontrar(pai[indice])));
  for (let i = 0; i < lista.length; i += 1) {
    for (let j = i + 1; j < lista.length; j += 1) {
      if (mesmaFamiliaPublicacao(lista[i], lista[j])) pai[encontrar(i)] = encontrar(j);
    }
  }
  const familias = new Map();
  lista.forEach((registro, indice) => {
    const chave = encontrar(indice);
    if (!familias.has(chave)) familias.set(chave, []);
    familias.get(chave).push(registro);
  });
  return [...familias.values()];
}

/**
 * @param {Array} registros publicações com nota_para_bg
 * @param {string} origem módulo de origem (Publicação / Livro)
 * @returns {{ grupos: Array, resumo: object }}
 */
export function levantarNotasDuplicadas(registros = [], origem = 'Publicação') {
  const porNota = new Map();
  let comNota = 0;

  registros.forEach((registro) => {
    if (registro?.excluida_logicamente === true) return;
    const nota = normalizarNota(registro?.nota_para_bg);
    if (!nota) return;
    comNota += 1;
    if (!porNota.has(nota)) porNota.set(nota, []);
    porNota.get(nota).push(registro);
  });

  const grupos = [];
  [...porNota.entries()]
    .sort((a, b) => a[0].localeCompare(b[0], 'pt-BR', { numeric: true }))
    .forEach(([nota, lista]) => {
      if (lista.length < 2) return;
      const familias = agruparFamilias(lista);
      if (familias.length < 2) return;

      const ordenada = [...lista].sort((a, b) => String(a.created_date || '').localeCompare(String(b.created_date || '')));
      const familiaOriginal = agruparFamilias(ordenada)[0];
      const idsOriginais = new Set(familiaOriginal.map((registro) => registro.id));
      const idOriginal = ordenada[0]?.id;

      grupos.push({
        chave: `${origem}-${nota}`,
        origem,
        nota,
        totalRegistros: lista.length,
        totalFamilias: familias.length,
        registros: ordenada.map((registro) => ({
          ...registro,
          origem,
          papel: idsOriginais.has(registro.id)
            ? (registro.id === idOriginal ? 'Provável original' : 'Mesma família (legítimo)')
            : 'Provável duplicata',
        })),
      });
    });

  const registrosEnvolvidos = grupos.reduce((total, grupo) => total + grupo.totalRegistros, 0);
  const duplicatas = grupos.reduce(
    (total, grupo) => total + grupo.registros.filter((registro) => registro.papel === 'Provável duplicata').length,
    0,
  );

  return {
    grupos,
    resumo: {
      notasComNumero: comNota,
      gruposDuplicados: grupos.length,
      registrosEnvolvidos,
      duplicatas,
    },
  };
}