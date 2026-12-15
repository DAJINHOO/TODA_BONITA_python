/* =========================================================
   UI — aba Histórico
   ========================================================= */
import { state } from '../state.js';
import { getVendas, filtrarPorPeriodo } from '../db/vendas.repo.js';
import { fmtKg, fmtRS, fmtDataHora } from '../utils/format.js';

export function mudarPeriodo(per) {
  state.periodoAtual = per;
  document.querySelectorAll('.filtro').forEach(f => f.classList.toggle('ativo', f.dataset.per === per));
  renderHistorico();
}

export async function renderHistorico() {
  const todas = await getVendas();
  const vendas = filtrarPorPeriodo(todas, state.periodoAtual).sort((a, b) => b.data - a.data);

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
    cont.innerHTML = '<div class="vazio-msg">Nenhuma venda registrada neste período.</div>';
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