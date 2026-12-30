// =====================================================================
// publicacoesUnicidade — Trava de unicidade da nota para BG
// ---------------------------------------------------------------------
// Regras (SGP Militar Vivicas):
//  1. A nota para BG é única entre as publicações NÃO excluídas da mesma
//     entidade (RP Ex Officio e Livro de Registros).
//  2. Publicações excluídas logicamente não contam para a unicidade.
//  3. A família da publicação (nota coletiva e seus vínculos, Apostila e
//     Tornar sem Efeito sobre a mesma origem) compartilha o mesmo número.
//  4. Cada tentativa bloqueada é registrada no histórico do registro
//     existente com o evento `bloqueio_operacional`, alimentando o
//     contador "Bloqueios operacionais" do painel de publicações.
//  5. O mesmo salvamento reenviado (clique duplo / retry) é reconhecido
//     pelo token de idempotência e não cria um segundo registro.
// =====================================================================

export const ENTIDADES_PUBLICACAO_COM_NOTA = ['PublicacaoExOfficio', 'RegistroLivro'];

export const EVENTO_BLOQUEIO_NOTA = 'bloqueio_operacional';

const texto = (valor: unknown): string => String(valor ?? '').trim();

/** Somente dígitos: "1.240.780" e " 1240780 " viram "1240780". */
export function normalizarNota(valor: unknown): string {
  return String(valor ?? '').replace(/\D+/g, '');
}

/** Mesma família documental: mesmo registro, mesmo token coletivo ou vínculo de referência. */
export function mesmaFamiliaPublicacao(a: any, b: any): boolean {
  if (!a || !b) return false;
  const idA = texto(a.id);
  const idB = texto(b.id);
  if (idA && idA === idB) return true;

  const tokenA = texto(a.coletiva_token);
  const tokenB = texto(b.coletiva_token);
  if (tokenA && tokenB && tokenA === tokenB) return true;

  const refA = texto(a.publicacao_referencia_id);
  const refB = texto(b.publicacao_referencia_id);
  if (idB && refA && refA === idB) return true;
  if (idA && refB && refB === idA) return true;

  return false;
}

function variantesNota(nota: unknown): string[] {
  const chave = normalizarNota(nota);
  return [...new Set([texto(nota), chave].filter(Boolean))];
}

/** Publicação não excluída que já usa a nota informada (ou null). */
export async function buscarConflitoNota({ base44, entityName, nota, ignorarIds = [] }: any) {
  if (!ENTIDADES_PUBLICACAO_COM_NOTA.includes(entityName)) return null;
  const chave = normalizarNota(nota);
  if (!chave) return null;

  const entidade = base44.asServiceRole.entities[entityName];
  const variantes = variantesNota(nota);
  let linhas: any[] = [];
  try {
    linhas = await entidade.filter({ nota_para_bg: { $in: variantes } }, undefined, 100, 0);
  } catch (_e) {
    linhas = await entidade.filter({ nota_para_bg: chave }, undefined, 100, 0).catch(() => []);
  }

  const ignorados = new Set((ignorarIds || []).map((v: any) => texto(v)).filter(Boolean));
  for (const registro of linhas || []) {
    if (!registro) continue;
    if (registro.excluida_logicamente === true) continue;
    if (ignorados.has(texto(registro.id))) continue;
    if (normalizarNota(registro.nota_para_bg) !== chave) continue;
    return registro;
  }
  return null;
}

/** Dados resumidos do registro existente para a mensagem e a tela. */
export function resumoPublicacaoConflitante(registro: any, entityName: string) {
  if (!registro) return null;
  const coletiva = registro.coletiva === true;
  const militaresIds = Array.isArray(registro.militares_ids) ? registro.militares_ids.map(String) : [];
  return {
    id: texto(registro.id),
    entidade: entityName,
    origem_tipo: entityName === 'RegistroLivro' ? 'livro' : 'ex-officio',
    nota_para_bg: texto(registro.nota_para_bg),
    tipo: texto(registro.tipo || registro.tipo_registro),
    militar_nome: coletiva ? `Nota coletiva · ${militaresIds.length} militares` : texto(registro.militar_nome),
    militar_posto: texto(registro.militar_posto),
    militar_matricula: texto(registro.militar_matricula),
    numero_bg: texto(registro.numero_bg),
    data_bg: texto(registro.data_bg),
    data_publicacao: texto(registro.data_publicacao || registro.data_registro),
    status: texto(registro.status),
    coletiva,
    militares_ids: militaresIds,
    militares_vinculados: Array.isArray(registro.militares_vinculados) ? registro.militares_vinculados : [],
    texto_publicacao: texto(registro.texto_publicacao).slice(0, 600),
  };
}

export function mensagemNotaDuplicada(nota: string, existente: any): string {
  const partes = [
    existente?.tipo,
    existente?.militar_nome,
    existente?.numero_bg ? `${existente.numero_bg}${existente?.data_bg ? ` de ${existente.data_bg}` : ''}` : '',
  ].filter(Boolean);
  const detalhe = partes.length ? ` (${partes.join(' · ')})` : '';
  return `Já existe publicação com a nota ${nota}${detalhe}.`;
}

/** Registra a tentativa bloqueada no histórico do registro existente. */
export async function registrarBloqueioNotaDuplicada({
  base44,
  entityName,
  registroExistente,
  nota,
  usuario = null,
  operacao = 'create',
  origem = '',
}: any) {
  try {
    if (!registroExistente?.id) return;
    const entidade = base44.asServiceRole.entities[entityName];
    const atual = await entidade.get(registroExistente.id).catch(() => null);
    if (!atual) return;
    const historico = Array.isArray(atual.historico_publicacao) ? atual.historico_publicacao : [];
    const evento = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      evento: EVENTO_BLOQUEIO_NOTA,
      acao: EVENTO_BLOQUEIO_NOTA,
      timestamp: new Date().toISOString(),
      usuario: {
        id: texto(usuario?.id),
        email: texto(usuario?.email),
        nome: texto(usuario?.full_name || usuario?.name),
      },
      resumo: `Tentativa de ${operacao === 'update' ? 'alterar a nota para' : 'cadastrar'} a nota ${nota} bloqueada: já existe publicação com este número.`,
      metadata: {
        bloqueio_tipo: 'nota_duplicada',
        nota_tentada: normalizarNota(nota),
        entidade: entityName,
        operacao,
        origem: texto(origem),
        registro_existente_id: texto(registroExistente.id),
        registro_existente_nota: texto(registroExistente.nota_para_bg),
      },
    };
    await entidade.update(registroExistente.id, {
      historico_publicacao: [...historico, evento],
    });
  } catch (erro) {
    console.warn('[publicacoesUnicidade] falha ao registrar bloqueio de nota duplicada', (erro as any)?.message);
  }
}

/**
 * Validação central da nota.
 * Retorna { ok: true } ou { ok: false, code, mensagem, existente }.
 */
export async function validarUnicidadeNotaPublicacao({
  base44,
  entityName,
  nota,
  registroAtual = null,
  usuario = null,
  operacao = 'create',
  origem = '',
}: any) {
  if (!ENTIDADES_PUBLICACAO_COM_NOTA.includes(entityName)) return { ok: true };
  const chave = normalizarNota(nota);
  if (!chave) return { ok: true };

  const conflito = await buscarConflitoNota({
    base44,
    entityName,
    nota,
    ignorarIds: registroAtual?.id ? [registroAtual.id] : [],
  });
  if (!conflito) return { ok: true };
  if (mesmaFamiliaPublicacao(conflito, registroAtual)) return { ok: true };

  await registrarBloqueioNotaDuplicada({
    base44,
    entityName,
    registroExistente: conflito,
    nota: chave,
    usuario,
    operacao,
    origem,
  });

  const existente = resumoPublicacaoConflitante(conflito, entityName);
  return {
    ok: false,
    code: 'NOTA_DUPLICADA',
    existente,
    mensagem: mensagemNotaDuplicada(chave, existente),
  };
}

/** Registro já criado pelo mesmo salvamento (reenvio após erro de rede / rate limit). */
export async function buscarPorTokenIdempotencia({ base44, entityName, token }: any) {
  const chave = texto(token);
  if (!chave) return null;
  const linhas = await base44.asServiceRole.entities[entityName]
    .filter({ token_idempotencia: chave }, undefined, 1, 0)
    .catch(() => []);
  return (linhas || [])[0] || null;
}