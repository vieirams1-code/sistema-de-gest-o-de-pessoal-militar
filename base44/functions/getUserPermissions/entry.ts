import { createClientFromRequest } from 'npm:@base44/sdk@0.8.39';
import { CANONICAL_PERMISSION_KEYS, PERMISSION_MODULES, PROFILE_MATRIX_VERSION } from './permissionManifest.ts';

// =====================================================================
// Constantes
// =====================================================================
const RETRY_MAX_ATTEMPTS = 3;
const RETRY_BASE_DELAY_MS = 450;
const RETRY_STATUS = new Set([408, 429, 500, 502, 503, 504]);

// Campos selecionados em UsuarioAcesso (reduz payload)
const CAMPOS_USUARIO_ACESSO = [
    'id',
    'user_email',
    'ativo',
    'tipo_acesso',
    'grupamento_id',
    'grupamento_nome',
    'subgrupamento_id',
    'subgrupamento_nome',
    'militar_id',
    'perfil_id',
];

// =====================================================================
// Helper: Retry com backoff exponencial + jitter
// =====================================================================
async function fetchWithRetry(queryFn, label = 'query') {
    let lastError;
    for (let attempt = 1; attempt <= RETRY_MAX_ATTEMPTS; attempt++) {
        try {
            const result = await queryFn();
            if (attempt > 1) {
                console.info(`[getUserPermissions] step=${label} attempt=${attempt} status=ok (after retry)`);
            }
            return result;
        } catch (error) {
            lastError = error;
            const status = error?.response?.status || error?.status || 0;
            const isRetryable = RETRY_STATUS.has(status);
            console.warn(
                `[getUserPermissions] step=${label} attempt=${attempt}/${RETRY_MAX_ATTEMPTS} status=${status || 'N/A'} retryable=${isRetryable}`
            );

            if (!isRetryable || attempt === RETRY_MAX_ATTEMPTS) break;

            const exp = RETRY_BASE_DELAY_MS * Math.pow(2, attempt - 1);
            const jitter = Math.floor(Math.random() * 200);
            const waitMs = exp + jitter;
            console.info(`[getUserPermissions] step=${label} backoff=${waitMs}ms`);
            await new Promise((res) => setTimeout(res, waitMs));
        }
    }
    throw lastError;
}

// =====================================================================
// Utilitários
// =====================================================================
const normalizeTipo = (t) => String(t || '').trim().toLowerCase();
const normalizeEmail = (e) => String(e || '').trim().toLowerCase();

function getErrorStatus(error) {
    return error?.response?.status || error?.status || 500;
}

function getErrorCode(error) {
    return error?.response?.data?.code || error?.data?.code || error?.code || null;
}

function sanitizeAuthError(error) {
    return {
        message: error?.message || 'Falha ao carregar usuário autenticado',
        status: getErrorStatus(error),
        code: getErrorCode(error),
    };
}


// Extrai a matriz de permissões serializada no campo `descricao` de um
// PerfilPermissao, no formato:
//   [SGP_PERMISSIONS_MATRIX]{...JSON...}[/SGP_PERMISSIONS_MATRIX]
// Retorna um objeto plano com chaves acesso_* / perm_* booleanas, ou {} se ausente.
const PROFILE_VERSION_START = '[SGP_PERMISSIONS_VERSION]';
const PROFILE_VERSION_END = '[/SGP_PERMISSIONS_VERSION]';
const CANONICAL_PERMISSION_KEY_SET = new Set(CANONICAL_PERMISSION_KEYS as readonly string[]);
const KNOWN_LEGACY_PERMISSION_KEYS = new Set([
    'acesso_campanhas',
    'perm_visualizar_campanhas',
    'perm_gerir_campanhas',
    'perm_gerir_respostas',
    'perm_excluir_atestados',
    'perm_gerir_fluxo_dom_pedro_ii',
    'acesso_rotinas_administrativas',
    'perm_visualizar_rotinas_administrativas',
    'perm_gerir_rotinas_administrativas',
    'perm_executar_rotinas_administrativas',
    'perm_visualizar_rotinas_globais_administrativas',
    'perm_gerir_contratos_designacao',
]);

function extrairVersaoMatrizPermissoes(descricao) {
    if (typeof descricao !== 'string' || !descricao) return '';
    const start = descricao.indexOf(PROFILE_VERSION_START);
    const end = descricao.indexOf(PROFILE_VERSION_END);
    if (start === -1 || end === -1 || end <= start) return '';
    return descricao.slice(start + PROFILE_VERSION_START.length, end).trim();
}

function diagnosticarMatrizPerfil(perfil) {
    const matriz = obterMatrizPerfil(perfil);
    const keys = Object.keys(matriz || {}).filter((key) => key.startsWith('acesso_') || key.startsWith('perm_'));
    const unknownKeys = keys.filter((key) => !CANONICAL_PERMISSION_KEY_SET.has(key) && !KNOWN_LEGACY_PERMISSION_KEYS.has(key));
    const legacyKeys = keys.filter((key) => KNOWN_LEGACY_PERMISSION_KEYS.has(key));
    const version = String(perfil?.versao_matriz_permissoes || '').trim()
        || extrairVersaoMatrizPermissoes(perfil?.descricao)
        || 'LEGADO_SEM_VERSAO';
    return {
        perfilId: perfil?.id || '',
        perfilNome: perfil?.nome_perfil || '',
        version,
        currentVersion: PROFILE_MATRIX_VERSION,
        isCurrentVersion: version === PROFILE_MATRIX_VERSION,
        legacyKeys,
        unknownKeys,
    };
}

function extrairMatrizPermissoes(descricao) {
    if (typeof descricao !== 'string' || !descricao) return {};
    const start = descricao.indexOf('[SGP_PERMISSIONS_MATRIX]');
    const end = descricao.indexOf('[/SGP_PERMISSIONS_MATRIX]');
    if (start === -1 || end === -1 || end <= start) return {};
    const jsonStr = descricao.slice(start + '[SGP_PERMISSIONS_MATRIX]'.length, end).trim();
    if (!jsonStr) return {};
    try {
        const parsed = JSON.parse(jsonStr);
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_e) {
        return {};
    }
}

function obterMatrizPerfil(perfil) {
    const estruturada = perfil?.matriz_permissoes;
    if (estruturada && typeof estruturada === 'object' && !Array.isArray(estruturada)) {
        const hasCanonicalKey = Object.keys(estruturada).some((key) => CANONICAL_PERMISSION_KEY_SET.has(key));
        if (hasCanonicalKey) return estruturada;
    }
    return extrairMatrizPermissoes(perfil?.descricao);
}

// Consolida modules e actions EXCLUSIVAMENTE a partir dos perfis ativos.
// Estratégia: prefixos "acesso_" => modules, "perm_" => actions.
//
// REGRA CANÔNICA DE AUTORIZAÇÃO FUNCIONAL:
//   - UsuarioAcesso define identidade, vínculo e ESCOPO organizacional.
//   - PerfilPermissao define módulos e ações autorizados.
//   - Campos legado acesso_*/perm_* existentes em UsuarioAcesso NÃO participam
//     mais da autorização. Eles podem conter snapshots antigos e divergentes.
//   - Se houver necessidade de exceção individual, ela deve ser representada
//     por um perfil personalizado explicitamente vinculado ao usuário.
//
// Para PerfilPermissao, a fonte primária é `matriz_permissoes` estruturada.
// O bloco serializado em `descricao` permanece somente como fallback legado
// durante a migração controlada.
const LEGACY_EXPANSIONS = Object.freeze({
    acesso_campanhas: ['acesso_campanhas_ferias', 'acesso_campanhas_gerais'],
    perm_visualizar_campanhas: ['perm_visualizar_campanhas_ferias', 'perm_visualizar_campanhas_gerais'],
    perm_gerir_campanhas: [
        'perm_visualizar_campanhas_ferias', 'perm_criar_campanhas_ferias', 'perm_admin_campanhas_ferias',
        'perm_editar_campanhas_ferias', 'perm_excluir_campanhas_ferias', 'perm_visualizar_planos_ferias',
        'perm_criar_planos_ferias', 'perm_editar_planos_ferias', 'perm_excluir_planos_ferias',
        'perm_visualizar_campanhas_gerais', 'perm_criar_campanhas', 'perm_admin_campanhas',
        'perm_editar_campanhas', 'perm_excluir_campanhas', 'perm_enviar_lembretes_campanhas',
    ],
    perm_gerir_respostas: [
        'perm_visualizar_respostas_ferias', 'perm_aprovar_ferias', 'perm_gerar_ferias_campanhas',
        'perm_atribuir_permissoes_ferias', 'perm_visualizar_respostas_campanhas',
        'perm_exportar_respostas_campanhas', 'perm_baixar_anexos_respostas_campanhas',
        'perm_visualizar_solicitacoes_cadastrais', 'perm_decidir_solicitacoes_cadastrais',
        'perm_aprovar_respostas_campanhas', 'perm_atribuir_permissoes_campanhas',
    ],
    perm_excluir_atestados: ['perm_excluir_atestado'],
    perm_gerir_fluxo_dom_pedro_ii: ['perm_gerir_dom_pedro_ii'],
});

const PARENT_BY_ACTION = new Map(
    (PERMISSION_MODULES || []).flatMap((module) => (module.actions || []).map((action) => [action, module.key]))
);

function canonicalizarFontePerfil(perfil) {
    const matriz = obterMatrizPerfil(perfil);
    const fonte = Object.keys(matriz).length > 0 ? matriz : (perfil || {});
    const canonical = {};

    for (const key of CANONICAL_PERMISSION_KEYS) {
        if (typeof fonte?.[key] === 'boolean') canonical[key] = fonte[key];
        else canonical[key] = false;
    }

    for (const [legacyKey, targets] of Object.entries(LEGACY_EXPANSIONS)) {
        if (fonte?.[legacyKey] !== true) continue;
        for (const target of targets) {
            if (CANONICAL_PERMISSION_KEY_SET.has(target)) canonical[target] = true;
        }
    }

    for (const [actionKey, moduleKey] of PARENT_BY_ACTION.entries()) {
        if (canonical[actionKey] === true) canonical[moduleKey] = true;
    }

    return canonical;
}

function consolidarModulesActions(perfis) {
    const modules = {};
    const actions = {};

    (perfis || []).forEach((perfil) => {
        if (!perfil) return;
        const canonical = canonicalizarFontePerfil(perfil);
        for (const [key, val] of Object.entries(canonical)) {
            if (key.startsWith('acesso_')) {
                const moduleKey = key.replace(/^acesso_/, '');
                modules[moduleKey] = modules[moduleKey] === true || val === true;
            } else if (key.startsWith('perm_')) {
                const actionKey = key.replace(/^perm_/, '');
                actions[actionKey] = actions[actionKey] === true || val === true;
            }
        }
    });

    return { modules, actions };
}

function descreverScope(acessos, isAdmin) {
    if (isAdmin) {
        return { tipo: 'admin', estruturaIds: [], militarId: null, reason: null };
    }
    if (!acessos || acessos.length === 0) {
        return { tipo: 'vazio', estruturaIds: [], militarId: null, reason: 'SEM_ACESSO_CONFIGURADO' };
    }

    // Usuário com tipo_acesso='admin' possui escopo organizacional global,
    // mesmo sem ser admin da plataforma (role !== 'admin'). Sem este tratamento,
    // o escopo caía em 'TIPO_ACESSO_DESCONHECIDO' e o frontend interpretava
    // modoAcesso='vazio', negando acesso a todos os registros.
    const admins = acessos.filter((a) => normalizeTipo(a.tipo_acesso) === 'admin');
    if (admins.length > 0) {
        return { tipo: 'admin', estruturaIds: [], militarId: null, reason: null };
    }

    const setores = acessos.filter((a) => normalizeTipo(a.tipo_acesso) === 'setor' && a.grupamento_id);
    const subsetores = acessos.filter((a) => normalizeTipo(a.tipo_acesso) === 'subsetor' && a.subgrupamento_id);
    const unidades = acessos.filter((a) => normalizeTipo(a.tipo_acesso) === 'unidade' && a.subgrupamento_id);
    const proprios = acessos.filter((a) => normalizeTipo(a.tipo_acesso) === 'proprio');

    if (setores.length > 0) {
        return {
            tipo: 'setor',
            estruturaIds: [...new Set(setores.map((s) => s.grupamento_id).filter(Boolean))],
            militarId: null,
            reason: null,
        };
    }
    if (subsetores.length > 0) {
        return {
            tipo: 'subsetor',
            estruturaIds: [...new Set(subsetores.map((s) => s.subgrupamento_id).filter(Boolean))],
            militarId: null,
            reason: null,
        };
    }
    if (unidades.length > 0) {
        return {
            tipo: 'unidade',
            estruturaIds: [...new Set(unidades.map((u) => u.subgrupamento_id).filter(Boolean))],
            militarId: null,
            reason: null,
        };
    }
    if (proprios.length > 0) {
        const militarId = proprios.map((p) => p.militar_id).find(Boolean) || null;
        return {
            tipo: 'proprio',
            estruturaIds: [],
            militarId,
            reason: militarId ? null : 'PROPRIO_SEM_MILITAR_ID',
        };
    }

    return { tipo: 'vazio', estruturaIds: [], militarId: null, reason: 'TIPO_ACESSO_DESCONHECIDO' };
}

function sanitizarScopeMilitarIds(raw) {
    if (!Array.isArray(raw)) return null;
    return [...new Set(raw.map((id) => String(id || '').trim()).filter(Boolean))].slice(0, 500);
}

async function resolverScopeCheckMilitares(base44, requestedIds, acessos, hasGlobalScope) {
    if (requestedIds === null) return null;
    if (requestedIds.length === 0) {
        return { requestedIds: [], allowedIds: [], deniedIds: [], allAllowed: true };
    }
    if (hasGlobalScope) {
        return { requestedIds, allowedIds: requestedIds, deniedIds: [], allAllowed: true };
    }

    const militares = await fetchWithRetry(
        () => base44.asServiceRole.entities.Militar.filter(
            { id: { $in: requestedIds } },
            undefined,
            requestedIds.length,
            0,
            ['id', 'estrutura_id', 'subgrupamento_id', 'grupamento_id', 'grupamento_raiz_id'],
        ),
        'militar.scope_check',
    );
    const militarPorId = new Map((militares || []).map((m) => [String(m?.id || ''), m]));

    const setorIds = new Set((acessos || [])
        .filter((a) => normalizeTipo(a?.tipo_acesso) === 'setor' && a?.grupamento_id)
        .map((a) => String(a.grupamento_id)));
    const subsetorIds = new Set((acessos || [])
        .filter((a) => normalizeTipo(a?.tipo_acesso) === 'subsetor' && a?.subgrupamento_id)
        .map((a) => String(a.subgrupamento_id)));
    const unidadeIds = new Set((acessos || [])
        .filter((a) => normalizeTipo(a?.tipo_acesso) === 'unidade' && a?.subgrupamento_id)
        .map((a) => String(a.subgrupamento_id)));
    const proprioIds = new Set((acessos || [])
        .filter((a) => normalizeTipo(a?.tipo_acesso) === 'proprio' && a?.militar_id)
        .map((a) => String(a.militar_id)));

    const subsetorComFilhos = new Set(subsetorIds);
    if (subsetorIds.size > 0) {
        const filhos = await fetchWithRetry(
            () => base44.asServiceRole.entities.Subgrupamento.filter(
                { parent_id: { $in: [...subsetorIds] } },
                undefined,
                1000,
                0,
                ['id'],
            ),
            'subgrupamento.scope_check_filhos',
        );
        (filhos || []).forEach((filho) => filho?.id && subsetorComFilhos.add(String(filho.id)));
    }

    const allowed = new Set();
    for (const id of requestedIds) {
        if (proprioIds.has(id)) {
            allowed.add(id);
            continue;
        }
        const militar = militarPorId.get(id);
        if (!militar) continue;
        const estruturaId = String(militar?.estrutura_id || '');
        const subgrupamentoId = String(militar?.subgrupamento_id || '');
        const grupamentoId = String(militar?.grupamento_id || '');
        const grupamentoRaizId = String(militar?.grupamento_raiz_id || '');

        const setorPermitido = [...setorIds].some((setorId) =>
            [estruturaId, grupamentoId, grupamentoRaizId].includes(setorId));
        const subsetorPermitido = [estruturaId, subgrupamentoId].some((value) => subsetorComFilhos.has(value));
        const unidadePermitida = [estruturaId, subgrupamentoId].some((value) => unidadeIds.has(value));
        if (setorPermitido || subsetorPermitido || unidadePermitida) allowed.add(id);
    }

    const allowedIds = requestedIds.filter((id) => allowed.has(id));
    const deniedIds = requestedIds.filter((id) => !allowed.has(id));
    return { requestedIds, allowedIds, deniedIds, allAllowed: deniedIds.length === 0 };
}

// =====================================================================
// Handler
// =====================================================================
//
// Suporte a "effectiveEmail" (modo usuário efetivo / impersonação para
// suporte e testes administrativos).
//
// IMPORTANTE: a barra "Você está agindo como..." do preview do Base44 é uma
// camada externa e NÃO altera o retorno de base44.auth.me(). Para permitir
// que um administrador real valide o sistema sob a perspectiva de outro
// usuário, esta função aceita opcionalmente um campo effectiveEmail no
// payload. A validação real (somente admins reais podem usar effectiveEmail)
// ocorre obrigatoriamente aqui no backend; o frontend usa apenas como ponte.
// =====================================================================
Deno.serve(async (req) => {
    try {
        const base44 = createClientFromRequest(req);

        let authUser = null;
        try {
            authUser = await base44.auth.me();
        } catch (authError) {
            const sanitized = sanitizeAuthError(authError);
            console.error('[getUserPermissions] falha ao carregar usuário autenticado:', sanitized);
            return Response.json(
                {
                    error: sanitized.message,
                    errorStage: 'AUTH_USER',
                    authError: sanitized,
                    acessos: [],
                    perfis: {},
                    modules: {},
                    actions: {},
                    scope: { tipo: 'erro', estruturaIds: [], militarId: null, reason: 'AUTH_USER_ERROR' },
                    accessMode: 'restricted',
                    permissionsResolvedAs: 'profiles',
                    isImpersonating: false,
                },
                { status: sanitized.status || 401 }
            );
        }
        if (!authUser) {
            return Response.json({
                error: 'Não autenticado',
                errorStage: 'AUTH_USER',
                authError: { message: 'Não autenticado', status: 401, code: null },
            }, { status: 401 });
        }

        // Lê payload opcional
        let payload = {};
        try {
            payload = await req.json();
        } catch (_e) {
            payload = {};
        }

        const effectiveEmailRaw = payload?.effectiveEmail;
        const scopeMilitarIds = sanitizarScopeMilitarIds(payload?.scopeMilitarIds);
        const authUserEmail = normalizeEmail(authUser.email);
        const effectiveEmailNorm = normalizeEmail(effectiveEmailRaw);
        const wantsImpersonation = Boolean(effectiveEmailNorm) && effectiveEmailNorm !== authUserEmail;

        // ----- Buscar UsuarioAcesso do usuário autenticado real (sempre, para validar admin) -----
        const acessosAuth = await fetchWithRetry(
            () =>
                base44.asServiceRole.entities.UsuarioAcesso.filter(
                    { user_email: authUser.email, ativo: true },
                    undefined,
                    100,
                    0,
                    CAMPOS_USUARIO_ACESSO
                ),
            'usuarioAcesso.list.auth'
        );

        const authIsAdminByRole = String(authUser.role || '').toLowerCase() === 'admin';
        const authHasGlobalScope = (acessosAuth || []).some(
            (a) => normalizeTipo(a.tipo_acesso) === 'admin'
        );
        // Somente o papel administrativo REAL da plataforma concede poderes
        // absolutos (inclusive impersonação). `tipo_acesso: admin` representa
        // escopo organizacional global, não bypass de permissões.
        const authIsAdmin = authIsAdminByRole;

        // ----- Validação de impersonação -----
        if (wantsImpersonation && !authIsAdmin) {
            console.warn('[getUserPermissions] tentativa de impersonação por não-admin', {
                authUserEmail,
                effectiveEmailNorm,
            });
            return Response.json(
                { error: 'Ação não permitida: somente administradores podem usar effectiveEmail.' },
                { status: 403 }
            );
        }

        // ----- Decide email-alvo para resolução de permissões -----
        const isImpersonating = wantsImpersonation && authIsAdmin;
        const targetEmail = isImpersonating ? effectiveEmailNorm : authUser.email;

        // ----- Busca UsuarioAcesso do email-alvo -----
        // Se não estiver impersonando, reaproveita os acessos já buscados.
        const acessos = isImpersonating
            ? await fetchWithRetry(
                () =>
                    base44.asServiceRole.entities.UsuarioAcesso.filter(
                        { user_email: targetEmail, ativo: true },
                        undefined,
                        100,
                        0,
                        CAMPOS_USUARIO_ACESSO
                    ),
                'usuarioAcesso.list.target'
            )
            : (acessosAuth || []);

        // 2. Coletar perfil_ids únicos
        const perfilIds = Array.from(
            new Set((acessos || []).map((a) => a?.perfil_id).filter(Boolean))
        );

        // 3. Buscar perfis em UMA chamada
        let perfis = [];
        if (perfilIds.length > 0) {
            perfis = await fetchWithRetry(
                () =>
                    base44.asServiceRole.entities.PerfilPermissao.filter({
                        id: { $in: perfilIds },
                        ativo: true,
                    }),
                'perfilPermissao.in'
            );
        }

        // 4. Mapa de perfis e flags admin DO USUÁRIO EFETIVO
        const perfisMap = {};
        (perfis || []).forEach((p) => {
            if (p?.id) perfisMap[p.id] = p;
        });

        // SEGURANÇA: separar privilégio absoluto de escopo organizacional.
        // - role Base44 "admin": administração real do sistema, com bypass.
        // - UsuarioAcesso.tipo_acesso "admin": acesso GLOBAL aos registros,
        //   porém módulos/ações continuam limitados pelo perfil atribuído.
        // Quando há impersonação, não inferimos a role Base44 do usuário-alvo;
        // portanto ele nunca herda o privilégio do administrador autenticado.
        const isAdminByRole = isImpersonating
            ? false
            : (String(authUser.role || '').toLowerCase() === 'admin');
        const isAdminByAccess = (acessos || []).some(
            (a) => normalizeTipo(a.tipo_acesso) === 'admin'
        );
        const isAdmin = isAdminByRole;
        const hasGlobalScope = isAdminByRole || isAdminByAccess;

        // 5. modules/actions: autorização funcional vem SOMENTE do perfil.
        // UsuarioAcesso participa apenas da resolução do escopo organizacional.
        const { modules, actions } = consolidarModulesActions(perfis);

        // 6. scope estável. Escopo global não equivale a permissão total.
        const scope = descreverScope(acessos || [], hasGlobalScope);
        const scopeCheck = await resolverScopeCheckMilitares(
            base44,
            scopeMilitarIds,
            acessos || [],
            hasGlobalScope,
        );

        // 7. accessMode descreve ESCOPO; permissionsResolvedAs descreve a
        // origem da autorização funcional.
        const accessMode = hasGlobalScope ? 'admin' : 'restricted';
        const permissionsResolvedAs = isAdmin ? 'admin' : 'profiles';

        // 8. Montar user representando o usuário efetivo
        const userOut = isImpersonating
            ? {
                id: null,
                email: targetEmail,
                full_name: null,
                role: null,
            }
            : {
                id: authUser.id,
                email: authUser.email,
                full_name: authUser.full_name,
                role: authUser.role,
            };

        // Permissão exclusiva de correção de publicações: flag no registro User.
        // Nunca é herdada por impersonação nem por perfil administrativo.
        let podeCorrigirPublicacoes = false;
        if (!isImpersonating) {
            const usuariosFlag = await fetchWithRetry(
                () => base44.asServiceRole.entities.User.filter(
                    { email: authUser.email },
                    undefined,
                    1,
                    0,
                    ['email', 'pode_corrigir_publicacoes'],
                ),
                'user.correcao_flag',
            ).catch(() => []);
            podeCorrigirPublicacoes = usuariosFlag?.[0]?.pode_corrigir_publicacoes === true;
        }

        const profileMatrixDiagnostics = (perfis || []).map(diagnosticarMatrizPerfil);
        const profileMatrixWarnings = profileMatrixDiagnostics.filter((item) =>
            !item.isCurrentVersion || item.legacyKeys.length > 0 || item.unknownKeys.length > 0
        );
        if (profileMatrixWarnings.length > 0) {
            console.warn('[getUserPermissions] perfis com matriz legada/desconhecida', profileMatrixWarnings);
        }

        return Response.json({
            authUserEmail: authUser.email,
            effectiveUserEmail: isImpersonating ? targetEmail : authUser.email,
            isImpersonating,
            user: userOut,
            isAdminByRole,
            isAdminByAccess,
            isAdmin,
            hasGlobalScope,
            accessMode,
            permissionsResolvedAs,
            podeCorrigirPublicacoes,
            acessos: acessos || [],
            perfis: perfisMap,
            scope,
            scopeCheck,
            modules,
            actions,
            meta: {
                total_acessos: (acessos || []).length,
                total_perfis: (perfis || []).length,
                schemaStrategy: 'dynamic_prefix_acesso_perm',
                generatedAt: new Date().toISOString(),
                impersonationRequested: wantsImpersonation,
                authIsAdmin,
                authHasGlobalScope,
                profileMatrixVersion: PROFILE_MATRIX_VERSION,
                profileMatrixDiagnostics,
                profileMatrixWarnings,
            },
        });
    } catch (error) {
        const status = getErrorStatus(error);
        console.error('[getUserPermissions] erro fatal:', {
            message: error?.message,
            status,
        });
        return Response.json(
            {
                error: error?.message || 'Erro interno ao buscar permissões',
                errorStage: status === 401 || status === 403 ? 'AUTH_USER' : 'PERMISSIONS',
                authError: status === 401 || status === 403 ? sanitizeAuthError(error) : null,
                acessos: [],
                perfis: {},
                modules: {},
                actions: {},
                scope: { tipo: 'erro', estruturaIds: [], militarId: null, reason: 'INTERNAL_ERROR' },
                accessMode: 'restricted',
                permissionsResolvedAs: 'profiles',
                isImpersonating: false,
            },
            { status }
        );
    }
});