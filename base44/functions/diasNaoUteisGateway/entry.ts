import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

// =====================================================================
// diasNaoUteisGateway — manutenção do calendário de dias não úteis
// ---------------------------------------------------------------------
// A entidade DiaNaoUtil tem RLS fechada. Este gateway valida a sessão e
// a permissão de configurações (gerir_configuracoes) antes de usar o
// service role.
//
// Ações:
//   listar  → dias lançados
//   criar   → lança um dia não útil
//   excluir → remove o lançamento
// =====================================================================

const TIPOS = ['Ponto Facultativo', 'Feriado Municipal', 'Feriado Estadual', 'Recesso'];

async function resolverAutorizacao(base44, effectiveEmail) {
  const resposta = await base44.functions.invoke('getUserPermissions', effectiveEmail ? { effectiveEmail } : {});
  return resposta?.data ?? resposta ?? {};
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const authUser = await base44.auth
      .me()
      .catch((e) => ([401, 400].includes(e?.status ?? e?.response?.status) ? null : Promise.reject(e)));
    if (!authUser) return Response.json({ error: 'Não autenticado.' }, { status: 401 });

    const payload = await req.json().catch(() => ({}));
    const action = String(payload?.action || '').trim();
    const data = payload?.data && typeof payload.data === 'object' ? payload.data : {};
    const id = payload?.id ? String(payload.id) : null;

    const authz = await resolverAutorizacao(base44, payload?.effectiveEmail).catch(() => ({}));
    const podeGerir = authz?.isAdmin === true || authz?.actions?.['gerir_configuracoes'] === true;
    if (!podeGerir) {
      return Response.json({ error: 'Acesso negado: sem permissão para gerir as configurações.' }, { status: 403 });
    }

    const Dias = base44.asServiceRole.entities.DiaNaoUtil;

    switch (action) {
      case 'listar': {
        const registros = await Dias.list('-data', 2000);
        return Response.json({ ok: true, dias: registros || [] });
      }

      case 'criar': {
        const dia = String(data.data || '').slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) {
          return Response.json({ error: 'Informe uma data válida.' }, { status: 400 });
        }
        const tipo = TIPOS.includes(String(data.tipo)) ? String(data.tipo) : 'Ponto Facultativo';
        const existentes = await Dias.filter({ data: dia }, undefined, 1, 0);
        if (existentes.length) {
          return Response.json({ error: 'Esta data já está lançada.' }, { status: 409 });
        }
        const registro = await Dias.create({
          data: dia,
          tipo,
          descricao: String(data.descricao || '').slice(0, 300),
          uf: 'MS',
          ativo: true,
        });
        return Response.json({ ok: true, dia: registro });
      }

      case 'excluir': {
        if (!id) return Response.json({ error: 'Informe o dia a excluir.' }, { status: 400 });
        await Dias.delete(id);
        return Response.json({ ok: true });
      }

      default:
        return Response.json({ error: 'Ação não suportada.' }, { status: 400 });
    }
  } catch (error: any) {
    return Response.json({ error: error?.message || 'Erro ao processar os dias não úteis.' }, { status: 500 });
  }
}