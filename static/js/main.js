import { iniciarAuth, sessaoEncerrando } from './auth.js';
/* =========================================================
   PONTO DE ENTRADA
   ========================================================= */
import { state } from './state.js';
import { LS_MIN_KEY } from './config.js';
import { inicializarEstoque } from './db/estoque.repo.js';
import { substituirDados, dbPut, dbDelete } from './db/indexeddb.js';       // ← NOVO
import { socket } from './socket.js';                       // ← NOVO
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

/* =========================================================
   WEBSOCKET — sincronização em tempo real
   ========================================================= */
async function rerenderizarTudo() {
  await painel.renderPainelHoje();
  await painel.atualizarInfoHoje();
  await estoqueUI.renderEstoque();
  await historicoUI.renderHistorico();
}

let filaSocket = Promise.resolve();
window.aguardarAtualizacoesSocket = () => filaSocket;
function ouvirDados(evento, tratar) {
  socket.on(evento, dados => {
    filaSocket = filaSocket.then(() => sessaoEncerrando() ? undefined : tratar(dados)).catch(erro => {
      console.error(erro);
      alert('Falha ao atualizar os dados. Recarregue a página.');
    });
  });
}
function registrarListenersSocket() {
  socket.on('connect', () => {
    console.log('[socket] conectado — id:', socket.id);
  });

  socket.on('disconnect', (reason) => {
    console.warn('[socket] desconectado:', reason);
  });

  // Servidor envia o estado completo ao ligar (substitui o cache local)
  ouvirDados('sync_inicial', async ({ produtos, estoque, vendas }) => {
    console.log('[socket] sync_inicial', { vendas: vendas.length, estoque: estoque.length });

    await substituirDados(vendas, estoque);

    await rerenderizarTudo();
  });

  // Alguém (nós ou outro terminal) registou uma venda
  ouvirDados('venda_registrada', async ({ venda, estoqueAtualizado }) => {
    await dbPut('vendas', venda);
    if (estoqueAtualizado) await dbPut('estoque', estoqueAtualizado);
    await rerenderizarTudo();
  });

  // Alguém removeu uma venda
  ouvirDados('venda_removida', async ({ id, estoqueAtualizado }) => {
    await dbDelete('vendas', id);
    if (estoqueAtualizado) await dbPut('estoque', estoqueAtualizado);
    await rerenderizarTudo();
  });

  // Alguém editou o estoque na aba admin
  ouvirDados('estoque_atualizado', async ({ itens }) => {
    for (const e of itens) await dbPut('estoque', e);
    await estoqueUI.renderEstoque();
  });

  // Erros de negócio enviados pelo servidor
  socket.on('erro', ({ mensagem }) => {
    alert('❌ Erro do servidor: ' + mensagem);
  });
}

/* ---- Inicialização ---- */
async function init() {
  try {
    await iniciarAuth();
    try { state.painelMinimizado = localStorage.getItem(LS_MIN_KEY) === '1'; }
    catch (e) { state.painelMinimizado = false; }
    navegacao.aplicarEstadoPainel();

    registrarEventos();

    // 1) Preenche buracos locais (garante que a UI arranca mesmo sem servidor)
    await inicializarEstoque();
    venderUI.renderMateriais();
    await painel.renderPainelHoje();
    await painel.atualizarInfoHoje();
    await estoqueUI.renderEstoque();
    await historicoUI.renderHistorico();
    backup.atualizarStatusBackup();

    // 2) Liga o WebSocket — sync_inicial vai reconciliar tudo
    registrarListenersSocket();
    socket.connect();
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