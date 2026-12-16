import test from 'node:test';
import assert from 'node:assert/strict';
import { montarHistoricoFolhaOficiais, montarPeriodoSemestreOficiais, postoContaComoOficial } from './folhaOficiais.js';

const militar = { id: 'militar', posto_graduacao: 'Aspirante a Oficial' };
const semestre = { militar, dataInicial: '2026-07-01', dataFinal: '2026-12-31', dataEmissao: '2027-01-05' };

function bg(id, tipo, dados = {}) {
  return {
    id,
    tipo,
    militar_id: militar.id,
    origem_fonte: 'PublicacaoExOfficio',
    numero_bg: '100',
    data_bg: '2026-07-01',
    texto_publicacao: `Ato ${id}`,
    ...dados,
  };
}

test('Aspirante conta na folha de oficiais e nas punições publicadas nessa condição', () => {
  for (const posto of ['Aspirante', 'Aspirante a Oficial', 'ASP Oficial', 'Tenente-Coronel']) {
    assert.equal(postoContaComoOficial(posto), true, posto);
  }
  assert.equal(postoContaComoOficial('Subtenente'), false);

  const { secoes, pendencias } = montarHistoricoFolhaOficiais({
    ...semestre,
    registros: [
      bg('aspirante', 'Punição', { militar_posto: 'Aspirante' }),
      bg('praca', 'Punição', { militar_posto: 'Aspirante', folha_oficiais_posto_punicao: 'Subtenente' }),
      bg('posto-a-conferir', 'Punição'),
    ],
  });
  assert.deepEqual(secoes[1].eventos.map(({ id }) => id), ['aspirante']);
  assert.deepEqual(pendencias.map(({ registro }) => registro.id), ['posto-a-conferir']);
});

test('O semestre considera as datas do BG e do DOEMS e ignora datas do fato e do cadastro', () => {
  assert.deepEqual(montarPeriodoSemestreOficiais('2026', '2'), {
    dataInicial: '2026-07-01', dataFinal: '2026-12-31', descricaoSelecao: '2º SEMESTRE DE 2026', valido: true,
  });
  const { secoes } = montarHistoricoFolhaOficiais({
    ...semestre,
    registros: [
      bg('dia-inicial', 'Curso de Extensão ou Especialização', { curso_data_fim: '2026-06-30' }),
      bg('antes', 'Curso de Extensão ou Especialização', { data_bg: '2026-06-30', curso_data_fim: '2026-07-01' }),
      bg('sem-boletim', 'Curso de Extensão ou Especialização', { data_bg: '', data_registro: '2026-09-01' }),
      bg('sem-data-doems', 'Registro de Publicação DOEMS', {
        subtipo_geral: 'Curso de Extensão ou Especialização', doems_edicao_numero: '12.341', data_registro: '2026-10-01',
      }),
      bg('dia-final', 'Registro de Publicação DOEMS', {
        subtipo_geral: 'Curso de Extensão ou Especialização', doems_edicao_numero: 'DOEMS nº 12.345',
        data_publicacao: '2026-12-31', data_bg: '2027-01-02',
      }),
    ],
  });
  assert.deepEqual(secoes[3].eventos.map(({ id }) => id), ['dia-inicial', 'dia-final']);
  assert.equal(secoes[3].eventos[1].referenciaBoletim, 'DOEMS nº 12.345, de 31/12/2026');
});

test('Elogios exigem enquadramento, e somente correções publicadas produzem efeito na folha', () => {
  const elogio = bg('elogio', 'Elogio Individual', { folha_oficiais_classificacao: 'elogio_bravura' });
  const { secoes, pendencias } = montarHistoricoFolhaOficiais({
    ...semestre,
    registros: [
      elogio,
      { ...elogio },
      bg('generico', 'Elogio Individual'),
      bg('outro-militar', 'Elogio Individual', { militar_id: 'outro', folha_oficiais_classificacao: 'elogio_meritorio' }),
      bg('trabalho', 'Trabalho Profissional de Interesse da Corporação'),
      bg('trabalho-ativo', 'Trabalho Profissional de Interesse da Corporação', { trabalho_profissional_titulo: 'Título do trabalho' }),
      bg('apostila', 'Apostila', {
        numero_bg: '102', data_bg: '2026-07-03', publicacao_referencia_id: 'elogio',
        texto_errado: 'Ato elogio', texto_novo: 'Ato com texto corrigido',
      }),
      bg('cancelamento', 'Tornar sem Efeito', { publicacao_referencia_id: 'trabalho', data_bg: '2026-08-01' }),
      bg('cancelamento-pendente', 'Tornar sem Efeito', { publicacao_referencia_id: 'elogio', data_bg: '' }),
    ],
  });
  assert.deepEqual(secoes[0].eventos.map(({ id, texto }) => [id, texto]), [['trabalho-ativo', 'Título do trabalho\nAto trabalho-ativo']]);
  assert.equal(secoes[2].eventos.length, 1);
  assert.equal(secoes[2].eventos[0].texto, 'Ato com texto corrigido');
  assert.match(secoes[2].eventos[0].referenciaBoletim, /Apostila no BG nº 102/);
  assert.deepEqual(pendencias.map(({ registro }) => registro.id), ['generico']);
});
