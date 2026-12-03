/* =========================================================
   PONTO DE ENTRADA
   ========================================================= */
import { state } from './state.js';
import { LS_MIN_KEY } from './config.js';
import { inicializarEstoque } from './db/estoque.repo.js';
import { registrarEventos } from './events.js';

import * as navegacao from './ui/navegacao.js';
import * as venderUI from './ui/vender.js';
import * as estoqueUI from './ui/estoque.ui.js';
import * as historicoUI from './ui/historico.ui.js';
import * as painel from './ui/painel.js';
import * as vendasService from './services/vendas.service.js';
import * as excel from './export/excel.js';
import * as backup from './backup/backup.js';

/* ---- Handlers chamados via onclick no HTML ---- */
window.mostrarTela            = navegacao.mostrarTela;
window.toggleMinimizarPainel  = navegacao.toggleMinimizarPainel;
window.mudarAba               = navegacao.mudarAba;

window.escolherMaterial       = venderUI.escolherMaterial;
window.escolherTamanho        = venderUI.escolherTamanho;
window.addGramas              = venderUI.addGramas;
window.irParaPagamento        = venderUI.irParaPagamento;
window.escolherPagamento      = venderUI.escolherPagamento;
window.atualizarComposicao    = venderUI.atualizarComposicao;
window.confirmarComposicao    = venderUI.confirmarComposicao;

window.registrarVenda         = vendasService.registrarVenda;
window.removerVenda           = vendasService.removerVenda;

window.mudarPeriodo           = historicoUI.mudarPeriodo;
window.toggleEdicaoEstoque    = estoqueUI.toggleEdicaoEstoque;
window.salvarEstoque          = estoqueUI.salvarEstoque;

window.exportarExcel          = excel.exportarExcel;
window.exportarExcelPeriodoAtual = () => excel.exportarExcel(state.periodoAtual);
window.fazerBackup            = backup.fazerBackup;
window.abrirRestauracao       = backup.abrirRestauracao;
window.restaurarBackup        = backup.restaurarBackup;

/* ---- Inicialização ---- */
async function init() {
  try {
    try { state.painelMinimizado = localStorage.getItem(LS_MIN_KEY) === '1'; }
    catch (e) { state.painelMinimizado = false; }
    navegacao.aplicarEstadoPainel();

    registrarEventos();

    await inicializarEstoque();
    venderUI.renderMateriais();
    await painel.renderPainelHoje();
    await painel.atualizarInfoHoje();
    await estoqueUI.renderEstoque();
    await historicoUI.renderHistorico();
    backup.atualizarStatusBackup();
  } catch (err) {
    console.error(err);
    alert('⚠️ Não foi possível iniciar o banco de dados local.\n\nVerifique se o navegador não está em modo anônimo e se o IndexedDB está habilitado.');
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}