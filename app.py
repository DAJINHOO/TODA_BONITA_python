"""
Servidor Flask + WebSocket para o sistema TODA BONITA.

Handlers WebSocket:
  - connect            → envia sync_inicial (produtos + estoque + vendas)
  - registrar_venda    → INSERT venda + decrementa estoque + broadcast
  - remover_venda      → DELETE venda + devolve estoque + broadcast
  - salvar_estoque     → UPDATE em bloco (admin) + broadcast
  - restaurar_backup   → TRUNCATE + INSERT em bloco + broadcast
"""
import os
import uuid
from flask import Flask, send_file, jsonify
from flask_socketio import SocketIO, emit
from models import db, Produto, Estoque, Venda
from seed import seed_inicial

app = Flask(__name__, static_folder='static', static_url_path='')
app.config['SQLALCHEMY_DATABASE_URI'] = 'sqlite:///toda_bonita.db'
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False
app.config['SECRET_KEY'] = 'troque-esta-chave-em-producao'

db.init_app(app)
socketio = SocketIO(app, cors_allowed_origins='*', async_mode='threading')


# ---------------------------------------------------------------- HTTP
@app.route('/')
def index():
    """Procura index.html em static/ e, se não houver, na raiz."""
    candidatos = [
        os.path.join(app.static_folder, 'index.html'),   # static/index.html
        os.path.join(app.root_path, 'index.html'),        # ./index.html
    ]
    for caminho in candidatos:
        if os.path.isfile(caminho):
            return send_file(caminho)
    return (
        "<h1>index.html não encontrado</h1>"
        "<p>Coloca o ficheiro em <code>static/index.html</code> "
        "ou na raiz do projeto (ao lado do <code>app.py</code>).</p>"
        "<p>Diagnóstico: <a href='/debug'>/debug</a></p>", 404
    )


@app.route('/debug')
def debug():
    """Diagnóstico — remove esta rota depois de resolveres o problema."""
    static = app.static_folder
    return jsonify({
        'cwd':              os.getcwd(),
        'root_path':        app.root_path,
        'static_folder':    static,
        'static_existe':    os.path.isdir(static),
        'ficheiros_em_static': sorted(os.listdir(static)) if os.path.isdir(static) else None,
        'index_em_static':  os.path.isfile(os.path.join(static, 'index.html')),
        'index_na_raiz':    os.path.isfile(os.path.join(app.root_path, 'index.html')),
    })


# ---------------------------------------------------------------- helpers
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
    """Snapshot usado por connect e restaurar_backup."""
    return {
        'produtos': [p.to_dict() for p in Produto.query.order_by(Produto.id).all()],
        'estoque':  [e.to_dict() for e in Estoque.query.all()],
        'vendas':   [v.to_dict() for v in Venda.query.order_by(Venda.data.desc()).all()],
    }


# ---------------------------------------------------------------- eventos
@socketio.on('connect')
def on_connect(auth=None):         # ← adiciona auth=None
    print('[socket] cliente conectado')
    emit('sync_inicial', _estado_completo())


@socketio.on('disconnect')
def on_disconnect():
    print('[socket] cliente desconectado')


@socketio.on('registrar_venda')
def on_registrar_venda(data):
    erro = _validar_venda(data)
    if erro:
        emit('erro', {'mensagem': erro, 'contexto': 'registrar_venda'})
        return

    try:
        existente = db.session.get(Venda, data['id'])
        venda = _venda_para_modelo(data)
        db.session.merge(venda)

        chave = f"{data['materialId']}_{data['tamanhoIdx']}"
        est = db.session.get(Estoque, chave)
        if est is None:
            est = Estoque(chave=chave,
                          material_id=data['materialId'],
                          tamanho_idx=data['tamanhoIdx'], kg=0, custo=0)
            db.session.add(est)
        if not existente:
            est.kg -= data['kg']

        db.session.commit()

        emit('venda_registrada',
             {'venda': venda.to_dict(),
              'estoqueAtualizado': est.to_dict()},
             broadcast=True, include_self=True)
    except Exception as e:
        db.session.rollback()
        print(f'[erro registrar_venda] {e}')
        emit('erro', {'mensagem': f'Erro ao gravar venda: {e}',
                      'contexto': 'registrar_venda'})


@socketio.on('remover_venda')
def on_remover_venda(data):
    vid = (data or {}).get('id')
    if not vid:
        emit('erro', {'mensagem': 'id em falta', 'contexto': 'remover_venda'})
        return

    try:
        venda = db.session.get(Venda, vid)
        if venda is None:
            emit('erro', {'mensagem': 'venda não encontrada', 'contexto': 'remover_venda'})
            return

        chave = f"{venda.material_id}_{venda.tamanho_idx}"
        est = db.session.get(Estoque, chave)
        if est is not None:
            est.kg += venda.kg

        db.session.delete(venda)
        db.session.commit()

        emit('venda_removida',
             {'id': vid, 'estoqueAtualizado': est.to_dict() if est else None},
             broadcast=True, include_self=True)
    except Exception as e:
        db.session.rollback()
        print(f'[erro remover_venda] {e}')
        emit('erro', {'mensagem': f'Erro ao remover venda: {e}',
                      'contexto': 'remover_venda'})


@socketio.on('salvar_estoque')
def on_salvar_estoque(data):
    itens = (data or {}).get('itens') or []
    if not isinstance(itens, list):
        emit('erro', {'mensagem': 'itens inválidos', 'contexto': 'salvar_estoque'})
        return

    try:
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
                    kg=0, custo=0,
                )
                db.session.add(est)
            est.kg    = float(item.get('kg', 0))
            est.custo = float(item.get('custo', 0))

        db.session.commit()

        atualizados = []
        for item in itens:
            e = db.session.get(Estoque, item.get('chave'))
            if e:
                atualizados.append(e.to_dict())

        emit('estoque_atualizado', {'itens': atualizados},
             broadcast=True, include_self=True)
    except Exception as e:
        db.session.rollback()
        print(f'[erro salvar_estoque] {e}')
        emit('erro', {'mensagem': f'Erro ao salvar estoque: {e}',
                      'contexto': 'salvar_estoque'})


@socketio.on('restaurar_backup')
def on_restaurar_backup(data, ack=None):
    try:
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

        socketio.emit('sync_inicial', _estado_completo())

        if ack:
            ack({'ok': True})
    except Exception as e:
        db.session.rollback()
        print(f'[erro restaurar_backup] {e}')
        if ack:
            ack({'ok': False, 'mensagem': str(e)})
        emit('erro', {'mensagem': f'Erro ao restaurar backup: {e}',
                      'contexto': 'restaurar_backup'})



with app.app_context():
    db.create_all()
    seed_inicial()


# ---------------------------------------------------------------- arranque
if __name__ == '__main__':
    with app.app_context():
        db.create_all()
        seed_inicial()
    print('\n=== Abre no browser: http://localhost:5000/ ===')
    print('=== Diagnóstico:    http://localhost:5000/debug ===\n')
    socketio.run(app, host='0.0.0.0', port=5000, debug=True, allow_unsafe_werkzeug=True)