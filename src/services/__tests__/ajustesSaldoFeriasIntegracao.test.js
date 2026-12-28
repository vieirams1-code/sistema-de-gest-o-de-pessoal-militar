/* global process */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { montarMilitar360Bundle } from '../militar360Service.js';
import { consolidarFerias } from '../militarFeriasService.js';
import { calcularSaldoOperacionalPeriodoComTodosAjustes } from '../saldoFeriasOperacionalService.js';

const ROOT = resolve(process.cwd());
const read = (rel) => readFileSync(resolve(ROOT, rel), 'utf8');

describe('Integração Ajustes de Saldo de Férias — permissões, sincronização e replicação', () => {
  it('1. Permissões dedicadas existem em permissionStructure, manifestos backend, App e Layout', () => {
    const structure = read('src/config/permissionStructure.js');
    const manifestPerms = read('base44/functions/getUserPermissions/permissionManifest.ts');
    const manifestGateway = read('base44/functions/permissoesAdminGateway/permissionManifest.ts');
    const app = read('src/App.jsx');
    const layout = read('src/Layout.jsx');
    const bundle = read('base44/functions/getScopedPeriodosAquisitivosBundle/entry.ts');

    for (const key of [
      'perm_visualizar_ajustes_saldo_ferias',
      'perm_criar_ajuste_saldo_ferias',
      'perm_cancelar_ajuste_saldo_ferias',
    ]) {
      assert.match(structure, new RegExp(key));
      assert.match(manifestPerms, new RegExp(key));
      assert.match(manifestGateway, new RegExp(key));
    }

    assert.match(app, /AjustesSaldoFerias:\s*\{[^}]*actionKey:\s*'visualizar_ajustes_saldo_ferias'/);
    assert.match(layout, /page:\s*'AjustesSaldoFerias'[^}]*actionKey:\s*'visualizar_ajustes_saldo_ferias'/);
    assert.match(bundle, /'visualizar_ajustes_saldo_ferias'/);
    assert.match(bundle, /'criar_ajuste_saldo_ferias'/);
    assert.match(bundle, /'cancelar_ajuste_saldo_ferias'/);
  });

  it('2. Schema PeriodoAquisitivo.jsonc declara campos derivados e mantém RLS fechada', () => {
    const raw = read('base44/entities/PeriodoAquisitivo.jsonc');
    const schema = JSON.parse(raw);
    for (const field of [
      'dias_direito',
      'dias_base',
      'creditos_ativos',
      'debitos_ativos',
      'direito_liquido',
      'dias_total',
      'dias_gozados',
      'dias_previstos',
      'dias_saldo',
      'saldo_disponivel',
      'saldo_restante',
    ]) {
      assert.ok(schema.properties[field], `Campo ${field} deve existir em PeriodoAquisitivo.jsonc`);
    }
    assert.deepEqual(schema.rls, { create: false, read: false, update: false, delete: false });
  });

  it('3. criarAjusteSaldoFerias valida inteiro, período operacional, férias cadastradas e sincroniza PeriodoAquisitivo', () => {
    const src = read('base44/functions/criarAjusteSaldoFerias/entry.ts');
    assert.match(src, /actions\?\.criar_ajuste_saldo_ferias !== true/);
    assert.match(src, /Number\.isInteger\(dias\)/);
    assert.match(src, /isPeriodoDisponivelOperacional\(periodo\)/);
    assert.match(src, /PERIODO_COM_FERIAS_CADASTRADAS/);
    assert.match(src, /entities\.PeriodoAquisitivo\.update\(periodoId/);
    assert.doesNotMatch(src, /dias_direito:\s*totaisFinais/);
  });

  it('4. cancelarAjusteSaldoFerias bloqueia origem não manual, protege saldo negativo e sincroniza PeriodoAquisitivo', () => {
    const src = read('base44/functions/cancelarAjusteSaldoFerias/entry.ts');
    assert.match(src, /actions\?\.cancelar_ajuste_saldo_ferias !== true/);
    assert.match(src, /ORIGEM_DESCONTO_FERIAS_BLOQUEADA/);
    assert.match(src, /ORIGEM_NAO_MANUAL_BLOQUEADA/);
    assert.match(src, /FERIAS_EXCEDEM_DIREITO_APOS_CANCELAMENTO/);
    assert.match(src, /entities\.PeriodoAquisitivo\.update\(periodoId/);
  });

  it('5. Ciclo DescontoFerias aplica saldo_aplicado: true, permite reversão e sincroniza PeriodoAquisitivo', () => {
    const ativar = read('base44/functions/ativarDescontoFeriasPublicado/entry.ts');
    const reverter = read('base44/functions/ativarReversaoDescontoFeriasPublicado/entry.ts');
    const solicitar = read('base44/functions/solicitarReversaoDescontoFerias/entry.ts');
    const criarDesconto = read('base44/functions/criarDescontoFeriasGateway/entry.ts');

    assert.match(ativar, /saldo_aplicado:\s*true/);
    assert.match(ativar, /sincronizarPeriodoAquisitivo/);
    assert.match(reverter, /sincronizarPeriodoAquisitivo/);
    assert.doesNotMatch(solicitar, /desconto\.saldo_aplicado !== true/);
    assert.match(criarDesconto, /isPeriodoDisponivelOperacional\(periodo\)/);
  });

  it('6. cudEscopado não grava AjusteSaldoFerias órfão a partir de CreditoExtraFerias', () => {
    const cud = read('base44/functions/cudEscopado/entry.ts');
    assert.doesNotMatch(cud, /sincronizarAjusteCreditoExtraFerias/);
    assert.match(cud, /militarFeriasId && militarPeriodoId && militarFeriasId !== militarPeriodoId/);
  });

  it('7. Bundles de férias e períodos projetam origem e paginam escopo global', () => {
    const paBundle = read('base44/functions/getScopedPeriodosAquisitivosBundle/entry.ts');
    const feriasBundle = read('base44/functions/getScopedFeriasBundle/entry.ts');
    assert.match(paBundle, /CAMPOS_AJUSTE_SALDO_SUPORTE\s*=\s*\[[^\]]*'origem'/);
    assert.match(paBundle, /listarCompletoCampos\(base44,\s*'PeriodoAquisitivo'/);
    assert.match(feriasBundle, /CAMPOS_AJUSTE_SALDO_SUPORTE\s*=\s*\[[^\]]*'origem'/);
    assert.match(feriasBundle, /listarPaginado/);
  });

  it('8. Backup e reset operacional incluem AjusteSaldoFerias e DescontoFerias', () => {
    const backup = read('base44/functions/gerarBackupSistema/entry.ts');
    const reset = read('src/services/resetOperacionalService.js');
    assert.match(backup, /'AjusteSaldoFerias'/);
    assert.match(backup, /'DescontoFerias'/);
    assert.match(reset, /'AjusteSaldoFerias'/);
    assert.match(reset, /'DescontoFerias'/);
  });

  it('9. Ficha 360º (montarMilitar360Bundle e consolidarFerias) reflete créditos e débitos ativos', () => {
    const periodos = [
      { id: 'pa1', militar_id: 'm1', ano_referencia: '2025/2026', inicio_aquisitivo: '2025-01-01', fim_aquisitivo: '2025-12-31', dias_direito: 30, status: 'Disponível' },
    ];
    const ajustes = [
      { id: 'aj1', militar_id: 'm1', periodo_aquisitivo_id: 'pa1', tipo: 'debito', dias: 8, status: 'ativo', origem: 'desconto_ferias' },
      { id: 'aj2', militar_id: 'm1', periodo_aquisitivo_id: 'pa1', tipo: 'credito', dias: 3, status: 'ativo', origem: 'manual' },
    ];
    const ferias = [
      { id: 'f1', militar_id: 'm1', periodo_aquisitivo_id: 'pa1', dias: 10, status: 'Prevista', data_inicio: '2026-06-01', data_fim: '2026-06-10' },
    ];

    const consolidado = consolidarFerias({ periodosAquisitivos: periodos, ferias, ajustes });
    assert.equal(consolidado.saldoAtual, 15); // 30 - 8 + 3 - 10 = 15
    assert.equal(consolidado.periodos[0].direito_liquido, 25);

    const bundle360 = montarMilitar360Bundle({
      militar: { id: 'm1', nome_completo: 'Teste', posto_graduacao: 'Sd BM' },
      periodosAquisitivos: periodos,
      ferias,
      ajustesSaldoFerias: ajustes,
    });
    assert.equal(bundle360.ferias.saldoAtual, 15);
    assert.equal(bundle360.ferias.periodos[0].direito_liquido, 25);
  });

  it('10. RegistroLivroModal usa dias da fração (nunca infla fração de 15d para 30d)', () => {
    const modal = read('src/components/ferias/RegistroLivroModal.jsx');
    assert.match(modal, /const baseDiasFracao = diasFeriasPrevistos > 0 \? diasFeriasPrevistos : baseDiasOperacional;/);
    assert.match(modal, /const diasBaseGozo = precisaAjusteDesconto \? saldoUtilizavelPeriodo : baseDiasFracao;/);
    assert.match(modal, /const diasFracaoAtual = Number\(eventoBase\?\.dias \|\| ferias\?\.dias \|\| baseDiasFracao\);/);
  });

  it('11. AjustesSaldoFerias exige seleção de militar antes do período, tem busca e bloqueia cancelamento de desconto_ferias', () => {
    const page = read('src/pages/AjustesSaldoFerias.jsx');
    assert.match(page, /function MilitarCombobox/);
    assert.match(page, /disabled=\{!form\.militar_id\}/);
    assert.match(page, /isPeriodoDisponivelOperacional/);
    assert.match(page, /isAjusteCancelavelManual/);
    assert.match(page, /formatarPublicacaoAjuste/);
    assert.match(page, /Reverter via BG/);
  });

  it('12. Motor operacional calcula exatamente o saldo após crédito, débito e férias fracionadas', () => {
    const periodo = { id: 'pa1', militar_id: 'm1', ano_referencia: '2025/2026', dias_direito: 30 };
    const ajustes = [
      { id: 'a1', militar_id: 'm1', periodo_aquisitivo_id: 'pa1', tipo: 'debito', dias: 8, status: 'ativo', origem: 'desconto_ferias' },
      { id: 'a2', militar_id: 'm1', periodo_aquisitivo_id: 'pa1', tipo: 'credito', dias: 2, status: 'ativo', origem: 'manual' },
      { id: 'a3', militar_id: 'm1', periodo_aquisitivo_id: 'pa1', tipo: 'debito', dias: 5, status: 'cancelado', origem: 'manual' },
    ];
    const ferias = [
      { id: 'f1', militar_id: 'm1', periodo_aquisitivo_id: 'pa1', dias: 12, status: 'Gozada' },
      { id: 'f2', militar_id: 'm1', periodo_aquisitivo_id: 'pa1', dias: 6, status: 'Prevista' },
    ];
    const saldo = calcularSaldoOperacionalPeriodoComTodosAjustes({ periodo, ajustes, ferias });
    assert.equal(saldo.direito_liquido, 24);
    assert.equal(saldo.dias_gozados, 12);
    assert.equal(saldo.dias_previstos, 6);
    assert.equal(saldo.saldo_restante, 6);
  });
});