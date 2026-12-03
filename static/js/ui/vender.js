/* =========================================================
   UI — wizard de venda (telas 1 a 5)
   ========================================================= */
import { state } from '../state.js';
import { PRODUTOS, TAMANHOS, METODOS_PAGAMENTO } from '../config.js';
import { getEstoque } from '../db/estoque.repo.js';
import { getUltimaTaxaImposto, getTaxaImpostoDaVenda } from '../services/imposto.js';
import {
  calcularTotais,
  calcularTaxaComposta,
  somaComposicao,
  descricaoComposicao
} from '../services/calculos.js';
import { fmtKg, fmtRS } from '../utils/format.js';
import { mostrarTela } from './navegacao.js';

/* --------- Tela 1 — materiais --------- */
export function renderMateriais() {
  document.getElementById('gridMateriais').innerHTML = PRODUTOS.map(p => `
    <button class="card-material" onclick="escolherMaterial(${p.id})">
      <span class="emoji">${p.emoji}</span>
      <span class="nome">${p.nome}</span>
      <span class="info">${p.comprimentos.join('cm · ')}cm</span>
    </button>
  `).join('');
}

export function escolherMaterial(id) {
  state.materialSel = PRODUTOS.find(p => p.id === id);
  state.tamanhoSel = null;
  state.metodoPagamentoSel = null;
  document.getElementById('nomeMaterialTela2').textContent = state.materialSel.nome;
  renderTamanhos();
  mostrarTela(2);
}

/* --------- Tela 2 — tamanhos --------- */
function renderTamanhos() {
  document.getElementById('gridTamanhos').innerHTML = TAMANHOS.map((t, i) => `
    <button class="card-tamanho" onclick="escolherTamanho(${i})">
      <div class="tam">${t}</div>
      <div class="val">${state.materialSel.comprimentos[i]} cm</div>
      <div class="un">COMPRIMENTO</div>
    </button>
  `).join('');
}

export async function escolherTamanho(i) {
  state.tamanhoSel = i;
  state.metodoPagamentoSel = null;
  document.getElementById('rMat').textContent = state.materialSel.nome;
  document.getElementById('rTam').textContent = TAMANHOS[i];
  document.getElementById('rComprimento').textContent = state.materialSel.comprimentos[i];

  const input = document.getElementById('qtdGramas');
  input.value = '';
  await atualizarPreview();
  mostrarTela(3);
  setTimeout(() => input.focus(), 250);
}

/* --------- Tela 3 — quantidade --------- */
export function addGramas(g) {
  const input = document.getElementById('qtdGramas');
  const atual = parseFloat(input.value) || 0;
  input.value = atual + g;
  atualizarPreview();
}

export async function atualizarPreview() {
  const gramas = parseFloat(document.getElementById('qtdGramas').value) || 0;
  const kg = gramas / 1000;

  document.getElementById('rKg').textContent = fmtKg(kg);
  document.getElementById('btnProximo').disabled = !(gramas > 0);

  if (state.materialSel && state.tamanhoSel !== null) {
    const est = await getEstoque(state.materialSel.id, state.tamanhoSel);
    const el = document.getElementById('rEstoqueAtual');
    el.textContent = fmtKg(est.kg) + ' kg';
    el.style.color = (est.kg - kg) < 0 ? '#e63946' : '#2a9d8f';
  }
}

/* --------- Tela 4 — pagamento --------- */
export function irParaPagamento() {
  const gramas = parseFloat(document.getElementById('qtdGramas').value) || 0;
  if (gramas <= 0) return;
  renderPagamento();
  mostrarTela(4);
}

function renderPagamento() {
  document.getElementById('gridPagamento').innerHTML = METODOS_PAGAMENTO.map((m, i) => {
    let taxaLabel;
    if (m.ehCombinado) {
      taxaLabel = 'Escolha a divisão';
    } else if (m.taxa === 0) {
      taxaLabel = 'Sem taxa';
    } else {
      taxaLabel = `- ${m.taxa.toString().replace('.', ',')}%`;
    }
    return `
      <button class="card-pagamento ${state.metodoPagamentoSel === i ? 'selecionado' : ''}" onclick="escolherPagamento(${i})">
        <div class="emoji">${m.emoji}</div>
        <div class="nome">${m.nome}</div>
        <div class="taxa ${m.classe}">${taxaLabel}</div>
      </button>
    `;
  }).join('');
}

export async function escolherPagamento(i) {
  state.metodoPagamentoSel = i;
  const metodo = METODOS_PAGAMENTO[i];

  if (metodo.ehCombinado) {
    // Se for a primeira vez, sugere 50/50 Pix + Crédito.
    if (somaComposicao(state.composicao) === 0) {
      state.composicao = { avista: 0, pix: 50, debito: 0, credito: 50 };
    }
    renderComposicao();
    mostrarTela('4b');
    return;
  }

  await prepararTela5();
}

/* --------- Tela 4b — composição --------- */
export function renderComposicao() {
  const combinaveis = METODOS_PAGAMENTO.filter(m => !m.ehCombinado);

  document.getElementById('rMat4b').textContent = state.materialSel.nome;
  document.getElementById('rTam4b').textContent = TAMANHOS[state.tamanhoSel];
  document.getElementById('rComprimento4b').textContent = state.materialSel.comprimentos[state.tamanhoSel];

  document.getElementById('gridComposicao').innerHTML = combinaveis.map(m => `
    <div class="card-composicao">
      <div class="emoji">${m.emoji}</div>
      <div class="nome">${m.nome}</div>
      <div class="taxa-info">Taxa ${m.taxa.toString().replace('.', ',')}%</div>
      <input type="number" class="input-pct"
             value="${Number(state.composicao[m.id]) || 0}"
             min="0" max="100" step="1"
             data-id="${m.id}"
             oninput="atualizarComposicao(event)">
      <span class="pct-symbol">%</span>
    </div>
  `).join('');

  atualizarResumoComposicao();
}

export function atualizarComposicao(event) {
  const id = event.target.dataset.id;
  const v = Math.max(0, Math.min(100, parseFloat(event.target.value) || 0));
  state.composicao[id] = v;
  atualizarResumoComposicao();
}

function atualizarResumoComposicao() {
  const soma = somaComposicao(state.composicao);
  const taxa = calcularTaxaComposta(state.composicao, METODOS_PAGAMENTO);
  const ok = Math.abs(soma - 100) < 0.01;

  const elSoma = document.getElementById('somaComposicao');
  elSoma.textContent = `${soma}%`;
  elSoma.style.color = ok ? '#2a9d8f' : '#e63946';

  const elTaxa = document.getElementById('taxaComposicao');
  elTaxa.textContent = `${taxa.toString().replace('.', ',')}%`;

  document.getElementById('btnConfirmarComposicao').disabled = !ok;
}

export async function confirmarComposicao() {
  if (Math.abs(somaComposicao(state.composicao) - 100) >= 0.01) return;
  await prepararTela5();
}

/* --------- Tela 5 — preparar e breakdown --------- */
async function prepararTela5() {
  const metodo = METODOS_PAGAMENTO[state.metodoPagamentoSel];

  document.getElementById('rMat5').textContent = state.materialSel.nome;
  document.getElementById('rTam5').textContent = TAMANHOS[state.tamanhoSel];
  const gramas = parseFloat(document.getElementById('qtdGramas').value) || 0;
  document.getElementById('rKg5').textContent = fmtKg(gramas / 1000);

  let label, taxa;
  if (metodo.ehCombinado) {
    label = `${metodo.emoji} Combinado (${descricaoComposicao(state.composicao, METODOS_PAGAMENTO)})`;
    taxa  = calcularTaxaComposta(state.composicao, METODOS_PAGAMENTO);
  } else {
    label = `${metodo.emoji} ${metodo.nome}`;
    taxa  = metodo.taxa;
  }

  document.getElementById('rMetodo5').textContent = label;
  document.getElementById('rTaxa5').textContent =
    taxa === 0 ? 'Sem taxa' : `${taxa.toString().replace('.', ',')}%`;

  document.getElementById('valorVendaInput').value = '';
  document.getElementById('taxaImpostoVendaInput').value = getUltimaTaxaImposto();

  await atualizarBreakdown();
  mostrarTela(5);
  setTimeout(() => document.getElementById('valorVendaInput').focus(), 250);
}

export async function atualizarBreakdown() {
  const gramas = parseFloat(document.getElementById('qtdGramas').value) || 0;
  const kg = gramas / 1000;
  const valorBruto = parseFloat(document.getElementById('valorVendaInput').value) || 0;

  if (state.metodoPagamentoSel === null || !state.materialSel || state.tamanhoSel === null) return;

  const metodo = METODOS_PAGAMENTO[state.metodoPagamentoSel];
  const taxaMetodoPct = metodo.ehCombinado
    ? calcularTaxaComposta(state.composicao, METODOS_PAGAMENTO)
    : metodo.taxa;

  const est = await getEstoque(state.materialSel.id, state.tamanhoSel);
  const taxaImposto = getTaxaImpostoDaVenda();

  const calc = calcularTotais({
    valorBruto,
    taxaMetodoPct,
    taxaImpostoPct: taxaImposto,
    kg,
    custoKg: est.custo
  });

  const el = document.getElementById('breakdown');
  const lucroCls = calc.lucro >= 0 ? 'pos' : 'neg';

  const taxaLabel = `Taxa ${metodo.nome} (${taxaMetodoPct.toString().replace('.', ',')}%)`;
  const composicaoLinha = metodo.ehCombinado
    ? `<div class="linha-sub">${descricaoComposicao(state.composicao, METODOS_PAGAMENTO)}</div>`
    : '';

  el.innerHTML = `
    <div class="linha">
      <span>Valor bruto (cobrado)</span>
      <span class="vl">R$ ${fmtRS(valorBruto)}</span>
    </div>
    <div class="linha">
      <span>${taxaLabel}</span>
      <span class="vl neg">- R$ ${fmtRS(calc.taxaValor)}</span>
    </div>
    ${composicaoLinha}
    <div class="linha">
      <span>Valor líquido recebido</span>
      <span class="vl">R$ ${fmtRS(calc.valorLiquido)}</span>
    </div>
    <div class="linha">
      <span>Imposto desta venda (${taxaImposto.toString().replace('.', ',')}%)</span>
      <span class="vl neg">- R$ ${fmtRS(calc.impostoValor)}</span>
    </div>
    <div class="linha">
      <span>Custo do produto (${fmtKg(kg)} kg × R$ ${fmtRS(est.custo)})</span>
      <span class="vl neg">- R$ ${fmtRS(calc.custoTotal)}</span>
    </div>
    <div class="linha final">
      <span>Lucro da venda</span>
      <span class="vl ${lucroCls}">R$ ${fmtRS(calc.lucro)}</span>
    </div>
  `;

  document.getElementById('btnRegistrar').disabled = !(valorBruto > 0);
}