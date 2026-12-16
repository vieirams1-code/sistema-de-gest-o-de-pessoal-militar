export const TIPO_TRABALHO_PROFISSIONAL = 'Trabalho Profissional de Interesse da Corporação';

export const CLASSIFICACOES_FOLHA_OFICIAIS = {
  automatico: 'Pelo tipo da publicação',
  trabalho_profissional: TIPO_TRABALHO_PROFISSIONAL,
  punicao: 'Punição disciplinar',
  elogio_bravura: 'Elogio por ação de bravura',
  elogio_meritorio: 'Elogio por ação meritória',
  curso: 'Curso de Extensão ou Especialização',
  fora_da_folha: 'Fora da folha de oficiais',
};

export function publicacaoClassificadaComoPunicao(registro) {
  const classificacao = registro.folha_oficiais_classificacao;
  if (classificacao && classificacao !== 'automatico') return classificacao === 'punicao';
  const tipo = registro.tipo_registro || registro.tipo;
  const categoria = tipo === 'Registro de Publicação DOEMS' ? registro.subtipo_geral : tipo;
  return ['Punição', 'Punição disciplinar'].includes(categoria);
}
