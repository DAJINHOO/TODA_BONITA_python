/* =========================================================
   SERVIÇO — registrar e remover vendas
   ========================================================= */
import { state } from '../state.js';
import { TAMANHOS, METODOS_PAGAMENTO } from '../config.js';
import { calcularTotais, calcularTaxaComposta, descricaoComposicao } from './calculos.js';
import { getTaxaImpostoDaVenda, setUltimaTaxaImposto } from './imposto.js';
import { getEstoque, ajustarEstoque } from '../db/estoque.repo.js';
import { dbAdd, dbGet, dbDelete } from '../db/indexeddb.js';
import { num2, fmtKg } from '../utils/format.js';
import { renderPainelHoje, atualizarInfoHoje } from '../ui/painel.js';
import { mostrarTela } from '../ui/navegacao.js';
import { renderEstoque } from '../ui/estoque.ui.js';
import { renderHistorico } from '../ui/historico.ui.js';

export async function registrarVenda() {
  const gramas = parseFloat(document.getElementById('qtdGramas').value) || 0;
  const valorBruto = parseFloat(document.getElementById('valorVendaInput').value) || 0;

  if (gramas <= 0 || !state.materialSel || state.tamanhoSel === null) return;
  if (state.metodoPagamentoSel === null) return;
  if (valorBruto <= 0) { alert('Informe o valor da venda.'); return; }

  const kg = gramas / 1000;
  const est = await getEstoque(state.materialSel.id, state.tamanhoSel);
  const metodo = METODOS_PAGAMENTO[state.metodoPagamentoSel];

  if (est.kg < kg) {
    const msg = `⚠️ Estoque insuficiente!\n\n` +
                `Disponível: ${fmtKg(est.kg)} kg\n` +
                `Vendendo:   ${fmtKg(kg)} kg\n\n` +
                `Deseja registrar mesmo assim? (o estoque ficará negativo)`;
    if (!confirm(msg)) return;
  }

  const taxaImposto = getTaxaImpostoDaVenda();
  const taxaMetodoPct = metodo.ehCombinado
    ? calcularTaxaComposta(state.composicao, METODOS_PAGAMENTO)
    : metodo.taxa;
  const descricaoPagamento = metodo.ehCombinado
    ? descricaoComposicao(state.composicao, METODOS_PAGAMENTO)
    : metodo.nome;

  const calc = calcularTotais({
    valorBruto,
    taxaMetodoPct,
    taxaImpostoPct: taxaImposto,
    kg,
    custoKg: est.custo
  });

  const venda = {
    data: Date.now(),
    materialId: state.materialSel.id,
    material: state.materialSel.nome,
    tamanhoIdx: state.tamanhoSel,
    tamanho: TAMANHOS[state.tamanhoSel],
    comprimento: state.materialSel.comprimentos[state.tamanhoSel],
    gramas,
    kg: Math.round(kg * 1000) / 1000,
    // Custo
    custoKg: est.custo,
    custoTotal: calc.custoTotal,
    // Pagamento
    metodoPagamento: metodo.id,
    metodoPagamentoNome: metodo.nome,
    metodoPagamentoDescricao: descricaoPagamento,
    taxaPercentual: taxaMetodoPct,
    composicao: metodo.ehCombinado ? { ...state.composicao } : null,
    // Imposto (desta venda)
    taxaImpostoPercentual: taxaImposto,
    impostoValor: calc.impostoValor,
    // Valores
    valorBruto: num2(valorBruto),
    taxaValor: calc.taxaValor,
    valorLiquido: calc.valorLiquido,
    lucro: calc.lucro
  };

  await dbAdd('vendas', venda);
  await ajustarEstoque(state.materialSel.id, state.tamanhoSel, -kg);

  setUltimaTaxaImposto(taxaImposto);

  // reset (mantém composicao como sugestão para a próxima venda)
  document.getElementById('qtdGramas').value = '';
  document.getElementById('valorVendaInput').value = '';
  state.metodoPagamentoSel = null;

  await renderPainelHoje();
  await atualizarInfoHoje();
  mostrarTela(1);
}

export async function removerVenda(id) {
  const venda = await dbGet('vendas', id);
  if (!venda) return;
  if (!confirm(`Remover esta venda?\n\n${venda.material} — ${venda.tamanho}\n${fmtKg(venda.kg)} kg\n\nO estoque será devolvido.`)) return;

  await dbDelete('vendas', id);
  await ajustarEstoque(venda.materialId, venda.tamanhoIdx, venda.kg);

  await renderPainelHoje();
  await atualizarInfoHoje();
  if (state.abaAtual === 'estoque')   await renderEstoque();
  if (state.abaAtual === 'historico') await renderHistorico();
}