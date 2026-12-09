"""
Servidor Flask + API REST Híbrida + WebSocket para o sistema TODA BONITA.
"""
try:
    from gevent import monkey
    monkey.patch_all()
    ASYNC_MODE = 'gevent'
except ImportError:
    ASYNC_MODE = 'threading'

import os
import uuid
from pathlib import Path
from flask import Flask, send_file, request, jsonify
from flask_socketio import SocketIO, emit
from sqlalchemy import event
from sqlalchemy.engine import Engine
from models import db, Produto, Estoque, Venda
from seed import seed_inicial

# Carrega automaticamente o .env antes de iniciar a autenticação
env_path = Path(__file__).resolve().parent / '.env'
if env_path.is_file():
    for linha in env_path.read_text(encoding='utf-8').splitlines():
        linha = linha.strip()
        if linha and not linha.startswith('#') and '=' in linha:
            k, v = linha.split('=', 1)
            os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))

app = Flask(__name__, static_folder='static', static_url_path='')
app.config['SQLALCHEMY_DATABASE_URI'] = 'sqlite:///toda_bonita.db'
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False

db.init_app(app)
socketio = SocketIO(app, async_mode=ASYNC_MODE)


# Ativa WAL no SQLite para permitir leitura e escrita simultâneas (PC + Celular)
@event.listens_for(Engine, 'connect')
def _configurar_sqlite_wal(dbapi_connection, connection_record):
    cursor = dbapi_connection.cursor()
    cursor.execute('PRAGMA journal_mode=WAL;')
    cursor.execute('PRAGMA synchronous=NORMAL;')
    cursor.execute('PRAGMA busy_timeout=30000;')
    cursor.close()


from auth import instalar_auth
socket_guard, aceitar_conexao, desligar_conexao, limpar_conexoes = instalar_auth(app, socketio)
from flask import session
from models import Usuario, SessaoLogin
import hmac

def _obter_usuario_http():
    token = session.get('login_token')
    if not token:
        return None
    sessao = db.session.get(SessaoLogin, token)
    if not sessao or not sessao.ativa:
        return None
    return db.session.get(Usuario, sessao.usuario_id)

def _validar_csrf_http(token_header):
    token_sessao = session.get('csrf_token')
    if not token_sessao or not token_header:
        return False
    return hmac.compare_digest(str(token_sessao), str(token_header))



# ---------------------------------------------------------------- HTTP PÁGINA
@app.route('/')
def index():
    """Procura index.html em static/ e, se não houver, na raiz."""
    candidatos = [
        os.path.join(app.static_folder, 'index.html'),
        os.path.join(app.root_path, 'index.html'),
    ]
    for caminho in candidatos:
        if os.path.isfile(caminho):
            return send_file(caminho)
    return (
        "<h1>index.html não encontrado</h1>"
        "<p>Coloca o ficheiro em <code>static/index.html</code> "
        "ou na raiz do projeto (ao lado do <code>app.py</code>).</p>",
        404
    )


# ---------------------------------------------------------------- HELPERS DE NEGÓCIO
def _validar_venda(data):
    """Devolve string de erro ou None."""
    if not isinstance(data, dict):
        return 'payload inválido'
    for k in ('id', 'data', 'materialId', 'tamanhoIdx', 'kg'):
        if k not in data:
            return f'campo obrigatório ausente: {k}'
    if not isinstance(data['id'], str) or not data['id']:
        return 'id inválido (esperado string UUID)'
    if not isinstance(data['data'], (int, float)):
        return 'data inválida'
    if not isinstance(data['tamanhoIdx'], int) or not (0 <= data['tamanhoIdx'] <= 3):
        return 'tamanhoIdx fora do intervalo 0–3'
    if not isinstance(data['kg'], (int, float)) or data['kg'] <= 0:
        return 'kg deve ser > 0'
    return None


def _venda_para_modelo(data):
    """Converte payload JSON (camelCase) para Venda (snake_case)."""
    vid = data['id'] if isinstance(data['id'], str) else str(uuid.uuid4())
    return Venda(
        id=vid,
        data=int(data['data']),
        material_id=data.get('materialId'),
        material=data.get('material'),
        tamanho_idx=data.get('tamanhoIdx'),
        tamanho=data.get('tamanho'),
        comprimento=data.get('comprimento'),
        gramas=data.get('gramas'),
        kg=data.get('kg'),
        custo_kg=data.get('custoKg', 0),
        custo_total=data.get('custoTotal', 0),
        metodo_pagamento=data.get('metodoPagamento'),
        metodo_pagamento_nome=data.get('metodoPagamentoNome'),
        metodo_pagamento_descricao=data.get('metodoPagamentoDescricao'),
        taxa_percentual=data.get('taxaPercentual', 0),
        composicao=data.get('composicao'),
        taxa_imposto_percentual=data.get('taxaImpostoPercentual', 0),
        imposto_valor=data.get('impostoValor', 0),
        valor_bruto=data.get('valorBruto', 0),
        taxa_valor=data.get('taxaValor', 0),
        valor_liquido=data.get('valorLiquido', 0),
        lucro=data.get('lucro', 0),
    )


def _estado_completo():
    """Snapshot completo do banco para sincronização."""
    return {
        'produtos': [p.to_dict() for p in Produto.query.order_by(Produto.id).all()],
        'estoque':  [e.to_dict() for e in Estoque.query.all()],
        'vendas':   [v.to_dict() for v in Venda.query.order_by(Venda.data.desc()).all()],
    }


def _executar_registrar_venda(data):
    erro = _validar_venda(data)
    if erro:
        raise ValueError(erro)

    existente = db.session.get(Venda, data['id'])
    if existente:
        raise ValueError('Venda já registrada. Atualize a tela antes de tentar novamente.')

    venda = _venda_para_modelo(data)
    db.session.merge(venda)

    chave = f"{data['materialId']}_{data['tamanhoIdx']}"
    est = db.session.get(Estoque, chave)
    if est is None:
        est = Estoque(
            chave=chave,
            material_id=data['materialId'],
            tamanho_idx=data['tamanhoIdx'],
            kg=0,
            custo=0,
        )
        db.session.add(est)
    est.kg -= data['kg']

    db.session.commit()
    limpar_conexoes()

    payload = {'venda': venda.to_dict(), 'estoqueAtualizado': est.to_dict()}
    socketio.emit('venda_registrada', payload)
    return {'ok': True, **payload}


def _executar_remover_venda(data):
    vid = (data or {}).get('id')
    if not vid:
        raise ValueError('id em falta')

    venda = db.session.get(Venda, vid)
    if venda is None:
        raise ValueError('Venda não encontrada.')

    chave = f"{venda.material_id}_{venda.tamanho_idx}"
    est = db.session.get(Estoque, chave)
    if est is not None:
        est.kg += venda.kg

    db.session.delete(venda)
    db.session.commit()
    limpar_conexoes()

    est_dict = est.to_dict() if est else None
    socketio.emit('venda_removida', {'id': vid, 'estoqueAtualizado': est_dict})
    return {'ok': True, 'id': vid, 'estoqueAtualizado': est_dict}


def _executar_salvar_estoque(data):
    itens = (data or {}).get('itens') or []
    if not isinstance(itens, list):
        raise ValueError('itens inválidos')

    for item in itens:
        chave = item.get('chave')
        if not chave:
            continue
        est = db.session.get(Estoque, chave)
        if est is None:
            est = Estoque(
                chave=chave,
                material_id=item.get('materialId'),
                tamanho_idx=item.get('tamanhoIdx'),
                kg=0,
                custo=0,
            )
            db.session.add(est)
        est.kg = float(item.get('kg', 0))
        est.custo = float(item.get('custo', 0))

    db.session.commit()

    atualizados = []
    for item in itens:
        e = db.session.get(Estoque, item.get('chave'))
        if e:
            atualizados.append(e.to_dict())

    limpar_conexoes()
    socketio.emit('estoque_atualizado', {'itens': atualizados})
    return {'ok': True, 'itens': atualizados}


def _executar_restaurar_backup(data):
    vendas = (data or {}).get('vendas') or []
    estoque = (data or {}).get('estoque') or []

    if not isinstance(vendas, list) or not isinstance(estoque, list):
        raise ValueError('vendas/estoque devem ser listas')

    db.session.query(Venda).delete()
    db.session.query(Estoque).delete()

    for e in estoque:
        chave = e.get('chave')
        if not chave:
            continue
        db.session.add(Estoque(
            chave=chave,
            material_id=e.get('materialId'),
            tamanho_idx=e.get('tamanhoIdx'),
            kg=float(e.get('kg', 0)),
            custo=float(e.get('custo', 0)),
        ))

    for v in vendas:
        if not isinstance(v.get('id'), str) or not v['id']:
            v = {**v, 'id': str(uuid.uuid4())}
        db.session.merge(_venda_para_modelo(v))

    db.session.commit()
    limpar_conexoes()
    estado = _estado_completo()
    socketio.emit('sync_inicial', estado)
    return {'ok': True, **estado}


def _executar_obter_backup():
    estado = _estado_completo()
    return {'ok': True, 'vendas': estado['vendas'], 'estoque': estado['estoque']}


# ---------------------------------------------------------------- API REST HÍBRIDA
ACOES_ADMIN = {'remover_venda', 'salvar_estoque', 'restaurar_backup', 'obter_backup'}


@app.get('/api/estado')
def api_estado():
    if not _obter_usuario_http():
        return jsonify(ok=False, mensagem='Não autenticado.'), 401
    return jsonify(ok=True, **_estado_completo())


@app.post('/api/operacao/<acao>')
def api_operacao(acao):
    usuario = _obter_usuario_http()
    if not usuario:
        return jsonify(ok=False, mensagem='Não autenticado.'), 401
    if not _validar_csrf_http(request.headers.get('X-CSRF-Token')):
        return jsonify(ok=False, mensagem='Sessão expirada. Atualize a página.'), 403

    if acao in ACOES_ADMIN and usuario.perfil != 'administrador':
        return jsonify(ok=False, mensagem='Acesso restrito ao administrador.'), 403

    data = request.get_json(silent=True) or {}

    try:
        if acao == 'registrar_venda':
            return jsonify(_executar_registrar_venda(data))
        if acao == 'remover_venda':
            return jsonify(_executar_remover_venda(data))
        if acao == 'salvar_estoque':
            return jsonify(_executar_salvar_estoque(data))
        if acao == 'restaurar_backup':
            return jsonify(_executar_restaurar_backup(data))
        if acao == 'obter_backup':
            return jsonify(_executar_obter_backup())
        return jsonify(ok=False, mensagem=f'Operação desconhecida: {acao}'), 400
    except ValueError as e:
        db.session.rollback()
        return jsonify(ok=False, mensagem=str(e)), 400
    except Exception as e:
        db.session.rollback()
        print(f'[erro api_operacao:{acao}] {e}')
        return jsonify(ok=False, mensagem='Não foi possível gravar a operação.'), 500


# ---------------------------------------------------------------- WEBSOCKET (TEMPO REAL)
@socketio.on('connect')
def on_connect(auth=None):
    if not aceitar_conexao(auth):
        return False
    print('[socket] cliente conectado')
    emit('sync_inicial', _estado_completo())


@socketio.on('disconnect')
def on_disconnect(reason=None):
    desligar_conexao()
    print('[socket] cliente desconectado')


@socketio.on('registrar_venda')
@socket_guard(admin=False)
def on_registrar_venda(data):
    try:
        return _executar_registrar_venda(data)
    except ValueError as e:
        db.session.rollback()
        return {'ok': False, 'mensagem': str(e)}
    except Exception as e:
        db.session.rollback()
        print(f'[erro registrar_venda] {e}')
        return {'ok': False, 'mensagem': 'Não foi possível gravar a operação.'}


@socketio.on('remover_venda')
@socket_guard(admin=True)
def on_remover_venda(data):
    try:
        return _executar_remover_venda(data)
    except ValueError as e:
        db.session.rollback()
        return {'ok': False, 'mensagem': str(e)}
    except Exception as e:
        db.session.rollback()
        print(f'[erro remover_venda] {e}')
        return {'ok': False, 'mensagem': 'Não foi possível gravar a operação.'}


@socketio.on('salvar_estoque')
@socket_guard(admin=True)
def on_salvar_estoque(data):
    try:
        return _executar_salvar_estoque(data)
    except ValueError as e:
        db.session.rollback()
        return {'ok': False, 'mensagem': str(e)}
    except Exception as e:
        db.session.rollback()
        print(f'[erro salvar_estoque] {e}')
        return {'ok': False, 'mensagem': 'Não foi possível gravar a operação.'}


@socketio.on('restaurar_backup')
@socket_guard(admin=True)
def on_restaurar_backup(data):
    try:
        return _executar_restaurar_backup(data)
    except ValueError as e:
        db.session.rollback()
        return {'ok': False, 'mensagem': str(e)}
    except Exception as e:
        db.session.rollback()
        print(f'[erro restaurar_backup] {e}')
        return {'ok': False, 'mensagem': 'Não foi possível restaurar o backup.'}


@socketio.on('obter_backup')
@socket_guard(admin=True)
def on_obter_backup(data):
    return _executar_obter_backup()


with app.app_context():
    db.create_all()
    seed_inicial()


# ---------------------------------------------------------------- ARRANQUE
if __name__ == '__main__':
    with app.app_context():
        db.create_all()
        seed_inicial()
    print('\n=== Abre no browser: http://localhost:5000/ ===')
    socketio.run(app, host='127.0.0.1', port=5000, debug=False, allow_unsafe_werkzeug=True)
