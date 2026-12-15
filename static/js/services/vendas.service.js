import { ehAdmin, enviarEvento } from '../auth.js';


function gerarUUID() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c =>
    (+c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (+c / 4)))).toString(16)
  );
}




/* =========================================================
   SERVIÇO — registrar e remover vendas
   ========================================================= */
import { state } from '../state.js';
import { TAMANHOS, METODOS_PAGAMENTO } from '../config.js';
import { calcularTotais, calcularTaxaComposta, descricaoComposicao } from './calculos.js';
import { getTaxaImpostoDaVenda, setUltimaTaxaImposto } from './imposto.js';
import { getEstoque, ajustarEstoque } from '../db/estoque.repo.js';
import { dbPut, dbGet, dbDelete } from '../db/indexeddb.js';   // ← dbAdd → dbPut
import { socket } from '../socket.js';                          // ← NOVO
import { num2, fmtKg } from '../utils/format.js';
import { renderPainelHoje, atualizarInfoHoje } from '../ui/painel.js';
import { mostrarTela } from '../ui/navegacao.js';
import { renderEstoque } from '../ui/estoque.ui.js';
import { renderHistorico } from '../ui/historico.ui.js';

export async function registrarVenda() {
  try {
    const gramas = parseFloat(document.getElementById('qtdGramas').value) || 0;
    const valorBruto = parseFloat(document.getElementById('valorVendaInput').value) || 0;

    if (!state.materialSel || state.tamanhoSel === null) {
      alert('Selecione o material e o tamanho.');
      return;
    }
    if (gramas <= 0) {
      alert('Informe a quantidade em gramas.');
      return;
    }
    if (state.metodoPagamentoSel === null) {
      alert('Selecione a forma de pagamento.');
      return;
    }
    if (valorBruto <= 0) {
      alert('Informe o valor da venda.');
      return;
    }

    const kg = gramas / 1000;
    const est = await getEstoque(state.materialSel.id, state.tamanhoSel);
    const metodo = METODOS_PAGAMENTO[state.metodoPagamentoSel];
    if (!metodo) {
      alert('Método de pagamento inválido.');
      return;
    }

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
      id: gerarUUID(),
      data: Date.now(),
      materialId: state.materialSel.id,
      material: state.materialSel.nome,
      tamanhoIdx: state.tamanhoSel,
      tamanho: TAMANHOS[state.tamanhoSel],
      comprimento: state.materialSel.comprimentos[state.tamanhoSel],
      gramas,
      kg: Math.round(kg * 1000) / 1000,
      custoKg: est.custo,
      custoTotal: calc.custoTotal,
      metodoPagamento: metodo.id,
      metodoPagamentoNome: metodo.nome,
      metodoPagamentoDescricao: descricaoPagamento,
      taxaPercentual: taxaMetodoPct,
      composicao: metodo.ehCombinado ? { ...state.composicao } : null,
      taxaImpostoPercentual: taxaImposto,
      impostoValor: calc.impostoValor,
      valorBruto: num2(valorBruto),
      taxaValor: calc.taxaValor,
      valorLiquido: calc.valorLiquido,
      lucro: calc.lucro
    };

    await enviarEvento('registrar_venda', venda);

    setUltimaTaxaImposto(taxaImposto);

    const inpValor = document.getElementById('valorVendaInput');
    inpValor.value = '';
    inpValor.readOnly = false;
    document.getElementById('qtdGramas').value = '';
    state.metodoPagamentoSel = null;

    await renderPainelHoje();
    await atualizarInfoHoje();
    mostrarTela(1);
  } catch (e) {
    console.error('[registrarVenda]', e);
    alert('Erro ao registrar venda: ' + (e?.message || e));
  }
}


export async function removerVenda(id) {
  if (!ehAdmin()) return;
  const venda = await dbGet('vendas', id);
  if (!venda) return;
  if (!confirm(`Remover esta venda?\n\n${venda.material} — ${venda.tamanho}\n${fmtKg(venda.kg)} kg\n\nO estoque será devolvido.`)) return;

  try {
    await enviarEvento('remover_venda', { id });
  } catch (e) { alert(e.message); return; }

  await renderPainelHoje();
  await atualizarInfoHoje();
  if (state.abaAtual === 'estoque')   await renderEstoque();
  if (state.abaAtual === 'historico') await renderHistorico();
}