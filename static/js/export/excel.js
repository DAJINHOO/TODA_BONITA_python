/* =========================================================
   EXPORTAÇÃO — Excel via SheetJS
   ========================================================= */
import { getVendas, filtrarPorPeriodo } from '../db/vendas.repo.js';
import { fmtRS, num2 } from '../utils/format.js';

export function rotuloPeriodo(per) {
  return { hoje: 'Hoje', semana: 'Últimos 7 dias', mes: 'Últimos 30 dias', tudo: 'Completo' }[per] || per;
}

export async function exportarExcel(periodo = 'tudo') {
  const todas = await getVendas();
  const vendas = filtrarPorPeriodo(todas, periodo).sort((a, b) => a.data - b.data);

  if (vendas.length === 0) {
    alert('Nenhuma venda no período selecionado.');
    return;
  }

  const linhas = [];
  linhas.push(['RELATÓRIO DE VENDAS — CABELOS']);
  linhas.push(['Período:', rotuloPeriodo(periodo)]);
  linhas.push(['Gerado em:', new Date().toLocaleString('pt-BR')]);
  linhas.push([]);

  const cabecalho = [
    '#', 'Data/Hora', 'Material', 'Tamanho', 'Comprimento (cm)', 'Qtd (g)', 'Qtd (kg)',
    'Custo/kg (R$)', 'Custo Total (R$)',
    'Método Pagto', 'Taxa (%)',
    'Valor Bruto (R$)', 'Taxa (R$)', 'Valor Líquido (R$)',
    'Imposto (%)', 'Imposto (R$)',
    'Lucro (R$)'
  ];
  linhas.push(cabecalho);

  vendas.forEach((v, i) => {
    linhas.push([
      i + 1,
      new Date(v.data).toLocaleString('pt-BR'),
      v.material,
      v.tamanho,
      v.comprimento,
      v.gramas,
      Number(v.kg.toFixed(3)),
      v.custoKg ?? 0,
      v.custoTotal ?? 0,
      v.metodoPagamentoDescricao ?? v.metodoPagamentoNome ?? '—',
      v.taxaPercentual ?? 0,
      v.valorBruto ?? 0,
      v.taxaValor ?? 0,
      v.valorLiquido ?? 0,
      v.taxaImpostoPercentual ?? 0,
      v.impostoValor ?? 0,
      v.lucro ?? 0
    ]);
  });

  const totalG       = vendas.reduce((s, v) => s + v.gramas, 0);
  const totalKg      = Number(vendas.reduce((s, v) => s + v.kg, 0).toFixed(3));
  const totalCusto   = num2(vendas.reduce((s, v) => s + (v.custoTotal ?? 0), 0));
  const totalBruto   = num2(vendas.reduce((s, v) => s + (v.valorBruto ?? 0), 0));
  const totalTaxa    = num2(vendas.reduce((s, v) => s + (v.taxaValor ?? 0), 0));
  const totalLiq     = num2(vendas.reduce((s, v) => s + (v.valorLiquido ?? 0), 0));
  const totalImposto = num2(vendas.reduce((s, v) => s + (v.impostoValor ?? 0), 0));
  const totalLucro   = num2(vendas.reduce((s, v) => s + (v.lucro ?? 0), 0));

  linhas.push([]);
  linhas.push([
    '', '', '', '', '', totalG, totalKg,
    '', totalCusto,
    '', '',
    totalBruto, totalTaxa, totalLiq,
    '', totalImposto,
    totalLucro
  ]);
  linhas.push([]);
  linhas.push(['TOTAIS DO PERÍODO']);
  linhas.push(['Total de vendas:', vendas.length]);
  linhas.push(['Total em kg:', totalKg]);
  linhas.push(['Faturamento bruto:', 'R$ ' + fmtRS(totalBruto)]);
  linhas.push(['Taxas pagas:', 'R$ ' + fmtRS(totalTaxa)]);
  linhas.push(['Valor líquido recebido:', 'R$ ' + fmtRS(totalLiq)]);
  linhas.push(['Impostos pagos:', 'R$ ' + fmtRS(totalImposto)]);
  linhas.push(['Custo total dos produtos:', 'R$ ' + fmtRS(totalCusto)]);
  linhas.push(['LUCRO LÍQUIDO:', 'R$ ' + fmtRS(totalLucro)]);

  const ws = XLSX.utils.aoa_to_sheet(linhas);
  ws['!cols'] = [
    { wch: 5 }, { wch: 20 }, { wch: 26 }, { wch: 13 }, { wch: 16 },
    { wch: 11 }, { wch: 11 },
    { wch: 14 }, { wch: 15 },
    { wch: 15 }, { wch: 10 },
    { wch: 15 }, { wch: 12 }, { wch: 16 },
    { wch: 12 }, { wch: 14 },
    { wch: 13 }
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Vendas');

  const agora = new Date();
  const dataStr = agora.toISOString().slice(0, 10);
  const horaStr = `${agora.getHours()}h${String(agora.getMinutes()).padStart(2, '0')}`;
  XLSX.writeFile(wb, `vendas_cabelos_${periodo}_${dataStr}_${horaStr}.xlsx`);
}