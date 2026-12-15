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
import { fmtKg, fmtRS, num2 } from '../utils/format.js';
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
      taxaLabel = 'Dividir em R$';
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
    // Inicia todos zerados em R$ para digitação direta
    state.composicao = { avista: 0, pix: 0, debito: 0, credito: 0 };
    state.metaTotalCombinado = 0;
    renderComposicao();
    mostrarTela('4b');
    return;
  }

  await prepararTela5();
}

/* --------- Tela 4b — composição por valor em R$ --------- */
export function renderComposicao() {
  const combinaveis = METODOS_PAGAMENTO.filter(m => !m.ehCombinado);

  document.getElementById('rMat4b').textContent = state.materialSel.nome;
  document.getElementById('rTam4b').textContent = TAMANHOS[state.tamanhoSel];
  document.getElementById('rComprimento4b').textContent = state.materialSel.comprimentos[state.tamanhoSel];

  const auxiliarMetaHtml = `
    <div class="aux-meta-combinado" style="grid-column: 1 / -1; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px 12px; margin-bottom: 4px;">
      <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;">
        <label for="inputMetaCombinado" style="font-size: 0.85rem; color: #475569; font-weight: 600;">
          💡 Total da venda (opcional, para calcular troco/restante):
        </label>
        <div style="display: flex; align-items: center; gap: 4px;">
          <span style="font-weight: 600; color: #64748b;">R$</span>
          <input type="number" id="inputMetaCombinado" step="0.01" min="0" placeholder="0,00"
                 value="${state.metaTotalCombinado > 0 ? state.metaTotalCombinado : ''}"
                 style="width: 110px; padding: 6px 8px; border: 1px solid #cbd5e1; border-radius: 6px; font-weight: 700; text-align: right;">
        </div>
      </div>
      <div id="statusMetaCombinado" style="font-size: 0.85rem; margin-top: 6px; font-weight: 600; color: #64748b;"></div>
    </div>
  `;

  document.getElementById('gridComposicao').innerHTML = auxiliarMetaHtml + combinaveis.map(m => {
    const val = Number(state.composicao[m.id]) || 0;
    return `
      <div class="card-composicao">
        <div class="emoji">${m.emoji}</div>
        <div class="nome">${m.nome}</div>
        <div class="taxa-info">Taxa ${m.taxa.toString().replace('.', ',')}%</div>
        <div style="display:flex; align-items:center; justify-content:center; gap:4px; margin-top:4px;">
          <span class="pct-symbol">R$</span>
          <input type="number" class="input-pct" id="comp_val_${m.id}"
                 value="${val > 0 ? val : ''}"
                 placeholder="0,00"
                 min="0" step="0.01"
                 data-id="${m.id}"
                 oninput="atualizarComposicao(event)">
        </div>
        <button type="button" class="btn-completar-comp" data-id="${m.id}"
                style="display:none; margin-top:6px; font-size:0.75rem; padding:3px 8px; border-radius:6px; border:1px solid #2a9d8f; background:#e6f4f1; color:#1f7a6f; cursor:pointer; font-weight:600;">
          + Completar restante
        </button>
      </div>
    `;
  }).join('');

  const inputMeta = document.getElementById('inputMetaCombinado');
  if (inputMeta) {
    inputMeta.addEventListener('input', (e) => {
      state.metaTotalCombinado = Math.max(0, parseFloat(e.target.value) || 0);
      atualizarResumoComposicao();
    });
  }

  document.querySelectorAll('.btn-completar-comp').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id;
      const meta = state.metaTotalCombinado || 0;
      const somaAtual = somaComposicao(state.composicao);
      const valAtual = Number(state.composicao[id]) || 0;
      const restante = num2(meta - (somaAtual - valAtual));
      if (restante > 0) {
        state.composicao[id] = restante;
        const inp = document.getElementById(`comp_val_${id}`);
        if (inp) inp.value = restante.toFixed(2);
        atualizarResumoComposicao();
      }
    });
  });

  atualizarResumoComposicao();
}

export function atualizarComposicao(event) {
  const id = event.target.dataset.id;
  const v = Math.max(0, parseFloat(event.target.value) || 0);
  state.composicao[id] = num2(v);
  atualizarResumoComposicao();
}

function atualizarResumoComposicao() {
  const soma = somaComposicao(state.composicao);
  const taxa = calcularTaxaComposta(state.composicao, METODOS_PAGAMENTO);
  const meta = state.metaTotalCombinado || 0;

  const elSoma = document.getElementById('somaComposicao');
  elSoma.textContent = `R$ ${fmtRS(soma)}`;
  elSoma.style.color = soma > 0 ? '#2a9d8f' : '#e63946';

  const elTaxa = document.getElementById('taxaComposicao');
  elTaxa.textContent = `${(Math.round(taxa * 100) / 100).toString().replace('.', ',')}%`;

  // Atualiza status de quanto falta caso o usuário tenha informado o total da venda
  const elStatusMeta = document.getElementById('statusMetaCombinado');
  const btnsCompletar = document.querySelectorAll('.btn-completar-comp');

  if (meta > 0 && elStatusMeta) {
    const diff = num2(meta - soma);
    if (Math.abs(diff) < 0.01) {
      elStatusMeta.textContent = `✅ Valor fechado exatamente em R$ ${fmtRS(meta)}!`;
      elStatusMeta.style.color = '#2a9d8f';
      btnsCompletar.forEach(b => (b.style.display = 'none'));
    } else if (diff > 0) {
      elStatusMeta.textContent = `⏳ Faltam R$ ${fmtRS(diff)} para completar R$ ${fmtRS(meta)}`;
      elStatusMeta.style.color = '#d97706';
      btnsCompletar.forEach(b => (b.style.display = 'inline-block'));
    } else {
      elStatusMeta.textContent = `⚠️ Passou R$ ${fmtRS(Math.abs(diff))} do total informado (R$ ${fmtRS(meta)})`;
      elStatusMeta.style.color = '#e63946';
      btnsCompletar.forEach(b => (b.style.display = 'none'));
    }
  } else if (elStatusMeta) {
    elStatusMeta.textContent = 'Digite os valores recebidos em cada forma de pagamento.';
    elStatusMeta.style.color = '#64748b';
    btnsCompletar.forEach(b => (b.style.display = 'none'));
  }

  // Libera confirmar sempre que a soma em R$ for maior que zero (e bater com a meta, se preenchida)
  const metaOk = meta <= 0 || Math.abs(meta - soma) < 0.01;
  document.getElementById('btnConfirmarComposicao').disabled = !(soma > 0 && metaOk);
}

export async function confirmarComposicao() {
  const soma = somaComposicao(state.composicao);
  if (soma <= 0) return;
  await prepararTela5();
}

/* --------- Tela 5 — preparar e breakdown --------- */
async function prepararTela5() {
  const metodo = METODOS_PAGAMENTO[state.metodoPagamentoSel];

  document.getElementById('rMat5').textContent = state.materialSel.nome;
  document.getElementById('rTam5').textContent = TAMANHOS[state.tamanhoSel];
  const gramas = parseFloat(document.getElementById('qtdGramas').value) || 0;
  document.getElementById('rKg5').textContent = fmtKg(gramas / 1000);

  const inputValor = document.getElementById('valorVendaInput');
  let label, taxa;

  if (metodo.ehCombinado) {
    const totalCombinado = somaComposicao(state.composicao);
    label = `${metodo.emoji} Combinado (${descricaoComposicao(state.composicao, METODOS_PAGAMENTO)})`;
    taxa  = calcularTaxaComposta(state.composicao, METODOS_PAGAMENTO);
    inputValor.value = totalCombinado.toFixed(2);
    inputValor.readOnly = true;
  } else {
    label = `${metodo.emoji} ${metodo.nome}`;
    taxa  = metodo.taxa;
    inputValor.value = '';
    inputValor.readOnly = false;
  }

  document.getElementById('rMetodo5').textContent = label;
  const taxaExibicao = Math.round(taxa * 100) / 100;
  document.getElementById('rTaxa5').textContent =
    taxa === 0 ? 'Sem taxa' : `${taxaExibicao.toString().replace('.', ',')}%`;

  document.getElementById('taxaImpostoVendaInput').value = getUltimaTaxaImposto();

  await atualizarBreakdown();
  mostrarTela(5);
  if (!metodo.ehCombinado) {
    setTimeout(() => inputValor.focus(), 250);
  }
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

  const taxaExibicao = Math.round(taxaMetodoPct * 100) / 100;
  const taxaLabel = `Taxa ${metodo.nome} (${taxaExibicao.toString().replace('.', ',')}%)`;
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