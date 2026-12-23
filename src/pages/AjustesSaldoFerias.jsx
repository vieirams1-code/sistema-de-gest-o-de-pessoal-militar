import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Ban,
  CalendarDays,
  Check,
  ChevronsUpDown,
  Lock,
  MinusCircle,
  PlusCircle,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { createPageUrl } from '@/utils';
import { useCurrentUser } from '@/components/auth/useCurrentUser';
import AccessDenied from '@/components/auth/AccessDenied';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { criarAjusteSaldoFerias } from '@/services/criarAjusteSaldoFeriasClient';
import { cancelarAjusteSaldoFerias } from '@/services/cancelarAjusteSaldoFeriasClient';
import { getEffectiveEmail } from '@/services/getScopedMilitaresClient';
import { fetchScopedPeriodosAquisitivosBundle } from '@/services/getScopedPeriodosAquisitivosBundleClient';
import {
  STATUS_AJUSTE_SALDO_FERIAS,
  TIPOS_AJUSTE_SALDO_FERIAS,
  calcularDireitoLiquidoPeriodo,
  calcularSaldoLiquidoPeriodo,
} from '@/services/calculadoraSaldoFeriasService';
import { calcularSaldoOperacionalPeriodoComTodosAjustes } from '@/services/saldoFeriasOperacionalService';
import { isPeriodoDisponivelOperacional } from '@/services/periodosAquisitivosOperacionais';
import { formatNomeMilitarTexto } from '@/components/militar/NomeMilitar';

const ALL = 'all';
const STATUS_FERIAS_BLOQUEIA_DEBITO = new Set(['gozada', 'prevista', 'autorizada', 'em curso', 'interrompida']);
const STATUS_CANCELAVEIS = new Set([
  STATUS_AJUSTE_SALDO_FERIAS.ATIVO,
  STATUS_AJUSTE_SALDO_FERIAS.RASCUNHO,
  STATUS_AJUSTE_SALDO_FERIAS.PENDENTE_PUBLICACAO,
  'pendente',
]);

const ORIGEM_LABELS = {
  manual: 'Manual',
  desconto_ferias: 'Desconto em Férias',
  dias_adicionais: 'Dias Adicionais',
};

const formInicial = {
  tipo: TIPOS_AJUSTE_SALDO_FERIAS.CREDITO,
  militar_id: '',
  periodo_aquisitivo_id: '',
  dias: 1,
  motivo: '',
};

function texto(value, fallback = '—') {
  const normalizado = String(value ?? '').trim();
  return normalizado || fallback;
}

function normalizar(value) {
  return String(value ?? '').trim().toLowerCase();
}

function normalizarBusca(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function formatarData(value) {
  if (!value) return '—';
  const data = String(value).slice(0, 10);
  const [ano, mes, dia] = data.split('-');
  if (!ano || !mes || !dia) return String(value);
  return `${dia}/${mes}/${ano}`;
}

function formatarDataHora(value) {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return formatarData(value);
  return parsed.toLocaleString('pt-BR');
}

function obterPeriodoRef(periodo = {}) {
  return texto(periodo?.ano_referencia || periodo?.referencia || periodo?.periodo_aquisitivo_ref, 'Sem referência');
}

function feriasVinculadaAoPeriodo(item = {}, periodo = {}) {
  if (!periodo?.id) return false;
  const militarFerias = String(item?.militar_id || '').trim();
  const militarPeriodo = String(periodo?.militar_id || '').trim();
  if (militarFerias && militarPeriodo && militarFerias !== militarPeriodo) return false;
  if (item?.periodo_aquisitivo_id) return String(item.periodo_aquisitivo_id) === String(periodo.id);
  const refFerias = normalizar(item?.periodo_aquisitivo_ref);
  const refPeriodo = normalizar(periodo?.ano_referencia || periodo?.referencia || periodo?.periodo_aquisitivo_ref);
  return Boolean(refFerias && refPeriodo && refFerias === refPeriodo);
}

function formatarNomeMilitar(militar = {}) {
  return formatNomeMilitarTexto(
    militar?.posto_graduacao,
    '',
    militar?.nome_guerra || militar?.nome_completo || militar?.nome || 'Militar não identificado',
  );
}

function isMilitarAtivoParaFormulario(militar = {}) {
  if (militar?.ativo === false || militar?.merged_into_id) return false;
  const status = normalizar(militar?.status_cadastro || militar?.status || militar?.situacao_militar);
  return !['inativo', 'falecido', 'excluido', 'excluído', 'desligado'].includes(status);
}

function obterMilitarNomeAjuste(ajuste = {}, militarById = new Map()) {
  const militar = militarById.get(String(ajuste?.militar_id || ''));
  if (militar) return formatarNomeMilitar(militar);
  return texto(ajuste?.militar_nome, 'Militar não identificado');
}

function obterPeriodoRefAjuste(ajuste = {}, periodoById = new Map()) {
  const periodo = periodoById.get(String(ajuste?.periodo_aquisitivo_id || ''));
  return texto(ajuste?.periodo_aquisitivo_ref || (periodo ? obterPeriodoRef(periodo) : ''), 'Período não identificado');
}

function isAjusteCancelavelManual(ajuste = {}) {
  const status = normalizar(ajuste?.status);
  if (!STATUS_CANCELAVEIS.has(status)) return false;
  const origem = normalizar(ajuste?.origem);
  const entidadeOrigem = String(ajuste?.entidade_origem || '').trim();
  if (origem === 'desconto_ferias' || entidadeOrigem === 'DescontoFerias') return false;
  if (origem && origem !== 'manual') return false;
  return true;
}

function formatarPublicacaoAjuste(ajuste = {}, pubById = new Map(), livroById = new Map()) {
  if (ajuste?.publicacao_numero) return String(ajuste.publicacao_numero).trim();
  const pubId = String(ajuste?.publicacao_id || '').trim();
  if (pubId) {
    const pub = pubById.get(pubId);
    if (pub?.numero_bg) {
      return `BG nº ${pub.numero_bg}${pub.data_bg ? ` de ${formatarData(pub.data_bg)}` : ''}`;
    }
    if (pub?.status) return pub.status;
    return 'Publicação vinculada';
  }
  const livroId = String(ajuste?.registro_livro_id || '').trim();
  if (livroId) {
    const reg = livroById.get(livroId);
    if (reg?.numero_bg) {
      return `BG nº ${reg.numero_bg}${reg.data_bg ? ` de ${formatarData(reg.data_bg)}` : ''}`;
    }
    return 'Registro de Livro';
  }
  return '—';
}

function badgeStatus(status) {
  const s = normalizar(status || STATUS_AJUSTE_SALDO_FERIAS.RASCUNHO);
  if (s === STATUS_AJUSTE_SALDO_FERIAS.ATIVO) return 'bg-emerald-100 text-emerald-700 border-emerald-200';
  if (s === STATUS_AJUSTE_SALDO_FERIAS.CANCELADO) return 'bg-red-100 text-red-700 border-red-200';
  if (s === STATUS_AJUSTE_SALDO_FERIAS.REVERTIDO) return 'bg-violet-100 text-violet-700 border-violet-200';
  if (s === STATUS_AJUSTE_SALDO_FERIAS.PENDENTE_PUBLICACAO || s === 'pendente') return 'bg-amber-100 text-amber-700 border-amber-200';
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

function badgeTipo(tipo) {
  return normalizar(tipo) === TIPOS_AJUSTE_SALDO_FERIAS.DEBITO
    ? 'bg-red-50 text-red-700 border-red-200'
    : 'bg-blue-50 text-blue-700 border-blue-200';
}

function MilitarCombobox({
  militares = [],
  value = '',
  onChange,
  placeholder = 'Selecione um militar...',
  allowAll = false,
  allLabel = 'Todos os militares',
  disabled = false,
}) {
  const [open, setOpen] = useState(false);
  const [busca, setBusca] = useState('');
  const containerRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 0);
    } else {
      setBusca('');
    }
  }, [open]);

  const selecionado = useMemo(
    () => militares.find((m) => String(m.id) === String(value)) || null,
    [militares, value],
  );

  const filtrados = useMemo(() => {
    const termo = normalizarBusca(busca);
    if (!termo) return militares;
    return militares.filter((m) => {
      const alvo = normalizarBusca([
        m?.posto_graduacao,
        m?.nome_guerra,
        m?.nome_completo,
        m?.nome,
        m?.matricula,
        m?.lotacao,
        m?.estrutura_nome,
      ].filter(Boolean).join(' '));
      return alvo.includes(termo);
    });
  }, [militares, busca]);

  const labelAtual = allowAll && (value === ALL || !value)
    ? allLabel
    : selecionado
      ? formatarNomeMilitar(selecionado)
      : placeholder;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        className={`flex h-10 w-full items-center justify-between rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-left transition-colors hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 ${disabled ? 'cursor-not-allowed bg-slate-100 opacity-60' : ''}`}
      >
        <span className={`truncate ${(!selecionado && !(allowAll && value === ALL)) ? 'text-slate-500' : 'text-slate-800'}`}>
          {labelAtual}
        </span>
        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 text-slate-400" />
      </button>

      {open && (
        <div className="absolute left-0 right-0 z-50 mt-1 rounded-md border border-slate-200 bg-white shadow-lg">
          <div className="flex items-center border-b border-slate-100 px-2.5 py-2">
            <Search className="mr-2 h-4 w-4 shrink-0 text-slate-400" />
            <input
              ref={inputRef}
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar nome, guerra, posto ou matrícula..."
              className="w-full bg-transparent text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none"
            />
            {busca && (
              <button type="button" onClick={() => setBusca('')} className="ml-1 text-slate-400 hover:text-slate-600">
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <div className="max-h-64 overflow-y-auto py-1">
            {allowAll && (
              <button
                type="button"
                onClick={() => { onChange(ALL); setOpen(false); }}
                className={`flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-slate-100 ${value === ALL ? 'bg-slate-50 font-medium text-[#1e3a5f]' : 'text-slate-700'}`}
              >
                <span>{allLabel}</span>
                {value === ALL && <Check className="h-4 w-4 text-[#1e3a5f]" />}
              </button>
            )}
            {filtrados.length === 0 ? (
              <p className="px-3 py-4 text-center text-xs text-slate-500">Nenhum militar encontrado.</p>
            ) : (
              filtrados.map((m) => {
                const isSelected = String(m.id) === String(value);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => { onChange(String(m.id)); setOpen(false); }}
                    className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-slate-100 ${isSelected ? 'bg-slate-50 font-medium text-[#1e3a5f]' : 'text-slate-700'}`}
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">{formatarNomeMilitar(m)}</p>
                      {(m.nome_completo || m.matricula) && (
                        <p className="truncate text-xs text-slate-500">
                          {m.nome_completo && m.nome_completo !== m.nome_guerra ? m.nome_completo : ''}
                          {m.matricula ? `${m.nome_completo && m.nome_completo !== m.nome_guerra ? ' · ' : ''}Mat. ${m.matricula}` : ''}
                        </p>
                      )}
                    </div>
                    {isSelected && <Check className="h-4 w-4 shrink-0 text-[#1e3a5f]" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function AjustesSaldoFerias() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { canAccessModule, canAccessAction, isLoading: loadingUser, isAccessResolved, user = {}, modoAcesso = null } = useCurrentUser();
  const effectiveEmail = getEffectiveEmail();

  // Permissões estritas e dedicadas: cada capacidade depende da sua própria action.
  const canVisualizar = canAccessModule('ferias') && canAccessAction('visualizar_ajustes_saldo_ferias');
  const canCriar = canAccessAction('criar_ajuste_saldo_ferias');
  const canCancelar = canAccessAction('cancelar_ajuste_saldo_ferias');

  const [filtros, setFiltros] = useState({ militar_id: ALL, periodo_ref: ALL, tipo: ALL, status: ALL, origem: ALL });
  const [form, setForm] = useState(formInicial);
  const [ajusteParaCancelar, setAjusteParaCancelar] = useState(null);
  const [motivoCancelamentoModal, setMotivoCancelamentoModal] = useState('');

  const enabled = isAccessResolved && !loadingUser && canVisualizar;
  const bundleKey = ['ajustes-saldo-ferias-bundle', modoAcesso || null, user?.email || null, effectiveEmail || null];

  const { data: bundle = {}, isLoading: loadingBundle } = useQuery({
    queryKey: bundleKey,
    queryFn: () => fetchScopedPeriodosAquisitivosBundle({ includeAjustesDetalhados: true }),
    enabled,
  });

  const ajustes = useMemo(() => bundle?.ajustesSaldoFerias || [], [bundle?.ajustesSaldoFerias]);
  const militares = useMemo(() => bundle?.militares || [], [bundle?.militares]);
  const periodos = useMemo(() => bundle?.periodosAquisitivos || [], [bundle?.periodosAquisitivos]);
  const ferias = useMemo(() => bundle?.ferias || [], [bundle?.ferias]);
  const publicacoesExOfficio = useMemo(() => bundle?.publicacoesExOfficio || [], [bundle?.publicacoesExOfficio]);
  const registrosLivro = useMemo(() => bundle?.registrosLivro || [], [bundle?.registrosLivro]);

  const militaresOrdenadosFiltro = useMemo(
    () => [...militares].sort((a, b) => formatarNomeMilitar(a).localeCompare(formatarNomeMilitar(b), 'pt-BR')),
    [militares],
  );
  const militaresOrdenadosForm = useMemo(
    () => militaresOrdenadosFiltro.filter(isMilitarAtivoParaFormulario),
    [militaresOrdenadosFiltro],
  );

  const militarById = useMemo(() => new Map(militares.map((m) => [String(m.id), m])), [militares]);
  const periodoById = useMemo(() => new Map(periodos.map((p) => [String(p.id), p])), [periodos]);
  const pubById = useMemo(() => new Map(publicacoesExOfficio.map((p) => [String(p.id), p])), [publicacoesExOfficio]);
  const livroById = useMemo(() => new Map(registrosLivro.map((r) => [String(r.id), r])), [registrosLivro]);

  // Períodos do formulário: SOMENTE do militar selecionado e SOMENTE operacionais (nunca mistura todos os militares).
  const periodosDoMilitarForm = useMemo(() => {
    if (!form.militar_id) return [];
    return periodos
      .filter((p) => String(p?.militar_id || '') === String(form.militar_id))
      .filter(isPeriodoDisponivelOperacional)
      .sort((a, b) => String(b?.inicio_aquisitivo || '').localeCompare(String(a?.inicio_aquisitivo || '')));
  }, [form.militar_id, periodos]);

  // Opções de período nos filtros: se há militar selecionado, períodos dele; senão, anos de referência únicos dos ajustes/períodos.
  const opcoesPeriodoFiltro = useMemo(() => {
    if (filtros.militar_id !== ALL) {
      const doMilitar = periodos
        .filter((p) => String(p?.militar_id || '') === String(filtros.militar_id))
        .sort((a, b) => String(b?.inicio_aquisitivo || '').localeCompare(String(a?.inicio_aquisitivo || '')));
      return doMilitar.map((p) => ({
        value: `id:${p.id}`,
        label: `${obterPeriodoRef(p)}${p.inativo || p.status === 'Inativo' ? ' (Inativo)' : ''}`,
      }));
    }
    const refsUnicas = [...new Set([
      ...ajustes.map((a) => obterPeriodoRefAjuste(a, periodoById)),
      ...periodos.filter(isPeriodoDisponivelOperacional).map((p) => obterPeriodoRef(p)),
    ].filter((r) => r && r !== 'Período não identificado' && r !== 'Sem referência'))]
      .sort((a, b) => b.localeCompare(a));
    return refsUnicas.map((ref) => ({ value: `ref:${ref}`, label: ref }));
  }, [ajustes, filtros.militar_id, periodoById, periodos]);

  const periodoDoFormulario = periodoById.get(String(form.periodo_aquisitivo_id || '')) || null;
  const periodoDoFiltro = filtros.periodo_ref.startsWith('id:')
    ? periodoById.get(filtros.periodo_ref.slice(3)) || null
    : null;

  // Prioriza o período selecionado no formulário; cai para o filtro apenas quando o formulário está vazio.
  const periodoSelecionado = periodoDoFormulario || periodoDoFiltro || null;
  const militarPeriodoSelecionado = periodoSelecionado
    ? militarById.get(String(periodoSelecionado.militar_id || '')) || null
    : null;

  const ajustesPeriodoSelecionado = useMemo(() => {
    if (!periodoSelecionado?.id) return [];
    return ajustes.filter((a) => String(a?.periodo_aquisitivo_id || '') === String(periodoSelecionado.id));
  }, [ajustes, periodoSelecionado]);

  const resumo = useMemo(() => {
    if (!periodoSelecionado) return null;
    const baseResumo = calcularSaldoLiquidoPeriodo({
      periodo: periodoSelecionado,
      ajustes: ajustesPeriodoSelecionado,
      ferias,
    });
    return {
      ...baseResumo,
      direito_liquido: baseResumo.dias_base + baseResumo.creditos_ativos - baseResumo.debitos_ativos,
    };
  }, [ajustesPeriodoSelecionado, ferias, periodoSelecionado]);

  // Prévia em tempo real do efeito do ajuste digitado no formulário
  const previaFormulario = useMemo(() => {
    if (!periodoDoFormulario || !resumo) return null;
    const dias = Number(form.dias);
    if (!Number.isInteger(dias) || dias <= 0) return null;
    const delta = form.tipo === TIPOS_AJUSTE_SALDO_FERIAS.DEBITO ? -dias : dias;
    return {
      direito_liquido_apos: resumo.direito_liquido + delta,
      saldo_liquido_apos: resumo.saldo_liquido + delta,
    };
  }, [form.dias, form.tipo, periodoDoFormulario, resumo]);

  // Férias válidas vinculadas ao período escolhido no formulário (bloqueiam débito).
  const feriasBloqueadorasForm = useMemo(() => {
    if (!periodoDoFormulario?.id) return [];
    return ferias.filter((f) => (
      STATUS_FERIAS_BLOQUEIA_DEBITO.has(normalizar(f?.status)) && feriasVinculadaAoPeriodo(f, periodoDoFormulario)
    ));
  }, [ferias, periodoDoFormulario]);
  const debitoBloqueadoPorFerias = form.tipo === TIPOS_AJUSTE_SALDO_FERIAS.DEBITO && feriasBloqueadorasForm.length > 0;

  const ajustesFiltrados = useMemo(() => ajustes.filter((ajuste) => {
    if (filtros.militar_id !== ALL && String(ajuste?.militar_id || '') !== filtros.militar_id) return false;
    if (filtros.periodo_ref !== ALL) {
      if (filtros.periodo_ref.startsWith('id:')) {
        if (String(ajuste?.periodo_aquisitivo_id || '') !== filtros.periodo_ref.slice(3)) return false;
      } else if (filtros.periodo_ref.startsWith('ref:')) {
        if (obterPeriodoRefAjuste(ajuste, periodoById) !== filtros.periodo_ref.slice(4)) return false;
      }
    }
    if (filtros.tipo !== ALL && normalizar(ajuste?.tipo) !== filtros.tipo) return false;
    if (filtros.status !== ALL && normalizar(ajuste?.status) !== filtros.status) return false;
    if (filtros.origem !== ALL && normalizar(ajuste?.origem) !== filtros.origem) return false;
    return true;
  }), [ajustes, filtros, periodoById]);

  const origens = useMemo(
    () => [...new Set(ajustes.map((a) => normalizar(a?.origem)).filter(Boolean))].sort(),
    [ajustes],
  );

  const temFiltroAtivo = Object.values(filtros).some((v) => v !== ALL);

  const invalidarCachesFerias = () => {
    queryClient.invalidateQueries({ queryKey: bundleKey });
    queryClient.invalidateQueries({
      predicate: (query) => {
        const key = String(query.queryKey?.[0] || '');
        return key.includes('periodos-aquisitivos')
          || key.includes('ferias')
          || key.includes('ajustes-saldo-ferias')
          || key.includes('diagnostico-saldo-ferias')
          || key.includes('pa-bundle')
          || key.includes('ver-periodos')
          || key.includes('ver-ferias')
          || key.includes('descontos-ferias');
      },
    });
  };

  const salvarMutation = useMutation({
    mutationFn: async () => {
      const dias = Number(form.dias);
      const periodo = periodoById.get(String(form.periodo_aquisitivo_id));
      const motivo = String(form.motivo || '').trim();
      if (!form.militar_id) throw new Error('Militar é obrigatório.');
      if (!form.periodo_aquisitivo_id || !periodo) throw new Error('Período aquisitivo é obrigatório.');
      if (!isPeriodoDisponivelOperacional(periodo)) throw new Error('Não é permitido lançar ajuste em período inativo ou legado.');
      if (!Number.isInteger(dias) || dias <= 0) throw new Error('Dias deve ser um número inteiro maior que zero.');
      if (!motivo) throw new Error('Motivo é obrigatório.');
      if (form.tipo === TIPOS_AJUSTE_SALDO_FERIAS.DEBITO) {
        const bloqueadoras = ferias.filter(
          (f) => STATUS_FERIAS_BLOQUEIA_DEBITO.has(normalizar(f?.status)) && feriasVinculadaAoPeriodo(f, periodo),
        );
        if (bloqueadoras.length > 0) {
          const qtd = bloqueadoras.length;
          const plural = qtd === 1 ? 'férias cadastrada' : `${qtd} frações de férias cadastradas`;
          throw new Error(`Este período possui ${plural}. Para lançar um débito, primeiro remova ou cancele as férias existentes e depois refaça o cadastro com o saldo atualizado.`);
        }
        const ajustesDoPeriodoForm = ajustes.filter(
          (a) => String(a?.periodo_aquisitivo_id || '') === String(form.periodo_aquisitivo_id),
        );
        const direitoComDebito = calcularDireitoLiquidoPeriodo({
          periodo,
          ajustes: [...ajustesDoPeriodoForm, { tipo: TIPOS_AJUSTE_SALDO_FERIAS.DEBITO, dias, status: STATUS_AJUSTE_SALDO_FERIAS.ATIVO }],
        }).direito_liquido;
        if (direitoComDebito < 0) throw new Error('Débito não permitido: deixaria o direito líquido negativo.');
      }
      return criarAjusteSaldoFerias({
        militar_id: form.militar_id,
        periodo_aquisitivo_id: form.periodo_aquisitivo_id,
        tipo: form.tipo,
        dias,
        motivo,
      });
    },
    onSuccess: (resultado) => {
      const warnings = Array.isArray(resultado?.warnings) ? resultado.warnings : [];
      const warningMessage = warnings.map((warning) => warning?.message || warning).filter(Boolean).join(' ');
      toast({
        title: warningMessage ? 'Ajuste criado com alerta' : 'Ajuste criado',
        description: warningMessage || 'O ajuste manual foi registrado e o saldo do período foi sincronizado.',
      });
      setForm((prev) => ({ ...formInicial, militar_id: prev.militar_id, periodo_aquisitivo_id: prev.periodo_aquisitivo_id }));
      invalidarCachesFerias();
    },
    onError: (error) => toast({ title: 'Não foi possível criar o ajuste', description: error?.message, variant: 'destructive' }),
  });

  const cancelarMutation = useMutation({
    mutationFn: async ({ ajuste, motivo }) => {
      const motivoLimpo = String(motivo || '').trim();
      if (!isAjusteCancelavelManual(ajuste)) {
        throw new Error('Somente ajustes manuais ativos, rascunho ou pendentes podem ser cancelados diretamente.');
      }
      if (!motivoLimpo) throw new Error('Informe o motivo do cancelamento.');
      return cancelarAjusteSaldoFerias({
        ajuste_id: ajuste.id,
        motivo_cancelamento: motivoLimpo,
      });
    },
    onSuccess: () => {
      toast({ title: 'Ajuste cancelado', description: 'O ajuste foi cancelado e o saldo do período foi recalculado.' });
      setAjusteParaCancelar(null);
      setMotivoCancelamentoModal('');
      invalidarCachesFerias();
    },
    onError: (error) => toast({ title: 'Não foi possível cancelar', description: error?.message, variant: 'destructive' }),
  });

  if (!loadingUser && isAccessResolved && !canVisualizar) return <AccessDenied modulo="Ajustes de Saldo de Férias" />;

  return (
    <div className="p-6 md:p-8 bg-slate-50 min-h-screen">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <Button variant="ghost" size="icon" onClick={() => navigate(createPageUrl('Ferias'))} className="mt-1 hover:bg-slate-200">
              <ArrowLeft className="w-5 h-5" />
            </Button>
            <div>
              <h1 className="text-3xl font-bold text-[#1e3a5f]">Ajustes de Saldo de Férias</h1>
              <p className="text-slate-600 mt-1">
                Créditos e débitos manuais por período aquisitivo, sincronizados com o saldo operacional em todo o sistema.
              </p>
            </div>
          </div>
          <Button variant="outline" onClick={invalidarCachesFerias}>
            <RefreshCw className="w-4 h-4 mr-2" />Atualizar
          </Button>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-4 gap-6">
          <div className="xl:col-span-3 space-y-6">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
                <CardTitle>Filtros</CardTitle>
                {temFiltroAtivo && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setFiltros({ militar_id: ALL, periodo_ref: ALL, tipo: ALL, status: ALL, origem: ALL })}
                    className="text-slate-500 hover:text-slate-800 h-8"
                  >
                    <X className="w-3.5 h-3.5 mr-1" />Limpar filtros
                  </Button>
                )}
              </CardHeader>
              <CardContent className="grid grid-cols-1 md:grid-cols-5 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs text-slate-500">Militar</Label>
                  <MilitarCombobox
                    militares={militaresOrdenadosFiltro}
                    value={filtros.militar_id}
                    allowAll
                    allLabel="Todos"
                    onChange={(v) => setFiltros((p) => ({ ...p, militar_id: v, periodo_ref: ALL }))}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-slate-500">Período</Label>
                  <Select value={filtros.periodo_ref} onValueChange={(v) => setFiltros((p) => ({ ...p, periodo_ref: v }))}>
                    <SelectTrigger><SelectValue placeholder="Todos" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={ALL}>Todos</SelectItem>
                      {opcoesPeriodoFiltro.map((op) => (
                        <SelectItem key={op.value} value={op.value}>{op.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-slate-500">Tipo</Label>
                  <Select value={filtros.tipo} onValueChange={(v) => setFiltros((p) => ({ ...p, tipo: v }))}>
                    <SelectTrigger><SelectValue placeholder="Todos" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={ALL}>Todos</SelectItem>
                      <SelectItem value="credito">Crédito</SelectItem>
                      <SelectItem value="debito">Débito</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-slate-500">Status</Label>
                  <Select value={filtros.status} onValueChange={(v) => setFiltros((p) => ({ ...p, status: v }))}>
                    <SelectTrigger><SelectValue placeholder="Todos" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={ALL}>Todos</SelectItem>
                      <SelectItem value="ativo">Ativo</SelectItem>
                      <SelectItem value="rascunho">Rascunho</SelectItem>
                      <SelectItem value="pendente_publicacao">Pendente</SelectItem>
                      <SelectItem value="cancelado">Cancelado</SelectItem>
                      <SelectItem value="revertido">Revertido</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-slate-500">Origem</Label>
                  <Select value={filtros.origem} onValueChange={(v) => setFiltros((p) => ({ ...p, origem: v }))}>
                    <SelectTrigger><SelectValue placeholder="Todas" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={ALL}>Todas</SelectItem>
                      {origens.map((origem) => (
                        <SelectItem key={origem} value={origem}>{ORIGEM_LABELS[origem] || origem}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center justify-between">
                  <span>Ajustes cadastrados</span>
                  <span className="text-xs font-normal text-slate-500">{ajustesFiltrados.length} registro(s)</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                {loadingBundle ? (
                  <p className="text-slate-500">Carregando...</p>
                ) : ajustesFiltrados.length === 0 ? (
                  <p className="text-slate-500">Nenhum ajuste encontrado.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-slate-500 border-b">
                          <th className="py-2 pr-3">Militar</th>
                          <th className="py-2 pr-3">Período</th>
                          <th className="py-2 pr-3">Tipo</th>
                          <th className="py-2 pr-3">Dias</th>
                          <th className="py-2 pr-3">Motivo</th>
                          <th className="py-2 pr-3">Origem</th>
                          <th className="py-2 pr-3">Status</th>
                          <th className="py-2 pr-3">Publicação</th>
                          <th className="py-2 pr-3">Criado em</th>
                          <th className="py-2">Ações</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ajustesFiltrados.map((ajuste) => {
                          const origemNorm = normalizar(ajuste.origem);
                          const ehDescontoFerias = origemNorm === 'desconto_ferias' || String(ajuste?.entidade_origem || '') === 'DescontoFerias';
                          const podeCancelarDireto = canCancelar && isAjusteCancelavelManual(ajuste);
                          return (
                            <tr key={ajuste.id} className="border-b last:border-b-0 align-top">
                              <td className="py-3 pr-3 font-medium text-slate-800">{obterMilitarNomeAjuste(ajuste, militarById)}</td>
                              <td className="py-3 pr-3 whitespace-nowrap">{obterPeriodoRefAjuste(ajuste, periodoById)}</td>
                              <td className="py-3 pr-3">
                                <Badge className={badgeTipo(ajuste.tipo)}>
                                  {normalizar(ajuste.tipo) === 'debito' ? 'Débito' : 'Crédito'}
                                </Badge>
                              </td>
                              <td className="py-3 pr-3 font-semibold">{ajuste.dias}</td>
                              <td className="py-3 pr-3 min-w-44">
                                <p>{texto(ajuste.motivo)}</p>
                                {ajuste.motivo_cancelamento && (
                                  <p className="text-xs text-red-600 mt-1">Cancelado: {ajuste.motivo_cancelamento}</p>
                                )}
                              </td>
                              <td className="py-3 pr-3 whitespace-nowrap">{ORIGEM_LABELS[origemNorm] || texto(ajuste.origem)}</td>
                              <td className="py-3 pr-3"><Badge className={badgeStatus(ajuste.status)}>{texto(ajuste.status)}</Badge></td>
                              <td className="py-3 pr-3 whitespace-nowrap text-xs text-slate-600">
                                {formatarPublicacaoAjuste(ajuste, pubById, livroById)}
                              </td>
                              <td className="py-3 pr-3 whitespace-nowrap text-xs text-slate-600">
                                {formatarDataHora(ajuste.created_date || ajuste.created_at || ajuste.criado_em)}
                              </td>
                              <td className="py-3 whitespace-nowrap">
                                {podeCancelarDireto ? (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="text-red-700 border-red-200 hover:bg-red-50"
                                    onClick={() => {
                                      setAjusteParaCancelar(ajuste);
                                      setMotivoCancelamentoModal('');
                                    }}
                                  >
                                    <Ban className="w-3.5 h-3.5 mr-1" />Cancelar
                                  </Button>
                                ) : ehDescontoFerias && STATUS_CANCELAVEIS.has(normalizar(ajuste.status)) ? (
                                  <span
                                    className="inline-flex items-center gap-1 text-xs text-slate-500"
                                    title="Ajustes originados de Desconto em Férias devem ser revertidos em Descontos em Férias via Tornar sem Efeito (BG)."
                                  >
                                    <Lock className="w-3.5 h-3.5" />Reverter via BG
                                  </span>
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="space-y-6">
            <Card>
              <CardHeader><CardTitle>Novo ajuste</CardTitle></CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <Label>Tipo</Label>
                  <Select value={form.tipo} onValueChange={(v) => setForm((p) => ({ ...p, tipo: v }))}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="credito"><PlusCircle className="w-4 h-4 inline mr-1" />Crédito</SelectItem>
                      <SelectItem value="debito"><MinusCircle className="w-4 h-4 inline mr-1" />Débito</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label>Militar</Label>
                  <MilitarCombobox
                    militares={militaresOrdenadosForm}
                    value={form.militar_id}
                    placeholder="Buscar e selecionar militar..."
                    onChange={(v) => setForm((p) => ({ ...p, militar_id: v, periodo_aquisitivo_id: '' }))}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label>Período aquisitivo</Label>
                  <Select
                    value={form.periodo_aquisitivo_id || undefined}
                    onValueChange={(v) => setForm((p) => ({ ...p, periodo_aquisitivo_id: v }))}
                    disabled={!form.militar_id}
                  >
                    <SelectTrigger>
                      <SelectValue
                        placeholder={
                          !form.militar_id
                            ? 'Selecione um militar primeiro'
                            : periodosDoMilitarForm.length === 0
                              ? 'Nenhum período disponível'
                              : 'Selecione o período'
                        }
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {periodosDoMilitarForm.length === 0 ? (
                        <SelectItem value="__empty" disabled>
                          Nenhum período operacional para este militar
                        </SelectItem>
                      ) : (
                        periodosDoMilitarForm.map((p) => {
                          const saldoOp = calcularSaldoOperacionalPeriodoComTodosAjustes({
                            periodo: p,
                            ajustes,
                            ferias,
                          });
                          return (
                            <SelectItem key={p.id} value={String(p.id)}>
                              {obterPeriodoRef(p)} · Dir. {saldoOp.direito_liquido}d · Saldo {saldoOp.saldo_restante}d
                              {p.inicio_aquisitivo && p.fim_aquisitivo ? ` (${formatarData(p.inicio_aquisitivo)}–${formatarData(p.fim_aquisitivo)})` : ''}
                            </SelectItem>
                          );
                        })
                      )}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label>Dias</Label>
                  <Input
                    type="number"
                    min="1"
                    step="1"
                    value={form.dias}
                    onChange={(e) => setForm((p) => ({ ...p, dias: e.target.value }))}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label>Motivo obrigatório</Label>
                  <Textarea
                    value={form.motivo}
                    onChange={(e) => setForm((p) => ({ ...p, motivo: e.target.value }))}
                    placeholder="Descreva o motivo do ajuste manual"
                  />
                </div>

                {debitoBloqueadoPorFerias && (
                  <div className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800">
                    <Ban className="w-4 h-4 mt-0.5 flex-shrink-0" />
                    <span>
                      Este período possui {feriasBloqueadorasForm.length === 1 ? '1 férias cadastrada' : `${feriasBloqueadorasForm.length} frações de férias cadastradas`}. Para lançar um débito, primeiro remova ou cancele as férias existentes e depois refaça o cadastro com o saldo atualizado.
                    </span>
                  </div>
                )}

                <Button
                  className="w-full bg-[#1e3a5f] hover:bg-[#2d4a6f]"
                  onClick={() => salvarMutation.mutate()}
                  disabled={!canCriar || salvarMutation.isPending || debitoBloqueadoPorFerias}
                >
                  {form.tipo === 'debito' ? 'Criar Débito' : 'Criar Crédito'}
                </Button>
                {!canCriar && <p className="text-xs text-amber-700">Seu perfil pode visualizar, mas não criar ajustes.</p>}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <CalendarDays className="w-5 h-5" />Resumo do período
                </CardTitle>
              </CardHeader>
              <CardContent>
                {resumo ? (
                  <div className="space-y-3 text-sm">
                    <div>
                      <p className="font-semibold text-slate-800">{obterPeriodoRef(periodoSelecionado)}</p>
                      {militarPeriodoSelecionado && (
                        <p className="text-xs text-slate-500">{formatarNomeMilitar(militarPeriodoSelecionado)}</p>
                      )}
                    </div>
                    <div className="flex justify-between"><span>Base</span><strong>{resumo.dias_base}d</strong></div>
                    <div className="flex justify-between text-blue-700"><span>Créditos ativos</span><strong>+{resumo.creditos_ativos}d</strong></div>
                    <div className="flex justify-between text-red-700"><span>Débitos ativos</span><strong>-{resumo.debitos_ativos}d</strong></div>
                    <div className="flex justify-between border-t pt-2"><span>Direito líquido</span><strong>{resumo.direito_liquido}d</strong></div>
                    <div className="flex justify-between"><span>Férias previstas/gozadas</span><strong>{resumo.dias_gozados_previstos}d</strong></div>
                    <div className="flex justify-between border-t pt-3 text-lg"><span>Saldo líquido</span><strong>{resumo.saldo_liquido}d</strong></div>
                    {previaFormulario && (
                      <div className={`rounded-md border p-2.5 text-xs ${previaFormulario.direito_liquido_apos < 0 || previaFormulario.saldo_liquido_apos < 0 ? 'border-red-200 bg-red-50 text-red-700' : 'border-blue-200 bg-blue-50 text-blue-800'}`}>
                        <p className="font-semibold mb-1">Prévia após este ajuste</p>
                        <div className="flex justify-between"><span>Direito líquido:</span><strong>{previaFormulario.direito_liquido_apos}d</strong></div>
                        <div className="flex justify-between"><span>Saldo líquido:</span><strong>{previaFormulario.saldo_liquido_apos}d</strong></div>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-sm text-slate-500">Selecione um militar e período no formulário ou no filtro para ver o resumo.</p>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>

      <Dialog open={Boolean(ajusteParaCancelar)} onOpenChange={(open) => { if (!open) { setAjusteParaCancelar(null); setMotivoCancelamentoModal(''); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancelar ajuste manual</DialogTitle>
            <DialogDescription>
              {ajusteParaCancelar
                ? `Informe o motivo do cancelamento do ${normalizar(ajusteParaCancelar.tipo) === 'debito' ? 'débito' : 'crédito'} de ${ajusteParaCancelar.dias} dia(s) para ${obterMilitarNomeAjuste(ajusteParaCancelar, militarById)} (${obterPeriodoRefAjuste(ajusteParaCancelar, periodoById)}).`
                : ''}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="motivo-cancelamento-ajuste">Motivo do cancelamento <span className="text-red-500">*</span></Label>
            <Textarea
              id="motivo-cancelamento-ajuste"
              value={motivoCancelamentoModal}
              onChange={(e) => setMotivoCancelamentoModal(e.target.value)}
              placeholder="Descreva o motivo do cancelamento deste ajuste manual"
              rows={3}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setAjusteParaCancelar(null); setMotivoCancelamentoModal(''); }} disabled={cancelarMutation.isPending}>
              Voltar
            </Button>
            <Button
              variant="destructive"
              onClick={() => cancelarMutation.mutate({ ajuste: ajusteParaCancelar, motivo: motivoCancelamentoModal })}
              disabled={cancelarMutation.isPending || !motivoCancelamentoModal.trim()}
            >
              {cancelarMutation.isPending ? 'Cancelando...' : 'Confirmar cancelamento'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
