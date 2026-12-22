"""
Servidor Flask + API REST Híbrida para o sistema TODA BONITA.
"""
import os
import uuid
from pathlib import Path
from flask import Flask, send_file, request, jsonify
from sqlalchemy import event
from sqlalchemy.engine import Engine
from models import db, Loja,Produto, Estoque, Venda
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



# Ativa WAL no SQLite para permitir leitura e escrita simultâneas (PC + Celular)
@event.listens_for(Engine, 'connect')
def _configurar_sqlite_wal(dbapi_connection, connection_record):
    cursor = dbapi_connection.cursor()
    cursor.execute('PRAGMA journal_mode=WAL;')
    cursor.execute('PRAGMA synchronous=NORMAL;')
    cursor.execute('PRAGMA busy_timeout=30000;')
    cursor.close()


from auth import instalar_auth
usuario_atual, csrf_valido = instalar_auth(app)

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

def _chave_estoque(loja_id, material_id, tamanho_idx):
    return f"{loja_id}_{material_id}_{tamanho_idx}"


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


def _venda_para_modelo(data, vendedor =None,loja_id=1):
    """Converte payload JSON (camelCase) para Venda (snake_case)."""
    vid = data['id'] if isinstance(data['id'], str) else str(uuid.uuid4())
    return Venda(
        id=vid,
        loja_id=loja_id or data.get('lojaId') or 1,
        vendedor=vendedor or data.get('vendedor'),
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


def _estado_completo(usuario=None):
    q_est = Estoque.query
    q_ven = Venda.query
    if usuario and usuario.perfil != 'administrador':
        q_est = q_est.filter_by(loja_id=usuario.loja_id)
        q_ven = q_ven.filter_by(loja_id=usuario.loja_id)
    return {
        'lojas':    [l.to_dict() for l in Loja.query.filter_by(ativo=True).order_by(Loja.id).all()],
        'produtos': [p.to_dict() for p in Produto.query.order_by(Produto.id).all()],
        'estoque':  [e.to_dict() for e in q_est.all()],
        'vendas':   [v.to_dict() for v in q_ven.order_by(Venda.data.desc()).all()],
    }

def _executar_registrar_venda(data, vendedor=None, loja_id=1):
    
    erro = _validar_venda(data)
    if erro:
        raise ValueError(erro)

    existente = db.session.get(Venda, data['id'])
    if existente:
        raise ValueError('Venda já registrada. Atualize a tela antes de tentar novamente.')

    venda = _venda_para_modelo(data,vendedor=vendedor,loja_id=loja_id)
    db.session.merge(venda)

    chave = _chave_estoque(loja_id, data['materialId'], data['tamanhoIdx'])
    est = db.session.get(Estoque, chave)
    if est is None:
        est = Estoque(
            chave=chave,
            loja_id=loja_id,
            material_id=data['materialId'],
            tamanho_idx=data['tamanhoIdx'],
            kg=0,
            custo=0,
        )
        db.session.add(est)
    est.kg -= data['kg']

    db.session.commit()


    payload = {'venda': venda.to_dict(), 'estoqueAtualizado': est.to_dict()}

    return {'ok': True, **payload}


def _executar_remover_venda(data):
    vid = (data or {}).get('id')
    if not vid:
        raise ValueError('id em falta')

    venda = db.session.get(Venda, vid)
    if venda is None:
        raise ValueError('Venda não encontrada.')

    chave = _chave_estoque(venda.loja_id, venda.material_id, venda.tamanho_idx)
    est = db.session.get(Estoque, chave)
    if est is not None:
        est.kg += venda.kg

    db.session.delete(venda)
    db.session.commit()


    est_dict = est.to_dict() if est else None

    return {'ok': True, 'id': vid, 'estoqueAtualizado': est_dict}


def _executar_salvar_estoque(data, loja_id_padrao=1):
    itens = (data or {}).get('itens') or []
    if not isinstance(itens, list):
        raise ValueError('itens inválidos')

    for item in itens:
        loja_id = int(item.get('lojaId') or loja_id_padrao)
        chave = item.get('chave')
        if not chave:
            continue
        est = db.session.get(Estoque, chave)
        if est is None:
            est = Estoque(
                chave=chave,
                loja_id=loja_id,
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

    estado = _estado_completo()
    return {'ok': True, **estado}

def _executar_obter_backup():
    estado = _estado_completo()
    return {'ok': True, 'vendas': estado['vendas'], 'estoque': estado['estoque']}


# ---------------------------------------------------------------- API REST HÍBRIDA
ACOES_ADMIN = {'remover_venda', 'salvar_estoque', 'restaurar_backup', 'obter_backup'}


@app.get('/api/estado')
def api_estado():
    usuario = usuario_atual()
    return jsonify(ok=True, **_estado_completo(usuario))


@app.post('/api/operacao/<acao>')
def api_operacao(acao):
    usuario = usuario_atual()
    if not csrf_valido(request.headers.get('X-CSRF-Token')):
        return jsonify(ok=False, mensagem='Sessão expirada. Atualize a página.'), 403

    if acao in ACOES_ADMIN and usuario.perfil != 'administrador':
        return jsonify(ok=False, mensagem='Acesso restrito ao administrador.'), 403

    data = request.get_json(silent=True) or {}

    try:
        if acao == 'registrar_venda':
            return jsonify(_executar_registrar_venda(data, vendedor=usuario.login, loja_id=usuario.loja_id))
        if acao == 'remover_venda':
            return jsonify(_executar_remover_venda(data))
        if acao == 'salvar_estoque':
            return jsonify(_executar_salvar_estoque(data, loja_id_padrao=usuario.loja_id))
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




with app.app_context():
    db.create_all()
    seed_inicial()


# ---------------------------------------------------------------- ARRANQUE
if __name__ == '__main__':
    with app.app_context():
        db.create_all()
        seed_inicial()
    print('\n=== Abre no browser: http://localhost:5000/ ===')
    app.run(host='127.0.0.1', port=5000, debug=False)
