import { socket } from './socket.js';
import { limparDados } from './db/indexeddb.js';

let conta = null;
let encerrando = false;

export function sessaoEncerrando() { return encerrando; }

const canal = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('toda-bonita-auth') : null;
canal?.addEventListener('message', () => encerrarLocal(false));

export function ehAdmin() { return conta?.perfil === 'administrador'; }

export async function encerrarLocal(notificar = true) {
  if (encerrando) return;
  encerrando = true;
  socket.disconnect();
  if (notificar) canal?.postMessage('logout');
  try {
    await Promise.race([
      limparDados(),
      new Promise(r => setTimeout(r, 400))
    ]);
  } finally {
    location.replace('/login');
  }
}

export async function iniciarAuth() {
  const r = await fetch('/auth/me', { cache: 'no-store' });
  if (!r.ok) { await encerrarLocal(); throw new Error('Faça login novamente.'); }
  conta = await r.json();

  await Promise.race([
    limparDados(),
    new Promise(r => setTimeout(r, 400))
  ]);

  document.getElementById('usuarioAtual').textContent = `${conta.login} · ${conta.perfil}`;
  document.querySelectorAll('[data-admin]').forEach(el => { el.hidden = !ehAdmin(); });

  socket.auth = { csrf: conta.csrf };
  socket.on('sessao_encerrada', () => encerrarLocal());
  socket.on('connect_error', verificarSessao);

  document.getElementById('btnSair').addEventListener('click', async () => {
    try {
      socket.disconnect();
      const r = await fetch('/auth/logout', { method: 'POST', headers: { 'X-CSRF-Token': conta.csrf } });
      if (!r.ok && r.status !== 401) throw new Error('Não foi possível encerrar a sessão no servidor.');
    } catch (e) {
      console.warn(e);
    } finally {
      await encerrarLocal();
    }
  });

  setInterval(verificarSessao, 60000);
}

async function verificarSessao() {
  try {
    const r = await fetch('/auth/me', { cache: 'no-store' });
    if (r.status === 401) await encerrarLocal();
  } catch (e) { console.warn('Servidor indisponível.', e); }
}

export async function enviarEvento(evento, dados) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);

  try {
    const r = await fetch(`/api/operacao/${encodeURIComponent(evento)}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': conta?.csrf || ''
      },
      credentials: 'same-origin',
      body: JSON.stringify(dados || {}),
      signal: controller.signal
    });

    if (r.status === 401) {
      await encerrarLocal();
      throw new Error('Sessão expirada. Faça login novamente.');
    }

    const resposta = await r.json().catch(() => null);
    if (!r.ok || !resposta?.ok) {
      throw new Error(resposta?.mensagem || 'Operação recusada pelo servidor.');
    }

    // Aplica imediatamente na tela do próprio aparelho sem depender do WebSocket
    if (typeof window.aplicarResultadoOperacao === 'function') {
      await window.aplicarResultadoOperacao(evento, resposta);
    }

    return resposta;
  } catch (erro) {
    if (erro.name === 'AbortError') {
      throw new Error('Sem confirmação. A operação pode ter sido gravada: atualize a tela e confira antes de repetir.');
    }
    throw erro;
  } finally {
    clearTimeout(timer);
  }
}
