import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const RETRY_MAX_ATTEMPTS = 3;
const RETRY_BASE_DELAY_MS = 450;
const RETRY_STATUS = new Set([408, 429, 500, 502, 503, 504]);
const LIMIT_USUARIO_ACESSO = 1000;
const CHUNK_MILITAR_IDS = 200;
const CHUNK_FERIAS_IDS = 100;
const LIMIT_FERIAS_TAGS_PER_CHUNK = 5000;
const FERIAS_TAGS_CONCURRENCY_FALLBACK = 8;

const CAMPOS_USUARIO_ACESSO = ['id', 'user_email', 'ativo', 'tipo_acesso', 'grupamento_id', 'subgrupamento_id', 'militar_id', 'perfil_id'];
const normalizeTipo = (t) => String(t || '').trim().toLowerCase();
const normalizeEmail = (e) => String(e || '').trim().toLowerCase();

async function fetchWithRetry(queryFn, label = 'query') {
  let lastError;
  for (let attempt = 1; attempt <= RETRY_MAX_ATTEMPTS; attempt++) {
    try {
      return await queryFn();
    } catch (error) {
      lastError = error;
      const status = error?.response?.status || error?.status || 0;
      if (!RETRY_STATUS.has(status) || attempt === RETRY_MAX_ATTEMPTS) break;
      const waitMs = RETRY_BASE_DELAY_MS * Math.pow(2, attempt - 1) + Math.floor(Math.random() * 200);
      await new Promise((res) => setTimeout(res, waitMs));
      console.warn(`[getScopedFeriasBundle] retry step=${label} attempt=${attempt} status=${status}`);
    }
  }
  throw lastError;
}

function extrairMatrizPermissoes(descricao) {
  if (typeof descricao !== 'string' || !descricao) return {};
  const start = descricao.indexOf('[SGP_PERMISSIONS_MATRIX]');
  const end = descricao.indexOf('[/SGP_PERMISSIONS_MATRIX]');
  if (start === -1 || end === -1 || end <= start) return {};
  try {
    const parsed = JSON.parse(descricao.slice(start + '[SGP_PERMISSIONS_MATRIX]'.length, end).trim());
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (_e) {
    return {};
  }
}

function obterMatrizPerfil(perfil) {
  const estruturada = perfil?.matriz_permissoes;
  if (estruturada && typeof estruturada === 'object' && !Array.isArray(estruturada)) {
    const possuiChavePermissao = Object.keys(estruturada).some((key) => key.startsWith('acesso_') || key.startsWith('perm_'));
    if (possuiChavePermissao) return estruturada;
  }

  const legadoDescricao = extrairMatrizPermissoes(perfil?.descricao);
  if (Object.keys(legadoDescricao).length > 0) return legadoDescricao;

  return perfil || {};
}

function consolidarPermissoesFerias(perfis = []) {
  const modules = {};
  const actions = {};
  const aplicar = (fonte) => {
    if (!fonte || typeof fonte !== 'object') return;
    for (const [key, value] of Object.entries(fonte)) {
      if (value !== true) continue;
      if (key.startsWith('acesso_')) modules[key.replace(/^acesso_/, '')] = true;
      if (key.startsWith('perm_')) actions[key.replace(/^perm_/, '')] = true;
    }
  };
  for (const perfil of perfis || []) {
    aplicar(obterMatrizPerfil(perfil));
  }
  return { modules, actions };
}

async function resolverPermissoes(base44, email) {
  const acessos = await fetchWithRetry(() => base44.asServiceRole.entities.UsuarioAcesso.filter({ user_email: email, ativo: true }, undefined, LIMIT_USUARIO_ACESSO, 0, CAMPOS_USUARIO_ACESSO), `usuarioAcesso.list:${email}`);
  const perfilIds = Array.from(new Set((acessos || []).map((a) => a?.perfil_id).filter(Boolean)));
  const perfis = perfilIds.length
    ? await fetchWithRetry(() => base44.asServiceRole.entities.PerfilPermissao.filter({ id: { $in: perfilIds }, ativo: true }), `perfilPermissao.in:${email}`)
    : [];
  const { modules, actions } = consolidarPermissoesFerias(perfis || []);
  return {
    acessos: acessos || [],
    modules,
    actions,
    hasGlobalScope: (acessos || []).some((a) => normalizeTipo(a.tipo_acesso) === 'admin'),
    canViewFerias: modules.ferias === true && actions.visualizar_ferias === true,
  };
}

async function listarMilitarIdsDoEscopo(base44, acessos) {
  const ids = new Set();
  for (const acesso of acessos || []) {
    const tipo = normalizeTipo(acesso?.tipo_acesso);
    if (tipo === 'admin') return null;
    if (tipo === 'proprio') {
      if (acesso?.militar_id) ids.add(String(acesso.militar_id));
      continue;
    }
    const grupamentoId = acesso?.grupamento_id || null;
    const subgrupamentoId = acesso?.subgrupamento_id || null;
    const filtros = [];
    if (tipo === 'setor' && grupamentoId) {
      filtros.push({ grupamento_raiz_id: grupamentoId }, { grupamento_id: grupamentoId }, { estrutura_id: grupamentoId });
    } else if (tipo === 'subsetor' && subgrupamentoId) {
      filtros.push({ estrutura_id: subgrupamentoId }, { subgrupamento_id: subgrupamentoId });
      try {
        const filhos = await fetchWithRetry(() => base44.asServiceRole.entities.Subgrupamento.filter({ parent_id: subgrupamentoId }), `subgrupamento.parent:${subgrupamentoId}`);
        for (const f of (filhos || [])) {
          if (f?.id) filtros.push({ estrutura_id: f.id }, { subgrupamento_id: f.id });
        }
      } catch (_e) {}
    } else if (tipo === 'unidade' && subgrupamentoId) {
      filtros.push({ estrutura_id: subgrupamentoId }, { subgrupamento_id: subgrupamentoId });
    }
    for (const filtro of filtros) {
      try {
        const militares = await fetchWithRetry(() => base44.asServiceRole.entities.Militar.filter(filtro, undefined, 1000, 0, ['id']), `militar.escopo:${JSON.stringify(filtro)}`);
        for (const m of (militares || [])) if (m?.id) ids.add(String(m.id));
      } catch (_e) {}
    }
  }
  return Array.from(ids);
}

async function listarPorEscopoIds(base44, entityName, militarIds, orderBy) {
  const out = [];
  let partialFailures = 0;
  for (let i = 0; i < militarIds.length; i += CHUNK_MILITAR_IDS) {
    const chunk = militarIds.slice(i, i + CHUNK_MILITAR_IDS);
    try {
      const rows = await fetchWithRetry(() => base44.asServiceRole.entities[entityName].filter({ militar_id: { $in: chunk } }, orderBy, 1000, 0), `${entityName}.chunk`);
      out.push(...(rows || []));
    } catch (_e) {
      partialFailures += 1;
    }
  }
  return { rows: out, partialFailures };
}

async function listarFeriasTagsPorFeriasIds(base44, feriasIds) {
  const out = [];
  const seen = new Set();
  let partialFailures = 0;
  let usedFallback = false;

  if (!Array.isArray(feriasIds) || feriasIds.length === 0) {
    return { rows: [], partialFailures: 0, usedFallback: false };
  }

  const idsNormalizados = Array.from(new Set(feriasIds.map(String).filter(Boolean)));

  for (let i = 0; i < idsNormalizados.length; i += CHUNK_FERIAS_IDS) {
    const chunk = idsNormalizados.slice(i, i + CHUNK_FERIAS_IDS);
    let chunkOk = false;
    try {
      const rows = await fetchWithRetry(
        () => base44.asServiceRole.entities.FeriasTag.filter(
          { ferias_id: { $in: chunk } },
          '-created_date',
          LIMIT_FERIAS_TAGS_PER_CHUNK,
          0,
        ),
        'feriasTag.in.chunk',
      );
      for (const r of (rows || [])) {
        if (!r?.id || seen.has(r.id)) continue;
        seen.add(r.id);
        out.push(r);
      }
      chunkOk = true;
    } catch (errIn) {
      console.warn('[getScopedFeriasBundle] feriasTag.$in chunk falhou — usando fallback por id', errIn?.message);
    }

    if (chunkOk) continue;

    usedFallback = true;
    for (let j = 0; j < chunk.length; j += FERIAS_TAGS_CONCURRENCY_FALLBACK) {
      const slice = chunk.slice(j, j + FERIAS_TAGS_CONCURRENCY_FALLBACK);
      const results = await Promise.allSettled(slice.map((feriasId) => fetchWithRetry(
        () => base44.asServiceRole.entities.FeriasTag.filter({ ferias_id: feriasId }, '-created_date', 1000, 0),
        `feriasTag.byId:${feriasId}`,
      )));
      for (const res of results) {
        if (res.status !== 'fulfilled') {
          partialFailures += 1;
          continue;
        }
        for (const r of (res.value || [])) {
          if (!r?.id || seen.has(r.id)) continue;
          seen.add(r.id);
          out.push(r);
        }
      }
    }
  }

  return { rows: out, partialFailures, usedFallback };
}

async function listarCatalogoTagsParaFeriasTags(base44, feriasTags) {
  if (!Array.isArray(feriasTags) || feriasTags.length === 0) return { rows: [], partialFailures: 0 };
  const tagIds = Array.from(new Set(feriasTags.map((v) => String(v?.tag_id || '')).filter(Boolean)));
  if (tagIds.length === 0) return { rows: [], partialFailures: 0 };

  const out = [];
  const seen = new Set();
  let partialFailures = 0;
  for (let i = 0; i < tagIds.length; i += CHUNK_FERIAS_IDS) {
    const chunk = tagIds.slice(i, i + CHUNK_FERIAS_IDS);
    try {
      const rows = await fetchWithRetry(
        () => base44.asServiceRole.entities.Tag.filter({ id: { $in: chunk } }, undefined, 1000, 0),
        'tag.catalogo.chunk',
      );
      for (const r of (rows || [])) {
        if (!r?.id || seen.has(r.id)) continue;
        seen.add(r.id);
        out.push(r);
      }
    } catch (_e) {
      partialFailures += 1;
    }
  }
  return { rows: out, partialFailures };
}

const CAMPOS_EVENTO_FERIAS = [
  'id', 'militar_id', 'ferias_id', 'tipo_registro', 'data_registro', 'data_inicio', 'created_date',
  'dias', 'dias_no_momento', 'dias_gozados', 'saldo_remanescente', 'periodo_aquisitivo_id', 'periodo_aquisitivo_ref',
  'referencia_id', 'numero_bg', 'data_bg', 'nota_para_bg', 'status',
  'dias_base_gozo', 'dias_extras_creditos', 'dias_totais_gozo', 'creditos_extra_resumo',
];

function projetarEventoFerias(registro, { incluirDetalhesAdministrativos = false } = {}) {
  if (!registro || typeof registro !== 'object') return registro;
  const out = {};
  for (const campo of CAMPOS_EVENTO_FERIAS) {
    if (campo in registro) out[campo] = registro[campo];
  }
  // A tela só precisa saber se existe texto vinculado; o conteúdo integral do
  // RegistroLivro não deve atravessar o bundle de Férias.
  out.tem_texto_publicacao = Boolean(String(registro?.texto_publicacao || '').trim());
  if (incluirDetalhesAdministrativos && 'observacoes' in registro) {
    out.observacoes = registro.observacoes;
  }
  return out;
}

function projetarEventosFerias(registros, options) {
  return (registros || []).map((registro) => projetarEventoFerias(registro, options));
}

const CAMPOS_PERIODO_PUBLICACOES_SUPORTE = [
  'id', 'militar_id', 'inicio_aquisitivo', 'fim_aquisitivo', 'ano_referencia',
];

function projetarPeriodoPublicacoes(periodo) {
  if (!periodo || typeof periodo !== 'object') return null;
  const out = {};
  for (const campo of CAMPOS_PERIODO_PUBLICACOES_SUPORTE) if (campo in periodo) out[campo] = periodo[campo];
  return out;
}

const CAMPOS_AJUSTE_SALDO_SUPORTE = [
  'id', 'militar_id', 'periodo_aquisitivo_id', 'periodo_aquisitivo_ref', 'ano_referencia',
  'tipo', 'dias', 'status', 'origem', 'motivo', 'created_date',
];
const CAMPOS_PUBLICACAO_DESCONTO = [
  'id', 'tipo', 'numero_bg', 'data_bg', 'nota_para_bg', 'publicacao_referencia_id', 'status',
];

function projetarPublicacaoDesconto(publicacao) {
  if (!publicacao || typeof publicacao !== 'object') return null;
  const out = {};
  for (const campo of CAMPOS_PUBLICACAO_DESCONTO) if (campo in publicacao) out[campo] = publicacao[campo];
  return out;
}

function calcularStatusPublicacaoDesconto(publicacao) {
  if (!publicacao) return 'Publicação não encontrada';
  if (publicacao.numero_bg && publicacao.data_bg) return 'Publicado';
  if (publicacao.nota_para_bg) return 'Aguardando Publicação';
  return 'Aguardando Nota';
}

async function enriquecerDescontosFerias(base44, descontos = []) {
  const publicacaoIds = Array.from(new Set((descontos || []).map((item) => String(item?.publicacao_id || '')).filter(Boolean)));
  if (publicacaoIds.length === 0) {
    return (descontos || []).map((desconto) => ({
      ...desconto,
      publicacao: null,
      publicacao_reversao: null,
      status_publicacao: desconto?.publicacao_id ? 'Publicação não encontrada' : '—',
    }));
  }

  const publicacoes = [];
  const reversoes = [];
  for (let i = 0; i < publicacaoIds.length; i += CHUNK_FERIAS_IDS) {
    const chunk = publicacaoIds.slice(i, i + CHUNK_FERIAS_IDS);
    const [originaisChunk, reversoesChunk] = await Promise.all([
      fetchWithRetry(
        () => base44.asServiceRole.entities.PublicacaoExOfficio.filter(
          { id: { $in: chunk } }, undefined, 1000, 0, CAMPOS_PUBLICACAO_DESCONTO,
        ),
        'publicacaoDesconto.originais',
      ),
      fetchWithRetry(
        () => base44.asServiceRole.entities.PublicacaoExOfficio.filter(
          { publicacao_referencia_id: { $in: chunk } }, undefined, 1000, 0, CAMPOS_PUBLICACAO_DESCONTO,
        ),
        'publicacaoDesconto.reversoes',
      ),
    ]);
    publicacoes.push(...(originaisChunk || []));
    reversoes.push(...(reversoesChunk || []));
  }

  const publicacoesPorId = new Map(publicacoes.filter((item) => item?.id).map((item) => [String(item.id), item]));
  const reversoesPorReferencia = new Map(
    reversoes
      .filter((item) => item?.tipo === 'Tornar sem Efeito' && item?.publicacao_referencia_id)
      .map((item) => [String(item.publicacao_referencia_id), item]),
  );

  return (descontos || []).map((desconto) => {
    const publicacaoId = String(desconto?.publicacao_id || '');
    const publicacao = publicacaoId ? publicacoesPorId.get(publicacaoId) || null : null;
    return {
      ...desconto,
      publicacao: projetarPublicacaoDesconto(publicacao),
      publicacao_reversao: projetarPublicacaoDesconto(publicacaoId ? reversoesPorReferencia.get(publicacaoId) || null : null),
      status_publicacao: publicacaoId ? calcularStatusPublicacaoDesconto(publicacao) : '—',
    };
  });
}

function projetarAjustesSaldo(registros) {
  return (registros || []).map((registro) => {
    const out = {};
    for (const campo of CAMPOS_AJUSTE_SALDO_SUPORTE) if (registro && campo in registro) out[campo] = registro[campo];
    return out;
  });
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const authUser = await base44.auth.me();
    if (!authUser) return Response.json({ error: 'Não autenticado.' }, { status: 401 });

    let payload = {};
    try { payload = await req.json(); } catch (_e) {}

    const authUserEmail = normalizeEmail(authUser.email);
    const effectiveEmailNorm = normalizeEmail(payload?.effectiveEmail);
    const includeDescontos = payload?.includeDescontos === true;
    const supportPurpose = String(payload?.supportPurpose || '').trim().toUpperCase();
    const supportFeriasId = String(payload?.feriasId || '').trim();
    const wantsImpersonation = Boolean(effectiveEmailNorm) && effectiveEmailNorm !== authUserEmail;

    const authPerms = await resolverPermissoes(base44, authUser.email);
    const authIsAdminByRole = String(authUser.role || '').toLowerCase() === 'admin';
    if (wantsImpersonation && !authIsAdminByRole) {
      return Response.json({ error: 'Ação não permitida: somente administradores da plataforma podem usar effectiveEmail.' }, { status: 403 });
    }

    const isImpersonating = wantsImpersonation && authIsAdminByRole;
    const targetEmail = isImpersonating ? effectiveEmailNorm : authUser.email;
    const targetPerms = isImpersonating ? await resolverPermissoes(base44, targetEmail) : authPerms;
    const targetIsRealAdmin = !isImpersonating && authIsAdminByRole;
    const targetHasGlobalScope = targetIsRealAdmin || targetPerms.hasGlobalScope;

    if (supportPurpose === 'PUBLICACOES') {
      if (!supportFeriasId) {
        return Response.json({ error: 'feriasId é obrigatório para suporte de Publicações.' }, { status: 400 });
      }
      const canSupportPublicacoes = targetIsRealAdmin || (
        targetPerms.modules?.controle_publicacoes === true
        && targetPerms.actions?.publicar_bg === true
      );
      if (!canSupportPublicacoes) {
        return Response.json({
          error: 'Acesso negado: suporte de Férias para Publicações exige Controle de Publicações e Publicar em BG.',
          requiredModule: 'controle_publicacoes',
          requiredPermission: 'publicar_bg',
        }, { status: 403 });
      }

      const [feriasAlvo] = await fetchWithRetry(
        () => base44.asServiceRole.entities.Ferias.filter({ id: supportFeriasId }, undefined, 1, 0),
        'ferias.publicacoesSupport',
      );
      if (!feriasAlvo?.id) {
        return Response.json({ error: 'Férias não encontrada.' }, { status: 404 });
      }

      if (!targetHasGlobalScope) {
        const militarIdsEscopo = await listarMilitarIdsDoEscopo(base44, targetPerms.acessos);
        const militarPermitido = Array.isArray(militarIdsEscopo)
          && militarIdsEscopo.map(String).includes(String(feriasAlvo.militar_id || ''));
        if (!militarPermitido) {
          return Response.json({ error: 'Acesso negado: férias fora do escopo organizacional.' }, { status: 403 });
        }
      }

      const [registrosAlvo, periodoAlvo] = await Promise.all([
        fetchWithRetry(
          () => base44.asServiceRole.entities.RegistroLivro.filter({ ferias_id: supportFeriasId }, 'data_registro', 1000, 0),
          'registroLivro.publicacoesSupport',
        ),
        feriasAlvo?.periodo_aquisitivo_id
          ? fetchWithRetry(
              () => base44.asServiceRole.entities.PeriodoAquisitivo.get(feriasAlvo.periodo_aquisitivo_id),
              'periodo.publicacoesSupport',
            ).catch(() => null)
          : Promise.resolve(null),
      ]);
      return Response.json({
        ferias: [feriasAlvo],
        periodosAquisitivos: periodoAlvo ? [projetarPeriodoPublicacoes(periodoAlvo)] : [],
        registrosLivro: projetarEventosFerias(registrosAlvo, { incluirDetalhesAdministrativos: true }),
        ajustesSaldoFerias: [],
        descontosFerias: [],
        feriasTags: [],
        tagsCatalogo: [],
        meta: {
          supportPurpose: 'PUBLICACOES',
          totalFerias: 1,
          totalRegistrosLivro: (registrosAlvo || []).length,
          hasGlobalScope: targetHasGlobalScope,
          partialFailures: 0,
          warnings: [],
        },
      });
    }

    const targetCanViewFerias = targetIsRealAdmin ? true : targetPerms.canViewFerias;
    const incluirDetalhesAdministrativosEventos = (!isImpersonating && authIsAdminByRole)
      || targetPerms.actions?.gerir_cadeia_ferias === true
      || targetPerms.actions?.recalcular_ferias === true;
    if (!targetCanViewFerias) {
      return Response.json({ error: 'Acesso negado: é necessária a permissão de visualizar férias.', requiredPermission: 'visualizar_ferias' }, { status: 403 });
    }
    if (targetHasGlobalScope) {
      const PAGINA_GLOBAL = 2000;
      const listarPaginado = async (fetchPage, label) => {
        const out = [];
        for (let skip = 0; ; skip += PAGINA_GLOBAL) {
          const rows = await fetchWithRetry(() => fetchPage(PAGINA_GLOBAL, skip), `${label}:${skip}`);
          out.push(...(rows || []));
          if (!rows || rows.length < PAGINA_GLOBAL) break;
        }
        return out;
      };
      const [ferias, registrosLivro, ajustesSaldoFerias, descontosFeriasRaw] = await Promise.all([
        listarPaginado((limit, skip) => base44.asServiceRole.entities.Ferias.filter({}, '-data_inicio', limit, skip), 'ferias.admin'),
        listarPaginado((limit, skip) => base44.asServiceRole.entities.RegistroLivro.filter({}, '-created_date', limit, skip), 'registroLivro.admin'),
        listarPaginado((limit, skip) => base44.asServiceRole.entities.AjusteSaldoFerias.filter({}, '-created_date', limit, skip), 'ajusteSaldoFerias.admin'),
        includeDescontos
          ? listarPaginado((limit, skip) => base44.asServiceRole.entities.DescontoFerias.filter({}, '-created_date', limit, skip), 'descontoFerias.admin')
          : Promise.resolve([]),
      ]);
      const descontosFerias = includeDescontos
        ? await enriquecerDescontosFerias(base44, descontosFeriasRaw || [])
        : [];

      const feriasIdsAdmin = (ferias || []).map((f) => String(f?.id || '')).filter(Boolean);
      const feriasTagsResultAdmin = await listarFeriasTagsPorFeriasIds(base44, feriasIdsAdmin);
      const tagsCatalogoAdmin = await listarCatalogoTagsParaFeriasTags(base44, feriasTagsResultAdmin.rows);

      const warningsAdmin = [];
      if (feriasTagsResultAdmin.partialFailures > 0) warningsAdmin.push('FERIAS_TAGS_PARTIAL_FAILURES');
      if (feriasTagsResultAdmin.usedFallback) warningsAdmin.push('FERIAS_TAGS_FALLBACK');
      if (tagsCatalogoAdmin.partialFailures > 0) warningsAdmin.push('TAGS_CATALOGO_PARTIAL_FAILURES');

      return Response.json({
        ferias: ferias || [],
        periodosAquisitivos: [],
        registrosLivro: projetarEventosFerias(registrosLivro, { incluirDetalhesAdministrativos: incluirDetalhesAdministrativosEventos }),
        ajustesSaldoFerias: projetarAjustesSaldo(ajustesSaldoFerias),
        descontosFerias,
        feriasTags: feriasTagsResultAdmin.rows,
        tagsCatalogo: tagsCatalogoAdmin.rows,
        meta: {
          totalMilitaresEscopo: null,
          totalFerias: (ferias || []).length,
          totalRegistrosLivro: (registrosLivro || []).length,
          totalFeriasTags: feriasTagsResultAdmin.rows.length,
          totalTagsCatalogo: tagsCatalogoAdmin.rows.length,
          hasMore: false,
          partialFailures: 0,
          feriasTagsPartialFailures: feriasTagsResultAdmin.partialFailures,
          feriasTagsUsedFallback: feriasTagsResultAdmin.usedFallback,
          warnings: warningsAdmin,
          targetIsAdmin: true,
          hasGlobalScope: true,
        },
      });
    }

    const militarIds = await listarMilitarIdsDoEscopo(base44, targetPerms.acessos);
    if (!militarIds || militarIds.length === 0) {
      return Response.json({
        ferias: [],
        periodosAquisitivos: [],
        registrosLivro: [],
        ajustesSaldoFerias: [],
        descontosFerias: [],
        feriasTags: [],
        tagsCatalogo: [],
        meta: {
          totalMilitaresEscopo: 0,
          totalFerias: 0,
          totalRegistrosLivro: 0,
          totalFeriasTags: 0,
          totalTagsCatalogo: 0,
          hasMore: false,
          partialFailures: 0,
          feriasTagsPartialFailures: 0,
          feriasTagsUsedFallback: false,
          warnings: ['SEM_ESCOPO'],
          targetIsAdmin: false,
          hasGlobalScope: false,
        },
      });
    }

    const [feriasResult, registrosResult, ajustesResult, descontosResult] = await Promise.all([
      listarPorEscopoIds(base44, 'Ferias', militarIds, '-data_inicio'),
      listarPorEscopoIds(base44, 'RegistroLivro', militarIds, undefined),
      listarPorEscopoIds(base44, 'AjusteSaldoFerias', militarIds, '-created_date'),
      includeDescontos
        ? listarPorEscopoIds(base44, 'DescontoFerias', militarIds, '-created_date')
        : Promise.resolve({ rows: [], partialFailures: 0 }),
    ]);
    const descontosFerias = includeDescontos
      ? await enriquecerDescontosFerias(base44, descontosResult.rows)
      : [];

    const feriasIdsEscopo = feriasResult.rows.map((f) => String(f?.id || '')).filter(Boolean);
    const feriasTagsResult = await listarFeriasTagsPorFeriasIds(base44, feriasIdsEscopo);
    const tagsCatalogoResult = await listarCatalogoTagsParaFeriasTags(base44, feriasTagsResult.rows);

    const partialFailures = feriasResult.partialFailures + registrosResult.partialFailures + ajustesResult.partialFailures + descontosResult.partialFailures;
    const warnings = [];
    if (partialFailures > 0) warnings.push('PARTIAL_FAILURES');
    if (feriasTagsResult.partialFailures > 0) warnings.push('FERIAS_TAGS_PARTIAL_FAILURES');
    if (feriasTagsResult.usedFallback) warnings.push('FERIAS_TAGS_FALLBACK');
    if (tagsCatalogoResult.partialFailures > 0) warnings.push('TAGS_CATALOGO_PARTIAL_FAILURES');

    return Response.json({
      ferias: feriasResult.rows,
      periodosAquisitivos: [],
      registrosLivro: projetarEventosFerias(registrosResult.rows, { incluirDetalhesAdministrativos: incluirDetalhesAdministrativosEventos }),
      ajustesSaldoFerias: projetarAjustesSaldo(ajustesResult.rows),
      descontosFerias,
      feriasTags: feriasTagsResult.rows,
      tagsCatalogo: tagsCatalogoResult.rows,
      meta: {
        totalMilitaresEscopo: militarIds.length,
        totalFerias: feriasResult.rows.length,
        totalRegistrosLivro: registrosResult.rows.length,
        totalFeriasTags: feriasTagsResult.rows.length,
        totalTagsCatalogo: tagsCatalogoResult.rows.length,
        hasMore: false,
        partialFailures,
        feriasTagsPartialFailures: feriasTagsResult.partialFailures,
        feriasTagsUsedFallback: feriasTagsResult.usedFallback,
        warnings,
        targetIsAdmin: false,
      },
    });
  } catch (error) {
    const status = error?.response?.status || error?.status || 500;
    return Response.json({ error: error?.message || 'Erro ao carregar bundle de férias.', meta: { status } }, { status });
  }
});