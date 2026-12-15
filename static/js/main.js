import { iniciarAuth, sessaoEncerrando } from './auth.js';
/* =========================================================
   PONTO DE ENTRADA — MODELO HÍBRIDO (HTTP REST + WEBSOCKET)
   ========================================================= */
import { state } from './state.js';
import { LS_MIN_KEY } from './config.js';
import { inicializarEstoque } from './db/estoque.repo.js';
import { substituirDados, dbPut, dbDelete } from './db/indexeddb.js';
import { socket } from './socket.js';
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
window.mostrarTela               = navegacao.mostrarTela;
window.toggleMinimizarPainel     = navegacao.toggleMinimizarPainel;
window.mudarAba                  = navegacao.mudarAba;

window.escolherMaterial          = venderUI.escolherMaterial;
window.escolherTamanho           = venderUI.escolherTamanho;
window.addGramas                 = venderUI.addGramas;
window.irParaPagamento           = venderUI.irParaPagamento;
window.escolherPagamento         = venderUI.escolherPagamento;
window.atualizarComposicao       = venderUI.atualizarComposicao;
window.confirmarComposicao       = venderUI.confirmarComposicao;

window.registrarVenda            = vendasService.registrarVenda;
window.removerVenda              = vendasService.removerVenda;

window.mudarPeriodo              = historicoUI.mudarPeriodo;
window.mudarVendedor             = historicoUI.mudarVendedor;
window.toggleEdicaoEstoque       = estoqueUI.toggleEdicaoEstoque;
window.salvarEstoque             = estoqueUI.salvarEstoque;

window.exportarExcel             = excel.exportarExcel;
window.exportarExcelPeriodoAtual = () => excel.exportarExcel(state.periodoAtual);
window.fazerBackup               = backup.fazerBackup;
window.abrirRestauracao          = backup.abrirRestauracao;
window.restaurarBackup           = backup.restaurarBackup;

/* =========================================================
   SINCRONIZAÇÃO DE ESTADO (HTTP + WEBSOCKET)
   ========================================================= */
async function rerenderizarTudo() {
  await painel.renderPainelHoje();
  await painel.atualizarInfoHoje();
    if (!state.modoEdicaoEstoque) {
    await estoqueUI.renderEstoque();
  }
  await historicoUI.renderHistorico();
}

let filaAtualizacao = Promise.resolve();
window.aguardarAtualizacoesSocket = () => filaAtualizacao;

function enfileirarAtualizacao(tratar) {
  filaAtualizacao = filaAtualizacao
    .then(() => (sessaoEncerrando() ? undefined : tratar()))
    .catch(erro => {
      console.error('[sync]', erro);
    });
  return filaAtualizacao;
}

window.aplicarResultadoOperacao = async (evento, resposta) => {
  if (evento === 'registrar_venda') {
    if (resposta.venda) await dbPut('vendas', resposta.venda);
    if (resposta.estoqueAtualizado) await dbPut('estoque', resposta.estoqueAtualizado);
    await rerenderizarTudo();
  } else if (evento === 'remover_venda') {
    if (resposta.id) await dbDelete('vendas', resposta.id);
    if (resposta.estoqueAtualizado) await dbPut('estoque', resposta.estoqueAtualizado);
    await rerenderizarTudo();
  } else if (evento === 'salvar_estoque') {
    for (const e of (resposta.itens || [])) await dbPut('estoque', e);
    await estoqueUI.renderEstoque();
  } else if (evento === 'restaurar_backup') {
    await substituirDados(resposta.vendas || [], resposta.estoque || []);
    await rerenderizarTudo();
  }
};

// Busca o estado completo via HTTP (usado no arranque e ao desbloquear o celular)
async function sincronizarViaHttp() {
  try {
    const r = await fetch('/api/estado', { cache: 'no-store', credentials: 'same-origin' });
    if (!r.ok) return;
    const dados = await r.json();
    if (!dados?.ok) return;
    await enfileirarAtualizacao(async () => {
      await substituirDados(dados.vendas || [], dados.estoque || []);
      await rerenderizarTudo();
    });
  } catch (e) {
    console.warn('[http sync] falha ao buscar estado:', e);
  }
}

function registrarListenersSocket() {
  socket.on('connect', () => {
    console.log('[socket] conectado — id:', socket.id);
  });

  socket.on('disconnect', (reason) => {
    console.warn('[socket] desconectado:', reason);
  });

  socket.on('sync_inicial', ({ estoque, vendas }) => {
    enfileirarAtualizacao(async () => {
      await substituirDados(vendas || [], estoque || []);
      await rerenderizarTudo();
    });
  });

  socket.on('venda_registrada', ({ venda, estoqueAtualizado }) => {
    enfileirarAtualizacao(async () => {
      if (venda) await dbPut('vendas', venda);
      if (estoqueAtualizado) await dbPut('estoque', estoqueAtualizado);
      await rerenderizarTudo();
    });
  });

  socket.on('venda_removida', ({ id, estoqueAtualizado }) => {
    enfileirarAtualizacao(async () => {
      if (id) await dbDelete('vendas', id);
      if (estoqueAtualizado) await dbPut('estoque', estoqueAtualizado);
      await rerenderizarTudo();
    });
  });

  socket.on('estoque_atualizado', ({ itens }) => {
    enfileirarAtualizacao(async () => {
      for (const e of (itens || [])) await dbPut('estoque', e);
      await estoqueUI.renderEstoque();
    });
  });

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

    // 1) Preenche buracos locais
    await inicializarEstoque();
    venderUI.renderMateriais();
    await rerenderizarTudo();
    backup.atualizarStatusBackup();

    // 2) Sincroniza via HTTP puro (sem WebSocket)
    await sincronizarViaHttp();

    // 3) Atualiza automaticamente a cada 5s com a aba visível e ao voltar para a tela
    setInterval(() => {
      if (document.visibilityState === 'visible' && !state.modoEdicaoEstoque) {
        sincronizarViaHttp();
      }
    }, 5000);


    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        sincronizarViaHttp();
      }
    });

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
