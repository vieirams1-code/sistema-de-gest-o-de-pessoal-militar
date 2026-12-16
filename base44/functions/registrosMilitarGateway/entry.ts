import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

import { filtroMilitaresPublicacao, idsPublicacao } from '../../shared/publicacoesColetivas.ts';
const ENTIDADES = new Set(['RegistroLivro', 'PublicacaoExOfficio']);
const CAMPOS_EDICAO_TIPO = new Set(['tipo_registro', 'tipo', 'tipo_alterado_por', 'tipo_alterado_em']);
const TIPOS_FERIAS_OPERACIONAIS = new Set(['Saída Férias', 'Interrupção de Férias', 'Nova Saída / Retomada', 'Retorno Férias']);
const CHUNK_MILITAR_IDS = 200;
const normalizeTipo = (valor: unknown) => String(valor || '').trim().toLowerCase();

function normalizar(valor: unknown) {
  return String(valor || '').trim().toLowerCase();
}

function registroPublicado(registro: any) {
  const status = normalizar(registro?.status_publicacao || registro?.status_calculado || registro?.status);
  return Boolean(registro?.numero_bg && registro?.data_bg) || status === 'publicado';
}

function registroLivroPertenceCadeiaFerias(registro: any) {
  return Boolean(registro?.ferias_id) && TIPOS_FERIAS_OPERACIONAIS.has(String(registro?.tipo_registro || '').trim());
}

function erro(status: number, message: string, requiredPermission?: string) {
  return Response.json({ error: message, ...(requiredPermission ? { requiredPermission } : {}) }, { status });
}

async function resolverAutorizacao(base44: any) {
  const response = await base44.functions.invoke('getUserPermissions', {});
  return response?.data ?? response ?? {};
}

function temCapacidade(authz: any, action: string) {
  return authz?.isAdmin === true || (
    authz?.modules?.registros_militar === true
    && authz?.actions?.[action] === true
  );
}

function dentroEscopo(authz: any, militarId: unknown) {
  if (authz?.isAdmin === true || authz?.hasGlobalScope === true) return true;
  const alvo = String(militarId || '').trim();
  if (!alvo) return false;
  const ids = Array.isArray(authz?.allowedMilitarIds)
    ? authz.allowedMilitarIds.map(String)
    : Array.isArray(authz?.scopeCheck?.allowedIds)
      ? authz.scopeCheck.allowedIds.map(String)
      : [];
  return ids.includes(alvo);
}

async function carregarRegistro(base44: any, entityName: string, id: string) {
  const entity = base44.asServiceRole.entities[entityName];
  const registro = await entity.get(id).catch(() => null);
  return registro?.id ? registro : null;
}

async function listarMilitarIdsDoEscopo(base44: any, acessos: any[] = []) {
  const ids = new Set<string>();
  for (const acesso of acessos || []) {
    const tipo = normalizeTipo(acesso?.tipo_acesso);
    if (tipo === 'admin') return null;
    if (tipo === 'proprio') {
      if (acesso?.militar_id) ids.add(String(acesso.militar_id));
      continue;
    }

    const grupamentoId = acesso?.grupamento_id || null;
    const subgrupamentoId = acesso?.subgrupamento_id || null;
    const filtros: any[] = [];
    if (tipo === 'setor' && grupamentoId) {
      filtros.push({ grupamento_raiz_id: grupamentoId }, { grupamento_id: grupamentoId }, { estrutura_id: grupamentoId });
    } else if (tipo === 'subsetor' && subgrupamentoId) {
      filtros.push({ estrutura_id: subgrupamentoId }, { subgrupamento_id: subgrupamentoId });
      const filhos = await base44.asServiceRole.entities.Subgrupamento.filter({ parent_id: subgrupamentoId }).catch(() => []);
      for (const filho of filhos || []) {
        if (filho?.id) filtros.push({ estrutura_id: filho.id }, { subgrupamento_id: filho.id });
      }
    } else if (tipo === 'unidade' && subgrupamentoId) {
      filtros.push({ estrutura_id: subgrupamentoId }, { subgrupamento_id: subgrupamentoId });
    }

    for (const filtro of filtros) {
      const militares = await base44.asServiceRole.entities.Militar.filter(filtro, undefined, 1000, 0, ['id']).catch(() => []);
      for (const militar of militares || []) if (militar?.id) ids.add(String(militar.id));
    }
  }
  return Array.from(ids);
}

async function listarRegistrosEscopados(base44: any, entityName: string, militarIds: string[] | null) {
  if (militarIds === null) {
    return base44.asServiceRole.entities[entityName].list('-created_date', 10000);
  }
  if (!militarIds.length) return [];

  const out: any[] = [];
  for (let i = 0; i < militarIds.length; i += CHUNK_MILITAR_IDS) {
    const chunk = militarIds.slice(i, i + CHUNK_MILITAR_IDS);
    const rows = await base44.asServiceRole.entities[entityName].filter(
      entityName === 'PublicacaoExOfficio' ? filtroMilitaresPublicacao(chunk) : { militar_id: { $in: chunk } },
      '-created_date',
      1000,
      0,
    );
    out.push(...(rows || []));
  }
  return out;
}

async function listarRegistrosDoMilitar(base44: any, entityName: string, militarId: string) {
  const filtro = entityName === 'PublicacaoExOfficio'
    ? filtroMilitaresPublicacao([militarId])
    : { militar_id: militarId };
  const registros: any[] = [];
  const limite = 250;
  for (let offset = 0; ; offset += limite) {
    const pagina = await base44.asServiceRole.entities[entityName].filter(filtro, 'id', limite, offset);
    registros.push(...pagina);
    if (pagina.length < limite) return registros;
  }
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return erro(401, 'Não autenticado.');

    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || '').trim().toUpperCase();
    const entityName = String(body?.entityName || '').trim();
    const id = String(body?.id || '').trim();
    const data = body?.data && typeof body.data === 'object' ? body.data : {};

    const authz = await resolverAutorizacao(base44);

    if (action === 'LIST') {
      if (!temCapacidade(authz, 'visualizar_registros_militar')) {
        return erro(403, 'Sem permissão para visualizar registros do militar.', 'visualizar_registros_militar');
      }
      const militarIds = authz?.isAdmin === true || authz?.hasGlobalScope === true
        ? null
        : await listarMilitarIdsDoEscopo(base44, authz?.acessos || []);
      const militarId = typeof body.militarId === 'string' ? body.militarId.trim() : '';
      if (militarId && militarIds !== null && !militarIds.includes(militarId)) {
        return erro(403, 'Militar fora do escopo organizacional autorizado.');
      }
      const listar = (entidade: string) => militarId
        ? listarRegistrosDoMilitar(base44, entidade, militarId)
        : listarRegistrosEscopados(base44, entidade, militarIds);
      const [registrosLivro, publicacoesExOfficio] = await Promise.all([
        listar('RegistroLivro'),
        listar('PublicacaoExOfficio'),
      ]);
      return Response.json({
        data: {
          registrosLivro,
          publicacoesExOfficio,
          meta: {
            hasGlobalScope: militarIds === null,
            totalMilitaresEscopo: militarIds === null ? null : militarIds.length,
          },
        },
      });
    }

    if (!ENTIDADES.has(entityName)) return erro(400, 'Entidade de registro inválida.');
    if (!id) return erro(400, 'ID do registro é obrigatório.');

    const registro = await carregarRegistro(base44, entityName, id);
    if (!registro) return erro(404, 'Registro não encontrado.');
    if (!idsPublicacao(registro).every(id => dentroEscopo(authz, id))) return erro(403, 'Registro fora do escopo organizacional autorizado.');
    if (registro.coletiva === true) return erro(409, 'Mantenha esta nota coletiva pelo cadastro de RP para preservar seus vínculos e histórico.');

    if (action === 'UPDATE_TYPE') {
      if (!temCapacidade(authz, 'editar_registros_militar')) {
        return erro(403, 'Sem permissão para editar registros do militar.', 'editar_registros_militar');
      }
      const chaves = Object.keys(data || {});
      if (!chaves.length || !chaves.every((key) => CAMPOS_EDICAO_TIPO.has(key))) {
        return erro(400, 'Esta operação permite alterar apenas a classificação do registro.');
      }
      const campoTipo = entityName === 'PublicacaoExOfficio' ? 'tipo' : 'tipo_registro';
      const tipo = String(data?.[campoTipo] || '').trim();
      if (!tipo) return erro(400, 'Tipo do registro é obrigatório.');

      const payload = {
        [campoTipo]: tipo,
        tipo_alterado_por: String(user?.email || ''),
        tipo_alterado_em: new Date().toISOString(),
      };
      const atualizado = await base44.asServiceRole.entities[entityName].update(id, payload);
      return Response.json({ data: atualizado });
    }

    if (action === 'DELETE') {
      if (!temCapacidade(authz, 'excluir_registros_militar')) {
        return erro(403, 'Sem permissão para excluir registros do militar.', 'excluir_registros_militar');
      }
      if (registroPublicado(registro)) {
        return erro(409, 'Registro publicado não pode ser excluído por esta tela. Use o fluxo próprio de Publicações.');
      }
      if (entityName === 'RegistroLivro' && registroLivroPertenceCadeiaFerias(registro)) {
        return erro(409, 'Evento pertencente à cadeia operacional de férias não pode ser excluído isoladamente. Use a administração da cadeia de Férias.');
      }
      await base44.asServiceRole.entities[entityName].delete(id);
      return Response.json({ data: { id, deleted: true } });
    }

    return erro(400, 'Ação inválida.');
  } catch (error: any) {
    console.error('[registrosMilitarGateway]', error?.message || error);
    return erro(Number(error?.status || 500), error?.message || 'Erro interno no gateway de Registros do Militar.');
  }
});
