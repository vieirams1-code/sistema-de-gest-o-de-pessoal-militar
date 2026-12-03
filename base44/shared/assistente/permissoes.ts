// Resolução de permissão e escopo organizacional do assistente.
// Mesma fonte de verdade do sistema: UsuarioAcesso (escopo) + PerfilPermissao
// (autorização funcional). Nenhuma permissão é inferida do frontend.

const TAGS_INI = '[SGP_PERMISSIONS_MATRIX]';
const TAGS_FIM = '[/SGP_PERMISSIONS_MATRIX]';
const PERMISSAO_ASSISTENTE = 'perm_acessar_mascote_dados';

const normalizarTipo = (valor: any) => String(valor || '').trim().toLowerCase();
const normalizarEmail = (valor: any) => String(valor || '').trim().toLowerCase();

function extrairMatrizPermissoes(descricao: any) {
  if (typeof descricao !== 'string' || !descricao) return {};
  const inicio = descricao.indexOf(TAGS_INI);
  const fim = descricao.indexOf(TAGS_FIM);
  if (inicio === -1 || fim === -1 || fim <= inicio) return {};
  try {
    const parsed = JSON.parse(descricao.slice(inicio + TAGS_INI.length, fim).trim());
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (_e) {
    return {};
  }
}

function obterMatrizPerfil(perfil: any) {
  const estruturada = perfil?.matriz_permissoes;
  if (estruturada && typeof estruturada === 'object' && !Array.isArray(estruturada)) {
    const possuiChave = Object.keys(estruturada).some((key) => key.startsWith('acesso_') || key.startsWith('perm_'));
    if (possuiChave) return estruturada;
  }
  const legado = extrairMatrizPermissoes(perfil?.descricao);
  if (Object.keys(legado).length > 0) return legado;
  return {};
}

function consolidarChaves(perfis: any[]) {
  const chaves = new Set<string>();
  (perfis || []).forEach((perfil) => {
    const matriz = obterMatrizPerfil(perfil);
    Object.entries(matriz).forEach(([chave, valor]) => {
      if (valor === true) chaves.add(chave);
    });
  });
  return chaves;
}

export async function resolverContextoAssistente(base44: any, user: any) {
  const acessos = await base44.asServiceRole.entities.UsuarioAcesso.filter({
    user_email: user?.email,
    ativo: true,
  });

  const perfilIds = Array.from(new Set((acessos || []).map((acesso: any) => acesso?.perfil_id).filter(Boolean)));
  const perfis = perfilIds.length
    ? await base44.asServiceRole.entities.PerfilPermissao.filter({ id: { $in: perfilIds }, ativo: true })
    : [];

  const chaves = consolidarChaves(perfis || []);
  const isAdminPlataforma = normalizarTipo(user?.role) === 'admin';
  const temAcessoGlobal = isAdminPlataforma
    || (acessos || []).some((acesso: any) => normalizarTipo(acesso?.tipo_acesso) === 'admin');

  return {
    isAdminPlataforma,
    temAcessoGlobal,
    podeUsar: isAdminPlataforma || chaves.has(PERMISSAO_ASSISTENTE),
    acessos: acessos || [],
  };
}

/**
 * Descreve o escopo organizacional do usuário.
 * Global = sem restrição. Caso contrário, apenas as estruturas informadas.
 */
export function descreverEscopo(acessos: any[], temAcessoGlobal: boolean) {
  if (temAcessoGlobal) {
    return { global: true, grupamentoIds: [] as string[], subgrupamentoIds: [] as string[], militaresProprios: [] as string[] };
  }

  const grupamentoIds: string[] = [];
  const subgrupamentoIds: string[] = [];
  const militaresProprios: string[] = [];

  (acessos || []).forEach((acesso: any) => {
    const tipo = normalizarTipo(acesso?.tipo_acesso);
    if (tipo === 'setor' && acesso?.grupamento_id) grupamentoIds.push(String(acesso.grupamento_id));
    if ((tipo === 'subsetor' || tipo === 'unidade') && acesso?.subgrupamento_id) {
      subgrupamentoIds.push(String(acesso.subgrupamento_id));
    }
    if (tipo === 'proprio' && acesso?.militar_id) militaresProprios.push(String(acesso.militar_id));
  });

  return {
    global: false,
    grupamentoIds: [...new Set(grupamentoIds)],
    subgrupamentoIds: [...new Set(subgrupamentoIds)],
    militaresProprios: [...new Set(militaresProprios)],
  };
}

/**
 * Resolve os militares visíveis ao usuário.
 * Retorna null quando não há restrição (escopo global) e [] quando o usuário
 * não possui nenhum escopo válido — situação em que nada deve ser devolvido.
 */
export async function resolverMilitaresPermitidos(base44: any, escopo: any) {
  if (escopo?.global) return null;

  const filtros: any[] = [];
  if (escopo?.grupamentoIds?.length) filtros.push({ grupamento_id: { $in: escopo.grupamentoIds } });
  if (escopo?.subgrupamentoIds?.length) {
    filtros.push({ subgrupamento_id: { $in: escopo.subgrupamentoIds } });
    filtros.push({ estrutura_id: { $in: escopo.subgrupamentoIds } });
  }
  if (escopo?.militaresProprios?.length) filtros.push({ id: { $in: escopo.militaresProprios } });
  if (!filtros.length) return [];

  const militares = await base44.asServiceRole.entities.Militar.filter(
    filtros.length === 1 ? filtros[0] : { $or: filtros },
    'nome_completo',
    2000,
  );

  return (militares || []).map((militar: any) => militar?.id).filter(Boolean);
}

export { PERMISSAO_ASSISTENTE };