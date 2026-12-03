/* =========================================================
   UI — navegação entre abas, telas e painel
   ========================================================= */
import { state } from '../state.js';
import { LS_MIN_KEY } from '../config.js';
import { renderEstoque } from './estoque.ui.js';
import { renderHistorico } from './historico.ui.js';
import { renderPainelHoje } from './painel.js';

export function mudarAba(aba) {
  state.abaAtual = aba;
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('ativo', b.dataset.tab === aba));
  document.querySelectorAll('.tab-conteudo').forEach(c => c.classList.remove('ativo'));
  document.getElementById('tab-' + aba).classList.add('ativo');

  document.getElementById('painelCarrinho').classList.toggle('escondido', aba !== 'vender');

  if (aba === 'estoque')   renderEstoque();
  if (aba === 'historico') renderHistorico();
  if (aba === 'vender')    renderPainelHoje();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

export function mostrarTela(n) {
  document.querySelectorAll('#tab-vender .tela').forEach(t => t.classList.remove('ativa'));
  document.getElementById('tela' + n).classList.add('ativa');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

export function aplicarEstadoPainel() {
  const painel = document.getElementById('painelCarrinho');
  const txt = document.getElementById('txtMin');
  if (state.painelMinimizado) {
    painel.classList.add('minimizado');
    document.body.classList.add('carrinho-min');
    txt.textContent = 'Expandir';
  } else {
    painel.classList.remove('minimizado');
    document.body.classList.remove('carrinho-min');
    txt.textContent = 'Minimizar';
  }
}

export function toggleMinimizarPainel() {
  state.painelMinimizado = !state.painelMinimizado;
  try { localStorage.setItem(LS_MIN_KEY, state.painelMinimizado ? '1' : '0'); } catch (e) {}
  aplicarEstadoPainel();
  renderPainelHoje();
}