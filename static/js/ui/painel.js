import { ehAdmin } from '../auth.js';
/* =========================================================
   UI — painel de vendas de hoje
   ========================================================= */
import { state } from '../state.js';
import { getVendas, filtrarPorPeriodo } from '../db/vendas.repo.js';
import { fmtKg, fmtRS, fmtDataHora } from '../utils/format.js';

export async function renderPainelHoje() {
  const todas = await getVendas();
  const hoje = filtrarPorPeriodo(todas, 'hoje').sort((a, b) => b.data - a.data);
  const lista = document.getElementById('listaHoje');

  if (hoje.length === 0) {
    lista.innerHTML = '<div class="vazio-msg">Nenhuma venda registrada hoje.</div>';
  } else {
    lista.innerHTML = hoje.map(v => {
      const lucro = v.lucro ?? 0;
      const lucroCls = lucro >= 0 ? '' : 'neg';
      const metodoLabel = v.metodoPagamentoDescricao || v.metodoPagamentoNome || '';
      const metodo = metodoLabel ? ` · ${metodoLabel}` : '';
      const impostoInfo = (v.impostoValor ?? 0) > 0
        ? ` · Imp. R$ ${fmtRS(v.impostoValor)}`
        : '';
      return `
        <div class="item">
          <div class="esq">
            <div class="n">${v.material} — ${v.tamanho}</div>
            <div class="d">${v.comprimento}cm · ${v.gramas}g · ${fmtDataHora(v.data)}${metodo}${impostoInfo}</div>
          </div>
          <div class="dir">
            <div class="lucro ${lucroCls}">R$ ${fmtRS(lucro)}</div>
            <div class="kg">${fmtKg(v.kg)} kg${v.valorBruto ? ' · R$ ' + fmtRS(v.valorBruto) : ''}</div>
          </div>
          ${ehAdmin() ? `<button class="x" onclick="removerVenda('${v.id}')" title="Remover venda">✕</button>` : ''}
        </div>
      `;
    }).join('');
  }

  const totalKg      = hoje.reduce((s, v) => s + v.kg, 0);
  const totalLucro   = hoje.reduce((s, v) => s + (v.lucro ?? 0), 0);
  const totalImposto = hoje.reduce((s, v) => s + (v.impostoValor ?? 0), 0);

  document.getElementById('totalHojeKg').textContent = fmtKg(totalKg) + ' kg';
  const elLucro = document.getElementById('totalHojeLucro');
  elLucro.textContent = 'R$ ' + fmtRS(totalLucro);
  elLucro.classList.toggle('neg', totalLucro < 0);

  const elImp = document.getElementById('totalHojeImposto');
  if (elImp) elImp.textContent = 'R$ ' + fmtRS(totalImposto);

  const elTit = document.getElementById('tituloPainel');
  if (state.painelMinimizado) {
    elTit.innerHTML = `🧾 <span class="mini-total">R$ ${fmtRS(totalLucro)}</span> <span class="mini-qtd">· ${hoje.length} ${hoje.length === 1 ? 'venda' : 'vendas'}</span>`;
  } else {
    elTit.innerHTML = `🧾 Vendas de hoje (<span id="qtdHoje">${hoje.length}</span>)`;
  }
}

export async function atualizarInfoHoje() {
  const todas = await getVendas();
  const hoje = filtrarPorPeriodo(todas, 'hoje');
  const total = hoje.reduce((s, v) => s + v.kg, 0);
  document.getElementById('infoHoje').textContent = `${hoje.length} itens · ${fmtKg(total)} kg`;
}