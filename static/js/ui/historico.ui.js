/* =========================================================
   UI — aba Histórico (Filtro por Período + Conta/Vendedor)
   ========================================================= */
import { state } from '../state.js';
import { getVendas, filtrarPorPeriodo } from '../db/vendas.repo.js';
import { fmtKg, fmtRS, fmtDataHora } from '../utils/format.js';

export function mudarPeriodo(per) {
  state.periodoAtual = per;
  document.querySelectorAll('.filtro').forEach(f => f.classList.toggle('ativo', f.dataset.per === per));
  renderHistorico();
}

export function mudarVendedor(vendedor) {
  state.vendedorAtual = vendedor || 'todos';
  renderHistorico();
}

function atualizarSeletorVendedores(todasVendas) {
  const primeiroFiltro = document.querySelector('.filtro');
  if (!primeiroFiltro || !primeiroFiltro.parentElement) return;

  let select = document.getElementById('filtroVendedor');
  if (!select) {
    select = document.createElement('select');
    select.id = 'filtroVendedor';
    select.className = 'filtro-vendedor';
    select.style.cssText = 'padding: 6px 10px; border-radius: 8px; border: 1px solid #cbd5e1; background: #fff; font-size: 0.9rem; margin-left: auto; cursor: pointer;';
    select.addEventListener('change', (e) => mudarVendedor(e.target.value));
    primeiroFiltro.parentElement.appendChild(select);
  }

  // Coleta todas as contas únicas presentes no histórico (admin, vendedores, etc.)
  const contas = [...new Set(
    todasVendas
      .map(v => (v.vendedor || '').trim())
      .filter(Boolean)
  )].sort((a, b) => a.localeCompare(b, 'pt-BR'));

  const valorAtual = state.vendedorAtual || 'todos';
  const opcoes = [
    `<option value="todos">👤 Todos os usuários</option>`,
    ...contas.map(c => `<option value="${c}" ${c === valorAtual ? 'selected' : ''}>👤 ${c}</option>`)
  ];

  // Se o filtro selecionado não existir mais na lista, volta para 'todos'
  if (valorAtual !== 'todos' && !contas.includes(valorAtual)) {
    state.vendedorAtual = 'todos';
  }

  select.innerHTML = opcoes.join('');
  select.value = state.vendedorAtual || 'todos';
}

export async function renderHistorico() {
  const todas = await getVendas();
  atualizarSeletorVendedores(todas);

  // 1. Filtra por data/período
  let vendas = filtrarPorPeriodo(todas, state.periodoAtual);

  // 2. Filtra pela conta/vendedor selecionada (admin ou vendedor)
  const filtroConta = state.vendedorAtual || 'todos';
  if (filtroConta !== 'todos') {
    vendas = vendas.filter(v => (v.vendedor || '') === filtroConta);
  }

  vendas = vendas.sort((a, b) => b.data - a.data);

  const totalKg      = vendas.reduce((s, v) => s + v.kg, 0);
  const totalBruto   = vendas.reduce((s, v) => s + (v.valorBruto ?? 0), 0);
  const totalCusto   = vendas.reduce((s, v) => s + (v.custoTotal ?? 0), 0);
  const totalImposto = vendas.reduce((s, v) => s + (v.impostoValor ?? 0), 0);
  const totalLucro   = vendas.reduce((s, v) => s + (v.lucro ?? 0), 0);

  document.getElementById('hQtd').textContent   = vendas.length;
  document.getElementById('hKg').textContent    = fmtKg(totalKg);
  document.getElementById('hBruto').textContent = 'R$ ' + fmtRS(totalBruto);
  document.getElementById('hCusto').textContent = 'R$ ' + fmtRS(totalCusto);
  const elImposto = document.getElementById('hImposto');
  if (elImposto) elImposto.textContent = 'R$ ' + fmtRS(totalImposto);
  const elLucro = document.getElementById('hLucro');
  elLucro.textContent = 'R$ ' + fmtRS(totalLucro);
  elLucro.classList.toggle('vermelho', totalLucro < 0);
  elLucro.classList.toggle('verde', totalLucro >= 0);

  const cont = document.getElementById('historicoConteudo');

  if (vendas.length === 0) {
    const msgConta = filtroConta !== 'todos' ? ` para <strong>${filtroConta}</strong>` : '';
    cont.innerHTML = `<div class="vazio-msg">Nenhuma venda registrada neste período${msgConta}.</div>`;
    return;
  }

  const grupos = {};
  vendas.forEach(v => {
    const d = new Date(v.data);
    const chave = d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' });
    if (!grupos[chave]) grupos[chave] = [];
    grupos[chave].push(v);
  });

  cont.innerHTML = Object.entries(grupos).map(([dia, itens]) => {
    const totDiaKg = itens.reduce((s, v) => s + v.kg, 0);
    const totDiaLucro = itens.reduce((s, v) => s + (v.lucro ?? 0), 0);
    const lucroCls = totDiaLucro >= 0 ? '' : 'neg';
    return `
      <div class="grupo-dia">
        <div class="cabec">
          <span>📅 ${dia}</span>
          <span>
            <span class="tot">${fmtKg(totDiaKg)} kg</span>
            &nbsp;·&nbsp;
            <span class="tot-lucro ${lucroCls}">Lucro R$ ${fmtRS(totDiaLucro)}</span>
          </span>
        </div>
        <div class="tabela-vendas">
          ${itens.map(v => {
            const lucro = v.lucro ?? 0;
            const lucroCls = lucro >= 0 ? '' : 'neg';
            const temValores = v.valorBruto != null;
            const metodoLabel = v.metodoPagamentoDescricao || v.metodoPagamentoNome || '';
            const metodo = metodoLabel ? ` · ${metodoLabel}` : '';
            const vendedor = v.vendedor ? ` · 👤 ${v.vendedor}` : '';
            return `
              <div class="linha-venda">
                <div class="esq">
                  <div class="n">${v.material} — ${v.tamanho}</div>
                  <div class="d">${v.comprimento}cm · ${v.gramas}g · ${fmtDataHora(v.data).split(' ')[1] || ''}${metodo}${vendedor}</div>
                  ${temValores ? `
                    <div class="d-money">
                      <span class="tag bruto">Bruto R$ ${fmtRS(v.valorBruto)}</span>
                      <span class="tag liq">Líquido R$ ${fmtRS(v.valorLiquido)}</span>
                      ${(v.impostoValor ?? 0) > 0 ? `<span class="tag imposto">Imposto ${v.taxaImpostoPercentual ?? 0}% · R$ ${fmtRS(v.impostoValor)}</span>` : ''}
                      <span class="tag custo">Custo R$ ${fmtRS(v.custoTotal)}</span>
                    </div>
                  ` : ''}
                </div>
                <div class="dir">
                  <div class="lucro ${lucroCls}">R$ ${fmtRS(lucro)}</div>
                  <div class="kg">${fmtKg(v.kg)} kg</div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }).join('');
}