"""Autenticação HTTP e autorização dos eventos Socket.IO."""
import os
import secrets
import time
from functools import wraps
from datetime import timedelta
import click
from flask import session, request, redirect, url_for, render_template, jsonify, abort
from flask_socketio import emit, disconnect
from werkzeug.security import generate_password_hash, check_password_hash
from models import db, Usuario, SessaoLogin


def instalar_auth(app, socketio):
    chave = os.environ.get('SECRET_KEY')
    if not chave or len(chave) < 32:
        raise RuntimeError('Defina SECRET_KEY com pelo menos 32 caracteres aleatórios.')
    app.config.update(
        SECRET_KEY=chave,
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE='Lax',
        SESSION_COOKIE_SECURE=os.environ.get('COOKIE_SECURE', '0') == '1',
        PERMANENT_SESSION_LIFETIME=timedelta(hours=8),
        MAX_CONTENT_LENGTH=8 * 1024 * 1024,
    )
    conexoes = {}

    def usuario_atual():
        token = session.get('login_token')
        if not token:
            return None
        registro = db.session.get(SessaoLogin, token)
        if not registro or registro.expira <= int(time.time()):
            return None
        usuario = db.session.get(Usuario, registro.usuario_id)
        return usuario if usuario and usuario.ativo else None

    def csrf():
        if 'csrf' not in session:
            session['csrf'] = secrets.token_urlsafe(32)
        return session['csrf']

    def csrf_valido(valor):
        esperado = session.get('csrf')
        return isinstance(valor, str) and isinstance(esperado, str) and secrets.compare_digest(valor, esperado)

    def revogar(token):
        if not token:
            return
        registro = db.session.get(SessaoLogin, token)
        if registro:
            db.session.delete(registro)
            db.session.commit()
        for sid, ligado in list(conexoes.items()):
            if ligado == token:
                socketio.emit('sessao_encerrada', to=sid)
                socketio.server.disconnect(sid, namespace='/')
                conexoes.pop(sid, None)

    @app.before_request
    def proteger_http():
        if request.endpoint in ('login', 'static'):
            if request.endpoint == 'static':
                arquivo = request.view_args.get('filename', '')
                # Nenhuma página HTML da pasta estática é pública.
                if arquivo.lower().endswith(('.html', '.htm')) and not usuario_atual():
                    return redirect(url_for('login'))
            return None
        if not usuario_atual():
            if request.path.startswith('/auth/') or request.path.startswith('/api/'):
                return jsonify(ok=False, mensagem='Faça login novamente.'), 401
            return redirect(url_for('login'))

    @app.after_request
    def headers(resposta):
        if request.endpoint != 'static':
            resposta.headers['Cache-Control'] = 'no-store'
        resposta.headers['X-Content-Type-Options'] = 'nosniff'
        resposta.headers['X-Frame-Options'] = 'DENY'
        return resposta

    @app.route('/login', methods=['GET', 'POST'])
    def login():
        erro = None
        if request.method == 'POST':
            if not csrf_valido(request.form.get('csrf')):
                abort(400)
            nome = request.form.get('login', '').strip().lower()
            senha = request.form.get('senha', '')
            usuario = Usuario.query.filter_by(login=nome).first()
            # Também calcula um hash no caso de usuário inexistente.
            valido = check_password_hash(usuario.senha_hash if usuario else hash_falso, senha)
            if usuario and usuario.ativo and valido:
                revogar(session.get('login_token'))
                session.clear()
                token = secrets.token_urlsafe(32)
                db.session.add(SessaoLogin(token=token, usuario_id=usuario.id, expira=int(time.time()) + 28800))
                db.session.commit()
                session['login_token'] = token
                session.permanent = True
                csrf()
                return redirect(url_for('index'))
            erro = 'Usuário ou senha inválidos.'
        return render_template('login.html', csrf=csrf(), erro=erro), (401 if erro else 200)

    hash_falso = generate_password_hash(secrets.token_urlsafe(32))

    @app.get('/auth/me')
    def minha_conta():
        usuario = usuario_atual()
        return jsonify(login=usuario.login, perfil=usuario.perfil, csrf=csrf())

    @app.post('/auth/logout')
    def logout():
        if not csrf_valido(request.headers.get('X-CSRF-Token')):
            abort(400)
        revogar(session.get('login_token'))
        session.clear()
        return jsonify(ok=True)

    @app.cli.command('criar-usuario')
    @click.option('--login', prompt=True)
    @click.option('--perfil', type=click.Choice(['administrador', 'vendedor']), prompt=True)
    @click.password_option(confirmation_prompt=True)
    def criar_usuario(login, perfil, password):
        nome = login.strip().lower()
        if not nome or len(nome) > 80 or len(password) < 12:
            raise click.ClickException('Login de 1–80 caracteres e senha de pelo menos 12 caracteres.')
        if Usuario.query.filter_by(login=nome).first():
            raise click.ClickException('Esse usuário já existe.')
        db.session.add(Usuario(login=nome, perfil=perfil, senha_hash=generate_password_hash(password)))
        db.session.commit()
        click.echo('Usuário criado.')

    @app.cli.command('redefinir-senha')
    @click.option('--login', prompt=True)
    @click.password_option(confirmation_prompt=True)
    def redefinir_senha(login, password):
        usuario = Usuario.query.filter_by(login=login.strip().lower()).first()
        if not usuario or len(password) < 12:
            raise click.ClickException('Usuário inexistente ou senha com menos de 12 caracteres.')
        usuario.senha_hash = generate_password_hash(password)
        SessaoLogin.query.filter_by(usuario_id=usuario.id).delete()
        db.session.commit()
        click.echo('Senha alterada e sessões revogadas. Reinicie a aplicação para desligar conexões existentes.')

    def guard(admin=False):
        def decorar(func):
            @wraps(func)
            def protegido(*args, **kwargs):
                usuario = usuario_atual()
                if not usuario:
                    emit('sessao_encerrada')
                    disconnect()
                    return {'ok': False, 'mensagem': 'Sessão encerrada.'}
                if admin and usuario.perfil != 'administrador':
                    return {'ok': False, 'mensagem': 'Ação permitida apenas ao administrador.'}
                return func(*args, **kwargs)
            return protegido
        return decorar

    def aceitar_conexao(auth):
        if not usuario_atual() or not isinstance(auth, dict) or not csrf_valido(auth.get('csrf')):
            return False
        conexoes[request.sid] = session['login_token']
        return True

    def desligar_conexao():
        conexoes.pop(request.sid, None)

    # Revoga sockets expirados antes que recebam novos broadcasts.
    def limpar_conexoes():
        agora = int(time.time())
        for sid, token in list(conexoes.items()):
            registro = db.session.get(SessaoLogin, token)
            usuario = db.session.get(Usuario, registro.usuario_id) if registro else None
            if not registro or registro.expira <= agora or not usuario or not usuario.ativo:
                socketio.emit('sessao_encerrada', to=sid)
                socketio.server.disconnect(sid, namespace='/')
                conexoes.pop(sid, None)

    return guard, aceitar_conexao, desligar_conexao, limpar_conexoes, usuario_atual, csrf_valido
