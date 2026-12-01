import { COLUNAS, valoresLinha, nomeArquivo } from '@/services/planoAnualFeriasDocumentoService';
import { abreviarPostoGraduacao } from '@/components/folha-alteracoes/postoGraduacao.js';

// O PDF não imprime a coluna "Saída e Retorno em Livro" (permanece apenas no Excel).
const INDICE_COLUNA_LIVRO = 8;
const COLUNAS_PDF = COLUNAS.filter((_, indice) => indice !== INDICE_COLUNA_LIVRO);
const valoresLinhaPdf = (item) => valoresLinha(item).filter((_, indice) => indice !== INDICE_COLUNA_LIVRO);

// Proporções originais das colunas do modelo padrão (paisagem A4), sem a coluna do livro.
const LARGURAS_COLUNAS = [9, 24, 39, 23, 17, 36, 36, 23, 32];

const CABECALHO = [
  { src: '/cabecalhos/bombeiro-militar.jpg', alinhamento: 'esquerda' },
  { src: '/cabecalhos/governo-ms.jpg', alinhamento: 'direita' },
];

const AZUL = [23, 55, 100];

const MESES_ASSINATURA = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

function formatarDataAssinatura(valor) {
  const data = String(valor || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return '';
  const [ano, mes, dia] = data.slice(0, 10).split('-');
  return dia + ' de ' + MESES_ASSINATURA[Number(mes) - 1] + ' de ' + ano;
}

function textoLinhaSignatario(assinatura = {}) {
  const postoAbreviado = abreviarPostoGraduacao(assinatura.posto);
  return [assinatura.nome, postoAbreviado, assinatura.quadro].filter(Boolean).join(' - ');
}

function textoLocalEData(assinatura = {}) {
  const local = String(assinatura.cidade || '').trim() || '__________________________';
  const data = formatarDataAssinatura(assinatura.data) || '______ de ______________________ de ________';
  return local + ', ' + data + '.';
}

function carregarImagem(src) {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') {
      resolve(null);
      return;
    }
    const imagem = new Image();
    imagem.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = imagem.naturalWidth;
        canvas.height = imagem.naturalHeight;
        canvas.getContext('2d').drawImage(imagem, 0, 0);
        resolve({
          dataUrl: canvas.toDataURL('image/jpeg', 0.92),
          proporcao: imagem.naturalWidth / imagem.naturalHeight,
        });
      } catch {
        resolve(null);
      }
    };
    imagem.onerror = () => resolve(null);
    imagem.src = src;
  });
}

function textoLotacoes(plano) {
  const lista = plano.lotacoesLista || [];
  if (!lista.length) return 'LOTAÇÕES: TODAS AS AUTORIZADAS';
  if (lista.length === 1) return 'LOTAÇÃO: ' + lista[0].toUpperCase();
  return 'LOTAÇÕES: ' + lista.join('  •  ').toUpperCase();
}

function textoLotacoesCurto(plano) {
  const lista = plano.lotacoesLista || [];
  if (!lista.length) return 'TODAS AS LOTAÇÕES';
  if (lista.length === 1) return lista[0].toUpperCase();
  return lista.length + ' UNIDADES';
}

export async function exportarPlanoPDF(plano, assinatura = {}) {
  const { jsPDF } = await import('jspdf');
  const imagens = await Promise.all(CABECALHO.map((item) => carregarImagem(item.src)));
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const largura = pdf.internal.pageSize.getWidth();
  const altura = pdf.internal.pageSize.getHeight();
  const margem = 8;
  const conteudo = largura - margem * 2;
  const totalLargura = LARGURAS_COLUNAS.reduce((total, n) => total + n, 0);
  const escala = conteudo / totalLargura;
  const larguras = LARGURAS_COLUNAS.map((n) => n * escala);
  let y = margem;

  const desenharCabecalho = (compacto = false) => {
    const alturaImagem = compacto ? 9 : 15;
    imagens.forEach((imagem, indice) => {
      if (!imagem) return;
      const larguraImagem = Math.min(alturaImagem * imagem.proporcao, conteudo / 2 - 8);
      const alturaFinal = larguraImagem / imagem.proporcao;
      const x = CABECALHO[indice].alinhamento === 'direita'
        ? largura - margem - larguraImagem
        : margem;
      pdf.addImage(imagem.dataUrl, 'JPEG', x, margem, larguraImagem, alturaFinal);
    });

    const centro = largura / 2;
    if (compacto) {
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9);
      pdf.setTextColor(...AZUL);
      pdf.text('PLANO DE FÉRIAS ' + plano.ano, centro, margem + 4, { align: 'center' });
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(6.6);
      pdf.setTextColor(80, 90, 100);
      pdf.text(textoLotacoesCurto(plano), centro, margem + 8, { align: 'center' });
      y = margem + alturaImagem + 3;
    } else {
      const topoTitulo = margem + alturaImagem + 7;
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(13);
      pdf.setTextColor(...AZUL);
      pdf.text('PLANO DE FÉRIAS REGULAMENTARES DOS OFICIAIS E PRAÇAS', centro, topoTitulo, { align: 'center' });
      pdf.setFontSize(9.5);
      pdf.text('ANO ' + plano.ano, centro, topoTitulo + 6, { align: 'center' });
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.4);
      pdf.setTextColor(70, 80, 92);
      pdf.text(textoLotacoes(plano), centro, topoTitulo + 11, { align: 'center', maxWidth: conteudo });
      pdf.text('Emitido em ' + new Date().toLocaleDateString('pt-BR'), centro, topoTitulo + 15, { align: 'center' });
      y = topoTitulo + 19;
    }

    pdf.setDrawColor(...AZUL);
    pdf.setLineWidth(0.5);
    pdf.line(margem, y, largura - margem, y);
    y += 4;
  };

  const novaPagina = () => {
    pdf.addPage();
    y = margem;
    desenharCabecalho(true);
  };

  const cabecalhoTabela = () => {
    pdf.setFillColor(224, 231, 240);
    pdf.rect(margem, y, conteudo, 9, 'F');
    pdf.setTextColor(24, 42, 64);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.2);
    let x = margem;
    COLUNAS_PDF.forEach((coluna, i) => {
      pdf.text(pdf.splitTextToSize(coluna, larguras[i] - 2), x + 1, y + 3.2);
      x += larguras[i];
    });
    pdf.setDrawColor(150, 165, 185);
    pdf.setLineWidth(0.2);
    pdf.rect(margem, y, conteudo, 9);
    let divisor = margem;
    larguras.slice(0, -1).forEach((larguraColuna) => {
      divisor += larguraColuna;
      pdf.line(divisor, y, divisor, y + 9);
    });
    y += 9;
  };

  const faixaMes = (mes) => {
    if (y > altura - 34) novaPagina();
    pdf.setFillColor(...AZUL);
    pdf.rect(margem, y, conteudo, 7.5, 'F');
    pdf.setTextColor(255, 255, 255);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9.5);
    pdf.text(mes.nome.toUpperCase() + ' / ' + plano.ano, margem + 3, y + 5.1);
    y += 7.5;
    cabecalhoTabela();
  };

  const linha = (valores, alternada) => {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(6.4);
    const quebrados = valores.map((valor, i) => pdf.splitTextToSize(String(valor ?? ''), larguras[i] - 2));
    const linhasMax = Math.max(1, ...quebrados.map((partes) => partes.length));
    const alturaLinha = Math.max(7, 2.6 + linhasMax * 3.2);
    if (y + alturaLinha > altura - 16) return false;
    if (alternada) {
      pdf.setFillColor(244, 247, 250);
      pdf.rect(margem, y, conteudo, alturaLinha, 'F');
    }
    pdf.setDrawColor(207, 214, 224);
    pdf.setLineWidth(0.15);
    pdf.rect(margem, y, conteudo, alturaLinha);
    pdf.setTextColor(32, 45, 60);
    let x = margem;
    quebrados.forEach((partes, i) => {
      if (i) pdf.line(x, y, x, y + alturaLinha);
      pdf.text(partes, x + 1, y + 3.4);
      x += larguras[i];
    });
    y += alturaLinha;
    return true;
  };

  const linhaVazia = () => {
    if (y + 7 > altura - 16) novaPagina();
    pdf.setDrawColor(207, 214, 224);
    pdf.setLineWidth(0.15);
    pdf.rect(margem, y, conteudo, 7);
    pdf.setFont('helvetica', 'italic');
    pdf.setFontSize(6.8);
    pdf.setTextColor(110, 120, 132);
    pdf.text('SEM LANÇAMENTOS', largura / 2, y + 4.4, { align: 'center' });
    y += 7;
  };

  const rodape = () => {
    const total = pdf.getNumberOfPages();
    for (let pagina = 1; pagina <= total; pagina += 1) {
      pdf.setPage(pagina);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7);
      pdf.setTextColor(90, 90, 90);
      pdf.text(
        'Plano de Férias ' + plano.ano + ' | Emissão: ' + new Date().toLocaleDateString('pt-BR'),
        margem,
        altura - 5,
      );
      pdf.text('Página ' + pagina + '/' + total, largura - margem, altura - 5, { align: 'right' });
    }
  };

  desenharCabecalho();
  plano.meses.forEach((mes) => {
    faixaMes(mes);
    if (!mes.linhas.length) {
      linhaVazia();
    } else {
      mes.linhas.forEach((item, index) => {
        if (!linha(valoresLinhaPdf(item), index % 2 === 0)) {
          novaPagina();
          faixaMes(mes);
          linha(valoresLinhaPdf(item), index % 2 === 0);
        }
      });
    }
    y += 4;
  });

  if (y > altura - 56) novaPagina();
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9);
  pdf.setTextColor(...AZUL);
  pdf.text('OBSERVAÇÕES GERAIS', margem, y);
  y += 4;
  pdf.setDrawColor(180, 188, 198);
  pdf.setLineWidth(0.2);
  pdf.rect(margem, y, conteudo, 16);
  y += 26;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.setTextColor(32, 45, 60);
  pdf.text(textoLocalEData(assinatura), margem, y);
  y += 10;
  pdf.text('____________________________________________', margem, y);
  y += 5;
  pdf.setFont('helvetica', 'bold');
  pdf.text(textoLinhaSignatario(assinatura), margem, y);
  y += 4.5;
  pdf.setFont('helvetica', 'normal');
  pdf.text('Matrícula: ' + (assinatura.matricula || ''), margem, y);
  rodape();
  pdf.save(nomeArquivo(plano, 'pdf'));
}