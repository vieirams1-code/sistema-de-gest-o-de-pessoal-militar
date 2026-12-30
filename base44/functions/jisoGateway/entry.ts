import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { assertEditable, DECISION_FIELDS, MANAGEMENT_FIELDS, projectJiso, validateJiso, validatePublication, publicationActive, publicationStatus, publicationPatch, syncJisoChecklist } from '../../shared/jisoRules.ts';
import { validarUnicidadeNotaPublicacao } from '../../shared/publicacoesUnicidade.ts';

const OPEN_STATUSES = new Set(['Rascunho', 'Aguardando Agendamento', 'Agendada', 'Realizada', 'Resultado Registrado']);
const JISO_FIELDS = new Set([
  'data_jiso', 'hora_jiso', 'local_jiso', 'secao_jiso', 'finalidade_jiso', 'nup',
  'numero_ata', 'resultado_jiso', 'dias_jiso', 'data_inicio_efeito',
  'data_termino_efeito', 'data_retorno_efeito', 'parecer_jiso', 'status',
  'observacoes', 'arquivo_ata_jiso', 'texto_publicacao',
  'tags'
]);

const asId = (value: unknown) => String(value || '').trim();
const asText = (value: unknown, max = 5000) => String(value || '').trim().slice(0, max);
const unique = <T>(values: T[]) => [...new Set(values.filter(Boolean))];

function error(status: number, code: string, message: string, meta: Record<string, unknown> = {}) {
  return Response.json({ success: false, code, error: message, meta }, { status });
}

function pickJisoData(input: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const key of JISO_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(input, key)) out[key] = input[key];
  }
  return out;
}

function statusFromLegacy(atestado: Record<string, any>) {
  const status = asText(atestado?.status_jiso, 100).toLowerCase();
  if (status.includes('homologado pela jiso')) return atestado.resultado_jiso ? 'Resultado Registrado' : 'Realizada';
  if (atestado?.data_jiso_agendada && atestado?.hora_jiso_agendada) return 'Agendada';
  return 'Aguardando Agendamento';
}

function hasLegacyJiso(atestado: Record<string, any>) {
  return Boolean(
    atestado?.necessita_jiso ||
    asText(atestado?.fluxo_homologacao, 50).toLowerCase() === 'jiso' ||
    atestado?.data_jiso_agendada ||
    asText(atestado?.status_jiso, 100).toLowerCase().includes('jiso') ||
    atestado?.arquivo_ata_jiso ||
    atestado?.jiso_id
  );
}

async function getAuthz(base44: any, payload: Record<string, unknown>) {
  const response = await base44.functions.invoke('getUserPermissions', payload);
  const authz = response?.data ?? response ?? {};
  if (authz.error) throw Object.assign(new Error(authz.error), { status: 403, code: 'AUTHORIZATION_FAILED' });
  return authz;
}

function permissions(authz: any) {
  const isAdmin = authz?.isAdmin === true;
  const actions = authz?.actions || {};
  return {
    isAdmin,
    canView: isAdmin || (authz?.modules?.atestados === true && ['visualizar_atestados', 'gerir_jiso', 'registrar_decisao_jiso', 'publicar_ata_jiso'].some(key => actions[key] === true)),
    canManage: isAdmin || actions?.gerir_jiso === true,
    canDecide: isAdmin || actions?.registrar_decisao_jiso === true,
    canPublish: isAdmin || actions?.publicar_ata_jiso === true,
    canSensitive: isAdmin || actions?.ver_dados_sensiveis_atestado === true,
  };
}

async function listAll(base44: any, entity: string, query: Record<string, unknown> = {}, sort = '-created_date') {
  const rows: any[] = [];
  for (let skip = 0; ; skip += 500) {
    const batch = await base44.asServiceRole.entities[entity].filter(query, sort, 500, skip);
    rows.push(...(batch || []));
    if (!batch || batch.length < 500) return rows;
  }
}
async function scopedAtestados(base44: any, payload: Record<string, unknown>, isAdmin: boolean) {
  const rows = await listAll(base44, 'Atestado');
  if (isAdmin) return rows;
  const ids = unique(rows.map((row: any) => asId(row.militar_id)));
  const allowed = new Set<string>();
  for (let i = 0; i < ids.length; i += 200) {
    const authz = await getAuthz(base44, { effectiveEmail: payload.effectiveEmail, scopeMilitarIds: ids.slice(i, i + 200) });
    for (const id of authz?.scopeCheck?.allowedIds || []) allowed.add(asId(id));
  }
  return rows.filter((row: any) => allowed.has(asId(row.militar_id)));
}
async function validateLinkAvailability(base44: any, atestados: any[], jisoId = '') {
  const links = await listAll(base44, 'JISOAtestado', { atestado_id: { $in: atestados.map(item => item.id) }, status: 'Ativo' });
  for (const link of links) {
    if (asId(link.jiso_id) === jisoId) continue;
    const parent = await findOne(base44, 'JISO', { id: link.jiso_id });
    if (parent && OPEN_STATUSES.has(parent.status)) throw Object.assign(new Error('Um dos atestados já está vinculado a outra JISO em andamento.'), { status: 409, code: 'ATESTADO_JA_VINCULADO' });
  }
}
function authorizedPatch(input: Record<string, unknown>, previous: any, perm: any) {
  const patch = pickJisoData(input);
  for (const key of Object.keys(patch)) {
    const changed = JSON.stringify(patch[key] ?? '') !== JSON.stringify(previous?.[key] ?? '');
    if (!changed) { delete patch[key]; continue; }
    if (DECISION_FIELDS.has(key) && !perm.canDecide) throw Object.assign(new Error('Permissão registrar_decisao_jiso é obrigatória.'), { status: 403, code: 'FORBIDDEN_DECISION' });
    if (MANAGEMENT_FIELDS.has(key) && !perm.canManage) throw Object.assign(new Error('Permissão gerir_jiso é obrigatória.'), { status: 403, code: 'FORBIDDEN_MANAGE' });
    if (key === 'texto_publicacao' && !perm.canPublish) delete patch[key];
  }
  const nextStatus = patch.status;
  if (['Concluída','Cancelada'].includes(String(nextStatus || ''))) throw Object.assign(new Error('Use o fluxo de publicação ou cancelamento para encerrar a JISO.'), { status: 409, code: 'STATUS_PROTEGIDO' });
  if (['Realizada','Resultado Registrado'].includes(String(nextStatus || '')) && !perm.canDecide) throw Object.assign(new Error('Permissão registrar_decisao_jiso é obrigatória.'), { status: 403, code: 'FORBIDDEN_DECISION' });
  if (nextStatus && !['Realizada','Resultado Registrado'].includes(String(nextStatus)) && !perm.canManage) throw Object.assign(new Error('Permissão gerir_jiso é obrigatória.'), { status: 403, code: 'FORBIDDEN_MANAGE' });
  if (patch.tags !== undefined) patch.tags = unique((Array.isArray(patch.tags) ? patch.tags : []).map(value => asText(value, 80))).slice(0, 30);
  if (patch.dias_jiso === null || patch.dias_jiso === '') delete patch.dias_jiso;
  else if (patch.dias_jiso !== undefined) patch.dias_jiso = Number(patch.dias_jiso);
  return patch;
}

async function findOne(base44: any, entity: string, query: Record<string, unknown>) {
  const rows = await base44.asServiceRole.entities[entity].filter(query, '-created_date', 1, 0);
  return Array.isArray(rows) && rows.length ? rows[0] : null;
}

async function activeLinksForJiso(base44: any, jisoId: string) {
  return await base44.asServiceRole.entities.JISOAtestado.filter({ jiso_id: jisoId, status: 'Ativo' }, 'ordem');
}

async function assertJisoScope(_base44: any, jiso: any, allowedMilitarIds: Set<string>, isAdmin: boolean) {
  if (!jiso) throw Object.assign(new Error('JISO não encontrada.'), { status: 404, code: 'JISO_NOT_FOUND' });
  if (!isAdmin && !allowedMilitarIds.has(asId(jiso.militar_id))) {
    throw Object.assign(new Error('JISO fora do escopo permitido.'), { status: 403, code: 'JISO_OUT_OF_SCOPE' });
  }
}

async function audit(base44: any, authUser: any, action: string, jisoId: string, metadata: Record<string, unknown> = {}) {
  try {
    await base44.asServiceRole.entities.AssistenteLog.create({
      tipo: 'auditoria_jiso',
      acao: action,
      descricao: JSON.stringify({ jiso_id: jisoId, usuario: authUser?.email || '', ...metadata }),
      metadata: {
        modulo: 'JISO',
        jiso_id: jisoId,
        usuario_id: authUser?.id || '',
        usuario_email: authUser?.email || '',
        data_hora: new Date().toISOString(),
        ...metadata,
      },
    });
  } catch (auditError) {
    console.warn('[jisoGateway] auditoria não persistida', auditError);
  }
}

async function buildDetail(base44: any, jiso: any, canSensitive: boolean, canPublish = false) {
  const links = await activeLinksForJiso(base44, jiso.id);
  const atestadoIds = unique(links.map((link: any) => asId(link.atestado_id)));
  let atestados: any[] = [];
  if (atestadoIds.length) {
    atestados = await base44.asServiceRole.entities.Atestado.filter({ id: { $in: atestadoIds } }, '-data_inicio', 500, 0);
  }
  if (!canSensitive) {
    atestados = atestados.map((item: any) => ({
      id: item.id,
      militar_id: item.militar_id,
      militar_nome: item.militar_nome,
      militar_posto: item.militar_posto,
      militar_matricula: item.militar_matricula,
      tipo_afastamento: item.tipo_afastamento,
      data_inicio: item.data_inicio,
      dias: item.dias,
      data_termino: item.data_termino,
      data_retorno: item.data_retorno,
      status: item.status,
    }));
  }
  const notificacoes = await base44.asServiceRole.entities.JISONotificacao.filter({ jiso_id: jiso.id }, '-created_date', 200, 0);
  const byId = new Map(atestados.map(item => [item.id, item]));
  atestados = links.map(link => byId.get(link.atestado_id)).filter(Boolean);
  const safeNotifications = canSensitive ? notificacoes : notificacoes.map(item => ({
    id: item.id, tipo: item.tipo, canal: item.canal, status: item.status, enviado_em: item.enviado_em,
    data_jiso_snapshot: item.data_jiso_snapshot, hora_jiso_snapshot: item.hora_jiso_snapshot,
  }));
  const publications = await base44.asServiceRole.entities.PublicacaoExOfficio.filter({ jiso_id: jiso.id, tipo: 'Ata JISO' }, '-created_date', 500, 0);
  const active = publications.find(publicationActive);
  const safePublication = active ? { id: active.id, status: publicationStatus(active), numero_bg: active.numero_bg, data_bg: active.data_bg, nota_para_bg: active.nota_para_bg, data_publicacao: active.data_publicacao } : null;
  const militares = await base44.asServiceRole.entities.Militar.filter({ id: jiso.militar_id }, undefined, 1, 0);
  const militar = militares?.[0] || {};
  const contextFields = ['id','nome_completo','nome_guerra','posto_graduacao','quadro','matricula','matricula_atual','grupamento_id','subgrupamento_id','subgrupamento_tipo'];
  const militar_contexto = Object.fromEntries(contextFields.filter(key => Object.hasOwn(militar, key)).map(key => [key, militar[key]]));
  const templates_ata = canPublish ? await base44.asServiceRole.entities.TemplateTexto.filter({ tipo_registro: 'Ata JISO', ativo: true }, '-updated_date', 500, 0) : [];
  return { ...projectJiso(jiso, canSensitive), vinculos: links, atestados, notificacoes: safeNotifications, publicacao: safePublication, militar_contexto, templates_ata };
}

async function validateSelectedAtestados(
  base44: any,
  ids: string[],
  allowedAtestadoIds: Set<string>,
  isAdmin: boolean,
  expectedMilitarId = '',
) {
  if (!ids.length) throw Object.assign(new Error('Selecione pelo menos um atestado.'), { status: 400, code: 'ATESTADOS_REQUIRED' });
  if (!isAdmin && ids.some((id) => !allowedAtestadoIds.has(id))) {
    throw Object.assign(new Error('Um ou mais atestados estão fora do seu escopo.'), { status: 403, code: 'ATESTADO_OUT_OF_SCOPE' });
  }
  const atestados = await base44.asServiceRole.entities.Atestado.filter({ id: { $in: ids } }, '-data_inicio', 500, 0);
  if (atestados.length !== ids.length) {
    throw Object.assign(new Error('Um ou mais atestados não foram encontrados.'), { status: 404, code: 'ATESTADO_NOT_FOUND' });
  }
  const militarIds = unique(atestados.map((item: any) => asId(item.militar_id)));
  if (militarIds.length !== 1) {
    throw Object.assign(new Error('Todos os atestados da JISO devem pertencer ao mesmo militar.'), { status: 422, code: 'MULTIPLE_MILITARES' });
  }
  if (expectedMilitarId && militarIds[0] !== expectedMilitarId) {
    throw Object.assign(new Error('O atestado pertence a outro militar.'), { status: 422, code: 'MILITAR_MISMATCH' });
  }
  return atestados;
}

async function createLinks(base44: any, jiso: any, atestados: any[], authUser: any) {
  const now = new Date().toISOString();
  const existingLinks = await base44.asServiceRole.entities.JISOAtestado.filter({
    atestado_id: { $in: atestados.map((item: any) => item.id) },
    status: 'Ativo',
  }, '-created_date', 500, 0);

  for (const link of existingLinks) {
    if (asId(link.jiso_id) === asId(jiso.id)) continue;
    const parent = await findOne(base44, 'JISO', { id: link.jiso_id });
    if (parent && OPEN_STATUSES.has(parent.status)) {
      throw Object.assign(new Error('Um dos atestados já está vinculado a outra JISO em andamento.'), {
        status: 409,
        code: 'ATESTADO_JA_VINCULADO',
        meta: { atestado_id: link.atestado_id, jiso_id: link.jiso_id },
      });
    }
  }

  const current = await activeLinksForJiso(base44, jiso.id);
  const currentIds = new Set(current.map((item: any) => asId(item.atestado_id)));
  let ordem = Math.max(0, ...current.map((item: any) => Number(item.ordem || 0)));
  const created: any[] = [];
  for (const atestado of atestados) {
    if (currentIds.has(atestado.id)) continue;
    ordem += 1;
    created.push(await base44.asServiceRole.entities.JISOAtestado.create({
      jiso_id: jiso.id,
      atestado_id: atestado.id,
      militar_id: atestado.militar_id,
      tipo_vinculo: ordem === 1 ? 'Principal' : 'Complementar',
      ordem,
      status: 'Ativo',
      incluido_em: now,
      incluido_por: authUser?.email || '',
      atestado_data_inicio_snapshot: atestado.data_inicio || '',
      atestado_dias_snapshot: Number(atestado.dias || 0),
      atestado_data_termino_snapshot: atestado.data_termino || '',
    }));
  }
  return created;
}

async function syncJisoBoard(base44: any, jiso: any, totalAtestados = 0) {
  try {
    const quadros = await base44.asServiceRole.entities.QuadroOperacional.filter({ ativo: true }, 'ordem', 1, 0);
    const quadro = Array.isArray(quadros) ? quadros[0] : null;
    if (!quadro?.id) return;

    const colunas = await base44.asServiceRole.entities.ColunaOperacional.filter({ quadro_id: quadro.id, ativa: true }, 'ordem', 100, 0);
    const coluna = (colunas || []).find((item: any) => asText(item?.nome, 100).toUpperCase() === 'JISO');
    if (!coluna?.id) return;

    const vinculos = await base44.asServiceRole.entities.CardVinculo.filter({
      tipo_vinculo: 'Processo',
      registro_id: jiso.id,
    }, '-created_date', 10, 0);
    let card = null;
    if (vinculos?.[0]?.card_id) card = await findOne(base44, 'CardOperacional', { id: vinculos[0].card_id });

    const payload = {
      coluna_id: coluna.id,
      titulo: `${jiso.codigo || 'JISO'} - ${jiso.militar_nome || 'Militar'}`,
      descricao: `Processo JISO independente com ${totalAtestados} atestado(s) vinculado(s). Status: ${jiso.status || 'Rascunho'}.`,
      status: ['Concluída', 'Cancelada'].includes(jiso.status) ? 'Concluído' : 'Ativo',
      prazo: jiso.data_jiso || '',
      militar_id: jiso.militar_id || '',
      militar_nome_snapshot: jiso.militar_nome || '',
      origem_tipo: 'Processo',
      origem_modulo: 'Processos',
      origem_registro_id: jiso.id,
      protocolo: jiso.codigo || `JISO:${jiso.id}`,
      etiqueta_texto: 'JISO',
      etiqueta_cor: '#7c3aed',
      criado_automaticamente: true,
      tipo_automacao: 'JISO_INDEPENDENTE',
      arquivado: false,
    };

    if (card?.id) {
      await base44.asServiceRole.entities.CardOperacional.update(card.id, payload);
      await syncJisoChecklist(base44, card.id, jiso, totalAtestados);
      return;
    }

    const cardsColuna = await base44.asServiceRole.entities.CardOperacional.filter({ coluna_id: coluna.id, arquivado: false }, '-created_date', 500, 0);
    card = await base44.asServiceRole.entities.CardOperacional.create({ ...payload, ordem: (cardsColuna || []).length + 1, comentarios_count: 1 });
    await base44.asServiceRole.entities.CardVinculo.create({
      card_id: card.id,
      tipo_vinculo: 'Processo',
      registro_id: jiso.id,
      titulo_vinculo: jiso.codigo || 'Processo JISO',
    });
    await base44.asServiceRole.entities.CardComentario.create({
      card_id: card.id,
      mensagem: 'Card criado automaticamente para o processo JISO independente.',
      tipo_registro: 'Sistema',
      data_hora: new Date().toISOString(),
      origem_automatica: true,
      autor_nome: 'Sistema',
    });
    await syncJisoChecklist(base44, card.id, jiso, totalAtestados);
  } catch (boardError) {
    console.warn('[jisoGateway] sincronização do quadro não concluída', boardError);
  }
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const authUser = await base44.auth.me();
    if (!authUser) return error(401, 'UNAUTHENTICATED', 'Não autenticado.');

    let payload: Record<string, any> = {};
    try { payload = await req.json(); } catch (_e) { payload = {}; }
    const action = asText(payload?.acao || payload?.action, 80).toUpperCase();
    const authz = await getAuthz(base44, { effectiveEmail: payload.effectiveEmail });
    const perm = permissions(authz);
    if (!perm.canView) return error(403, 'FORBIDDEN', 'Acesso à gestão de JISO não autorizado.');

    const atestadosEscopo = await scopedAtestados(base44, payload, perm.isAdmin);
    const allowedAtestadoIds = new Set(atestadosEscopo.map((item: any) => asId(item.id)));
    const allowedMilitarIds = new Set(atestadosEscopo.map((item: any) => asId(item.militar_id)));
    const auditUser = { ...authUser, email: authz.effectiveUserEmail || authUser.email };
    if (payload.jiso_id && !perm.isAdmin) {
      const target = await findOne(base44, 'JISO', { id: asId(payload.jiso_id) });
      if (target) {
        const scopedAuth = await getAuthz(base44, { effectiveEmail: payload.effectiveEmail, scopeMilitarIds: [target.militar_id] });
        if (scopedAuth.scopeCheck?.allAllowed === true) allowedMilitarIds.add(asId(target.militar_id));
      }
    }

    if (action === 'ATESTADOS_DISPONIVEIS') {
      if (!perm.canManage) return error(403, 'FORBIDDEN_MANAGE', 'Permissão gerir_jiso é obrigatória.');
      const parents = await listAll(base44, 'JISO');
      const openIds = new Set(parents.filter(item => OPEN_STATUSES.has(item.status)).map(item => item.id));
      const activeLinks = await listAll(base44, 'JISOAtestado', { status: 'Ativo' });
      const occupied = new Set(activeLinks.filter(link => openIds.has(link.jiso_id)).map(link => link.atestado_id));
      const fields = ['id','militar_id','militar_nome','militar_posto','militar_matricula','data_inicio','data_termino','dias','tipo_afastamento'];
      return Response.json({ success: true, atestados: atestadosEscopo.filter(item => !occupied.has(item.id)).map(item => Object.fromEntries(fields.map(key => [key, item[key]]))) });
    }
    if (action === 'LISTAR') {
      const rows = await listAll(base44, 'JISO');
      if (!perm.isAdmin) {
        const ids = unique(rows.map(item => asId(item.militar_id)));
        for (let i = 0; i < ids.length; i += 200) {
          const scopeAuth = await getAuthz(base44, { effectiveEmail: payload.effectiveEmail, scopeMilitarIds: ids.slice(i, i + 200) });
          for (const id of scopeAuth.scopeCheck?.allowedIds || []) allowedMilitarIds.add(asId(id));
        }
      }
      const scoped = perm.isAdmin ? rows : rows.filter((item: any) => allowedMilitarIds.has(asId(item.militar_id)));
      const links = scoped.length
        ? await base44.asServiceRole.entities.JISOAtestado.filter({ jiso_id: { $in: scoped.map((item: any) => item.id) }, status: 'Ativo' }, 'ordem', 1000, 0)
        : [];
      const counts = links.reduce((acc: Record<string, number>, link: any) => {
        acc[link.jiso_id] = (acc[link.jiso_id] || 0) + 1;
        return acc;
      }, {});
      return Response.json({ success: true, jisos: scoped.map((item: any) => ({ ...projectJiso(item, perm.canSensitive), total_atestados: counts[item.id] || 0 })) });
    }

    if (action === 'DETALHAR') {
      const jiso = await findOne(base44, 'JISO', { id: asId(payload.jiso_id) });
      await assertJisoScope(base44, jiso, allowedMilitarIds, perm.isAdmin);
      return Response.json({ success: true, jiso: await buildDetail(base44, jiso, perm.canSensitive, perm.canPublish) });
    }

    if (action === 'CRIAR') {
      if (!perm.canManage) return error(403, 'FORBIDDEN_MANAGE', 'Permissão gerir_jiso é obrigatória.');
      const ids = unique((Array.isArray(payload.atestado_ids) ? payload.atestado_ids : []).map(asId));
      const input = authorizedPatch(payload.jiso || {}, {}, perm);
      const initialStatus = input.status || (input.data_jiso && input.hora_jiso ? 'Agendada' : 'Aguardando Agendamento');
      validateJiso({ ...input, status: initialStatus });

      // JISO independente: criada sem atestado vinculado (ex.: LTIP). Pode receber atestados depois.
      if (payload.sem_atestado === true || !ids.length) {
        const militar = payload.militar || {};
        const militarId = asId(militar.id);
        if (!militarId) return error(400, 'MILITAR_REQUIRED', 'Selecione o militar para a JISO sem atestado.');
        if (!perm.isAdmin) {
          const scopedAuth = await getAuthz(base44, { effectiveEmail: payload.effectiveEmail, scopeMilitarIds: [militarId] });
          if (scopedAuth.scopeCheck?.allAllowed !== true) return error(403, 'MILITAR_OUT_OF_SCOPE', 'Militar fora do escopo permitido.');
        }
        const jiso = await base44.asServiceRole.entities.JISO.create({
          ...input,
          militar_id: militarId,
          militar_nome: asText(militar.nome, 200),
          militar_posto: asText(militar.posto, 100),
          militar_matricula: asText(militar.matricula, 50),
          sem_atestado: true,
          status: initialStatus,
          origem: 'NATIVA',
          versao: 1,
        });
        const codigo = `JISO-${new Date().getFullYear()}-${String(jiso.id || '').slice(-6).toUpperCase()}`;
        const updated = await base44.asServiceRole.entities.JISO.update(jiso.id, { codigo });
        await syncJisoBoard(base44, { ...jiso, ...updated, codigo }, 0);
        await audit(base44, auditUser, 'CRIAR', jiso.id, { sem_atestado: true, militar_id: militarId });
        return Response.json({ success: true, jiso: await buildDetail(base44, { ...jiso, ...updated, codigo }, perm.canSensitive, perm.canPublish) });
      }

      const atestados = await validateSelectedAtestados(base44, ids, allowedAtestadoIds, perm.isAdmin);
      const principal = atestados[0];
      await validateLinkAvailability(base44, atestados);
      const jiso = await base44.asServiceRole.entities.JISO.create({
        ...input,
        militar_id: principal.militar_id,
        militar_nome: principal.militar_nome || '',
        militar_posto: principal.militar_posto || '',
        militar_matricula: principal.militar_matricula || '',
        status: initialStatus,
        origem: 'NATIVA',
        versao: 1,
      });
      const codigo = `JISO-${new Date().getFullYear()}-${String(jiso.id || '').slice(-6).toUpperCase()}`;
      let updated;
      try {
        updated = await base44.asServiceRole.entities.JISO.update(jiso.id, { codigo });
        await createLinks(base44, { ...jiso, ...updated }, atestados, auditUser);
      } catch (creationError) {
        const partialLinks = await activeLinksForJiso(base44, jiso.id);
        for (const link of partialLinks) await base44.asServiceRole.entities.JISOAtestado.delete(link.id);
        await base44.asServiceRole.entities.JISO.delete(jiso.id);
        throw creationError;
      }
      await syncJisoBoard(base44, { ...jiso, ...updated, codigo }, ids.length);
      await audit(base44, auditUser, 'CRIAR', jiso.id, { atestado_ids: ids });
      return Response.json({ success: true, jiso: await buildDetail(base44, { ...jiso, ...updated, codigo }, perm.canSensitive, perm.canPublish) });
    }

    const isMigrationAction = ['MIGRACAO_DRY_RUN', 'MIGRACAO_APLICAR', 'RECONCILIAR_DRY_RUN', 'RECONCILIAR_APLICAR'].includes(action);
    const jisoId = asId(payload.jiso_id);
    const jiso = isMigrationAction ? null : await findOne(base44, 'JISO', { id: jisoId });
    if (!isMigrationAction) await assertJisoScope(base44, jiso, allowedMilitarIds, perm.isAdmin);
    if (['VINCULAR_ATESTADOS','REMOVER_VINCULO','ATUALIZAR','CANCELAR'].includes(action)) assertEditable(jiso, true);
    if (payload.versao !== undefined && Number(payload.versao) !== Number(jiso?.versao || 0)) return error(409, 'JISO_DESATUALIZADA', 'A JISO foi alterada. Atualize a página antes de salvar.');

    if (action === 'VINCULAR_ATESTADOS') {
      if (!perm.canManage) return error(403, 'FORBIDDEN_MANAGE', 'Permissão gerir_jiso é obrigatória.');
      const ids = unique((Array.isArray(payload.atestado_ids) ? payload.atestado_ids : []).map(asId));
      const atestados = await validateSelectedAtestados(base44, ids, allowedAtestadoIds, perm.isAdmin, asId(jiso.militar_id));
      await createLinks(base44, jiso, atestados, auditUser);
      await syncJisoBoard(base44, jiso, (await activeLinksForJiso(base44, jisoId)).length);
      await audit(base44, auditUser, 'VINCULAR_ATESTADOS', jisoId, { atestado_ids: ids });
      return Response.json({ success: true, jiso: await buildDetail(base44, jiso, perm.canSensitive, perm.canPublish) });
    }

    if (action === 'REMOVER_VINCULO') {
      if (!perm.canManage) return error(403, 'FORBIDDEN_MANAGE', 'Permissão gerir_jiso é obrigatória.');
      if (!asText(payload.motivo, 500)) return error(400, 'MOTIVO_REQUIRED', 'Informe o motivo da retirada.');
      const atestadoId = asId(payload.atestado_id);
      const link = await findOne(base44, 'JISOAtestado', { jiso_id: jisoId, atestado_id: atestadoId, status: 'Ativo' });
      if (!link) return error(404, 'VINCULO_NOT_FOUND', 'Vínculo ativo não encontrado.');
      const linksAtivos = await activeLinksForJiso(base44, jisoId);
      if (linksAtivos.length <= 1) return error(409, 'ULTIMO_ATESTADO', 'A JISO deve manter pelo menos um atestado. Cancele a JISO se necessário.');
      await base44.asServiceRole.entities.JISOAtestado.update(link.id, {
        status: 'Removido',
        removido_em: new Date().toISOString(),
        removido_por: auditUser.email || '',
        motivo_remocao: asText(payload.motivo, 500),
      });
      if (link.tipo_vinculo === 'Principal') {
        const successor = linksAtivos.find((item: any) => item.id !== link.id);
        if (successor) await base44.asServiceRole.entities.JISOAtestado.update(successor.id, { tipo_vinculo: 'Principal' });
      }
      await syncJisoBoard(base44, jiso, Math.max(0, linksAtivos.length - 1));
      await audit(base44, auditUser, 'REMOVER_VINCULO', jisoId, { atestado_id: atestadoId });
      return Response.json({ success: true, jiso: await buildDetail(base44, jiso, perm.canSensitive, perm.canPublish) });
    }

    if (action === 'ATUALIZAR') {
      if (!perm.canManage && !perm.canDecide) return error(403, 'FORBIDDEN_UPDATE', 'Permissão de gestão ou decisão JISO é obrigatória.');
      const patch = authorizedPatch(payload.jiso || {}, jiso, perm);
      validateJiso({ ...jiso, ...patch }, jiso);
      const scheduleChanged = (
        (patch.data_jiso !== undefined && patch.data_jiso !== jiso.data_jiso) ||
        (patch.hora_jiso !== undefined && patch.hora_jiso !== jiso.hora_jiso) ||
        (patch.local_jiso !== undefined && patch.local_jiso !== jiso.local_jiso)
      );
      if (scheduleChanged) patch.whatsapp_status = 'pendente';
      if (patch.status === 'Agendada' && jiso.status !== 'Agendada') patch.agendada_em = new Date().toISOString();
      if (patch.status === 'Realizada' && jiso.status !== 'Realizada') patch.realizada_em = patch.realizada_em || new Date().toISOString();
      if (patch.status === 'Resultado Registrado' || patch.resultado_jiso !== undefined) {
        patch.resultado_registrado_em = new Date().toISOString();
        patch.efeito_suspenso = false;
      }
      patch.versao = Number(jiso.versao || 0) + 1;
      const updated = await base44.asServiceRole.entities.JISO.update(jisoId, patch);
      await syncJisoBoard(base44, { ...jiso, ...updated, ...patch }, (await activeLinksForJiso(base44, jisoId)).length);
      await audit(base44, auditUser, 'ATUALIZAR', jisoId, { campos: Object.keys(patch) });
      return Response.json({ success: true, jiso: await buildDetail(base44, { ...jiso, ...updated, ...patch }, perm.canSensitive, perm.canPublish) });
    }

    if (action === 'CANCELAR') {
      if (!perm.canManage) return error(403, 'FORBIDDEN_MANAGE', 'Permissão gerir_jiso é obrigatória.');
      const motivo = asText(payload.motivo, 1000);
      if (!motivo) return error(400, 'MOTIVO_REQUIRED', 'Informe o motivo do cancelamento.');
      const patch = { status: 'Cancelada', cancelada_em: new Date().toISOString(), motivo_cancelamento: motivo, versao: Number(jiso.versao || 0) + 1 };
      const updated = await base44.asServiceRole.entities.JISO.update(jisoId, patch);
      await syncJisoBoard(base44, { ...jiso, ...updated, ...patch }, (await activeLinksForJiso(base44, jisoId)).length);
      await audit(base44, auditUser, 'CANCELAR', jisoId, { motivo });
      return Response.json({ success: true, jiso: projectJiso({ ...jiso, ...updated, ...patch }, perm.canSensitive, perm.canPublish) });
    }

    if (action === 'PUBLICAR_ATA') {
      if (!perm.canPublish) return error(403, 'FORBIDDEN_PUBLISH', 'Permissão publicar_ata_jiso é obrigatória.');
      assertEditable(jiso);
      if (jiso.status !== 'Resultado Registrado' || !jiso.resultado_jiso || !jiso.numero_ata) return error(422, 'RESULTADO_REQUIRED', 'Registre o resultado e o número da ata antes de publicar.');
      validateJiso(jiso);
      const links = await activeLinksForJiso(base44, jisoId);
      const atestadoIds = unique(links.map((link: any) => asId(link.atestado_id)));
      if (!atestadoIds.length && jiso.sem_atestado !== true) return error(422, 'JISO_SEM_ATESTADOS', 'A JISO não possui atestados vinculados.');
      const existing = await base44.asServiceRole.entities.PublicacaoExOfficio.filter({ jiso_id: jisoId, tipo: 'Ata JISO' }, '-created_date', 20, 0);
      const active = existing.find(publicationActive);
      if (active) return error(409, 'PUBLICACAO_EXISTENTE', 'Já existe publicação ativa para esta JISO.', { publicacao_id: active.id });
      const input = payload.publicacao || {};
      validatePublication(input);
      if (!asText(input.texto_publicacao || jiso.texto_publicacao, 50000)) return error(422, 'TEXTO_REQUIRED', 'Informe o texto da publicação.');
      const publicationState = publicationStatus(input);
      if (publicationState === 'Publicado' && !perm.isAdmin && authz.actions?.publicar_bg !== true) return error(403, 'FORBIDDEN_BG', 'Permissão publicar_bg é obrigatória para informar BG.');
      const legacyPublications = await base44.asServiceRole.entities.PublicacaoExOfficio.filter({ militar_id: jiso.militar_id, tipo: 'Ata JISO' }, '-created_date', 500, 0);
      if (legacyPublications.some((item: any) => !item.jiso_id && publicationActive(item) && (item.atestados_jiso_ids || []).some((id: string) => atestadoIds.includes(id)))) return error(409, 'ATA_LEGADO_EXISTENTE', 'Já existe ata para os atestados. Reconcilie o vínculo legado antes de publicar novamente.');
      // Trava de unicidade da nota para BG: a mesma nota não pode gerar duas publicações.
      if (asText(input.nota_para_bg)) {
        const unicidade = await validarUnicidadeNotaPublicacao({
          base44,
          entityName: 'PublicacaoExOfficio',
          nota: input.nota_para_bg,
          registroAtual: null,
          usuario: auditUser,
          operacao: 'create',
          origem: 'publicar_ata_jiso',
        });
        if (!unicidade.ok) return error(409, unicidade.code, unicidade.mensagem, { existente: unicidade.existente });
      }
      const publicacao = await base44.asServiceRole.entities.PublicacaoExOfficio.create({
        tipo: 'Ata JISO',
        jiso_id: jisoId,
        militar_id: jiso.militar_id,
        militar_nome: jiso.militar_nome || '',
        militar_posto: jiso.militar_posto || '',
        militar_matricula: jiso.militar_matricula_atual || jiso.militar_matricula || '',
        data_publicacao: input.data_publicacao || new Date().toISOString().slice(0, 10),
        atestados_jiso_ids: atestadoIds,
        finalidade_jiso: jiso.finalidade_jiso || '',
        secao_jiso: jiso.secao_jiso || '',
        data_ata: jiso.data_jiso || '',
        nup: jiso.nup || '',
        parecer_jiso: jiso.parecer_jiso || '',
        numero_ata: jiso.numero_ata || '',
        resultado_jiso: jiso.resultado_jiso || '',
        dias_jiso: jiso.dias_jiso,
        data_inicio_efeito: jiso.data_inicio_efeito || '',
        data_termino_efeito: jiso.data_termino_efeito || '',
        data_retorno_efeito: jiso.data_retorno_efeito || '',
        texto_publicacao: input.texto_publicacao || jiso.texto_publicacao || '',
        nota_para_bg: input.nota_para_bg || '',
        numero_bg: input.numero_bg || '',
        data_bg: input.data_bg || '',
        status: publicationState,
        render_metadata: input.render_metadata || jiso.render_metadata || null,
      });
      const patch = { ...publicationPatch(jiso, publicacao), versao: Number(jiso.versao || 0) + 1 };
      try { await base44.asServiceRole.entities.JISO.update(jisoId, patch); }
      catch (publicationError) { await base44.asServiceRole.entities.PublicacaoExOfficio.delete(publicacao.id); throw publicationError; }
      await syncJisoBoard(base44, { ...jiso, ...patch }, atestadoIds.length);
      await audit(base44, auditUser, 'PUBLICAR_ATA', jisoId, { publicacao_id: publicacao.id, atestado_ids: atestadoIds });
      return Response.json({ success: true, publicacao: { id: publicacao.id, status: publicacao.status }, jiso: projectJiso({ ...jiso, ...patch }, perm.canSensitive, perm.canPublish) });
    }

    if (action === 'RECONCILIAR_DRY_RUN' || action === 'RECONCILIAR_APLICAR') {
      if (!perm.isAdmin) return error(403, 'ADMIN_REQUIRED', 'A reconciliação exige administrador.');
      const apply = action === 'RECONCILIAR_APLICAR';
      const parents = await listAll(base44, 'JISO');
      const links = await listAll(base44, 'JISOAtestado', { status: 'Ativo' });
      const publications = await listAll(base44, 'PublicacaoExOfficio', { tipo: 'Ata JISO' });
      const report: any[] = [];
      for (const parent of parents.filter(item => item.origem === 'MIGRACAO_LEGADO' && item.status !== 'Cancelada')) {
        const ids = unique(links.filter(link => link.jiso_id === parent.id).map(link => asId(link.atestado_id)));
        const matches = publications.filter(pub => publicationActive(pub) && pub.militar_id === parent.militar_id && (!pub.jiso_id || pub.jiso_id === parent.id) && ids.length > 0 && ids.length === pub.atestados_jiso_ids?.length && ids.every(id => pub.atestados_jiso_ids.includes(id)));
        if (matches.length !== 1) { report.push({ jiso_id: parent.id, acao: 'CONFERIR', motivo: matches.length ? 'MAIS_DE_UMA_ATA' : 'SEM_ATA_UNIVOCA' }); continue; }
        const pub = matches[0];
        const otherParents = parents.filter(item => item.id !== parent.id && item.status !== 'Cancelada' && links.filter(link => link.jiso_id === item.id).some(link => ids.includes(link.atestado_id)));
        if (otherParents.length) { report.push({ jiso_id: parent.id, acao: 'CONFERIR', motivo: 'ATESTADO_EM_MAIS_DE_UM_PROCESSO' }); continue; }
        const patch = publicationPatch(parent, pub);
        if (patch.status !== 'Concluída' && !parent.resultado_jiso) patch.status = 'Realizada';
        const changed = pub.jiso_id !== parent.id || Object.entries(patch).some(([key, value]) => JSON.stringify(parent[key] ?? '') !== JSON.stringify(value ?? ''));
        report.push({ jiso_id: parent.id, publicacao_id: pub.id, acao: changed ? 'VINCULAR_E_SINCRONIZAR' : 'JA_CONCILIADO', resultado_legado_pendente: !parent.resultado_jiso, status: patch.status });
        if (!apply || !changed) continue;
        const before = { status: parent.status, status_publicacao: parent.status_publicacao, publicacao_id: parent.publicacao_id || '', versao: parent.versao };
        await audit(base44, auditUser, 'RECONCILIAR_ANTES', parent.id, { before, publicacao_id: pub.id, atestado_ids: ids });
        await base44.asServiceRole.entities.PublicacaoExOfficio.update(pub.id, { jiso_id: parent.id });
        await base44.asServiceRole.entities.JISO.update(parent.id, { ...patch, versao: Number(parent.versao || 0) + 1 });
        await syncJisoBoard(base44, { ...parent, ...patch }, ids.length);
        await audit(base44, auditUser, 'RECONCILIAR_APLICAR', parent.id, { before, after: patch, publicacao_id: pub.id });
      }
      return Response.json({ success: true, apply, report });
    }

    if (action === 'MIGRACAO_DRY_RUN' || action === 'MIGRACAO_APLICAR') {
      if (!perm.isAdmin) return error(403, 'ADMIN_REQUIRED', 'A migração exige administrador.');
      const apply = action === 'MIGRACAO_APLICAR';
      const allAtestados = await base44.asServiceRole.entities.Atestado.list('-created_date');
      const candidates = allAtestados.filter(hasLegacyJiso);
      const allJisos = await base44.asServiceRole.entities.JISO.list('-created_date');
      const allLinks = await base44.asServiceRole.entities.JISOAtestado.list('-created_date');
      const activeByAtestado = new Map(allLinks.filter((link: any) => link.status === 'Ativo').map((link: any) => [asId(link.atestado_id), link]));
      const existingByLegacyAtestado = new Map(allJisos.filter((item: any) => item.atestado_id).map((item: any) => [asId(item.atestado_id), item]));
      const report: any[] = [];

      for (const atestado of candidates) {
        if (activeByAtestado.has(atestado.id)) {
          report.push({ atestado_id: atestado.id, acao: 'IGNORAR', motivo: 'JA_VINCULADO' });
          continue;
        }
        let parent = asId(atestado.jiso_id) ? allJisos.find((item: any) => item.id === atestado.jiso_id) : null;
        parent = parent || existingByLegacyAtestado.get(atestado.id) || null;
        const proposed = {
          militar_id: atestado.militar_id,
          militar_nome: atestado.militar_nome || '',
          militar_posto: atestado.militar_posto || '',
          militar_matricula: atestado.militar_matricula || '',
          data_jiso: atestado.data_jiso_agendada || '',
          hora_jiso: atestado.hora_jiso_agendada || '',
          status: statusFromLegacy(atestado),
          arquivo_ata_jiso: atestado.arquivo_ata_jiso || '',
          ...(atestado.resultado_jiso ? { resultado_jiso: atestado.resultado_jiso } : {}),
          ...(atestado.parecer_jiso ? { parecer_jiso: atestado.parecer_jiso } : {}),
          ...(atestado.dias_jiso != null ? { dias_jiso: Number(atestado.dias_jiso) } : {}),
          ...(atestado.numero_ata ? { numero_ata: atestado.numero_ata } : {}),
          status_publicacao: atestado.status_publicacao || 'Aguardando Nota',
          whatsapp_status: atestado.jiso_whatsapp_status || 'legado',
          whatsapp_enviado_em: atestado.jiso_whatsapp_enviado_em || '',
          whatsapp_enviado_por: atestado.jiso_whatsapp_enviado_por || '',
          whatsapp_mensagem: atestado.jiso_whatsapp_mensagem || '',
          whatsapp_data_agendada_snapshot: atestado.jiso_whatsapp_data_agendada_snapshot || '',
          whatsapp_hora_agendada_snapshot: atestado.jiso_whatsapp_hora_agendada_snapshot || '',
          origem: 'MIGRACAO_LEGADO',
          versao: 1,
        };
        report.push({ atestado_id: atestado.id, acao: parent ? 'VINCULAR_EXISTENTE' : 'CRIAR_JISO', jiso_id: parent?.id || null, proposed });
        if (!apply) continue;

        if (!parent) {
          parent = await base44.asServiceRole.entities.JISO.create(proposed);
          const codigo = `JISO-LEGADO-${String(parent.id || '').slice(-6).toUpperCase()}`;
          await base44.asServiceRole.entities.JISO.update(parent.id, { codigo });
          parent = { ...parent, codigo };
        } else {
          await base44.asServiceRole.entities.JISO.update(parent.id, { ...proposed, atestado_id: parent.atestado_id || atestado.id });
        }
        await createLinks(base44, parent, [atestado], authUser);
        await syncJisoBoard(base44, parent, (await activeLinksForJiso(base44, parent.id)).length);
        if (atestado.jiso_whatsapp_enviado_em || atestado.jiso_whatsapp_status === 'legado') {
          await base44.asServiceRole.entities.JISONotificacao.create({
            jiso_id: parent.id,
            militar_id: atestado.militar_id,
            tipo: 'Agendamento',
            canal: 'WhatsApp',
            status: atestado.jiso_whatsapp_enviado_em ? 'Enviada' : 'Legado',
            mensagem: atestado.jiso_whatsapp_mensagem || '',
            data_jiso_snapshot: atestado.jiso_whatsapp_data_agendada_snapshot || atestado.data_jiso_agendada || '',
            hora_jiso_snapshot: atestado.jiso_whatsapp_hora_agendada_snapshot || atestado.hora_jiso_agendada || '',
            enviado_em: atestado.jiso_whatsapp_enviado_em || '',
            enviado_por: atestado.jiso_whatsapp_enviado_por || '',
          });
        }
      }
      if (apply) await audit(base44, auditUser, action, '', { total: report.length });
      return Response.json({ success: true, apply, total: report.length, report });
    }

    return error(400, 'ACTION_INVALID', 'Ação inválida.');
  } catch (caught: any) {
    console.error('[jisoGateway]', caught);
    return error(Number(caught?.status || 500), caught?.code || 'JISO_GATEWAY_FAILED', caught?.message || 'Erro ao processar JISO.', caught?.meta || {});
  }
});