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

export function enviarEvento(evento, dados) {
  if (!socket.connected) return Promise.reject(new Error('Sem conexão com o servidor. Nenhum dado local foi alterado.'));
  return new Promise((resolve, reject) => {
    socket.timeout(15000).emit(evento, dados, (erro, resposta) => {
      if (erro) reject(new Error('Sem confirmação. A operação pode ter sido gravada: atualize a tela e confira antes de repetir.'));
      else if (!resposta?.ok) reject(new Error(resposta?.mensagem || 'Operação recusada pelo servidor.'));
      else {
        const aguardar = window.aguardarAtualizacoesSocket;
        Promise.resolve(aguardar ? aguardar() : undefined).then(() => resolve(resposta), reject);
      }
    });
  });
}
