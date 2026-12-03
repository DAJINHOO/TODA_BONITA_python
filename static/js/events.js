/* =========================================================
   EVENTOS — listeners registrados no init
   ========================================================= */
import { mudarAba } from './ui/navegacao.js';
import { atualizarPreview, irParaPagamento, atualizarBreakdown } from './ui/vender.js';
import { registrarVenda } from './services/vendas.service.js';

export function registrarEventos() {
  const inputGramas = document.getElementById('qtdGramas');
  inputGramas.addEventListener('input', atualizarPreview);
  inputGramas.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !document.getElementById('btnProximo').disabled) irParaPagamento();
  });

  const inputValor = document.getElementById('valorVendaInput');
  inputValor.addEventListener('input', atualizarBreakdown);
  inputValor.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !document.getElementById('btnRegistrar').disabled) registrarVenda();
  });

  const inputTaxaImposto = document.getElementById('taxaImpostoVendaInput');
  if (inputTaxaImposto) {
    inputTaxaImposto.addEventListener('input', atualizarBreakdown);
    inputTaxaImposto.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !document.getElementById('btnRegistrar').disabled) registrarVenda();
    });
  }

  document.querySelectorAll('.tab-btn').forEach(b => {
    b.addEventListener('click', () => mudarAba(b.dataset.tab));
  });
}