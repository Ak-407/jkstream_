"""Community accounts, publishing, and footer counts for JK Stream."""
import hashlib
import hmac
import os
import re
import secrets
from pathlib import Path

import click
import requests
from authlib.common.errors import AuthlibBaseError
from authlib.integrations.flask_client import OAuth
from flask import (current_app, jsonify, make_response, redirect, render_template,
                   request, session, url_for)
from flask_login import LoginManager, current_user, login_required, login_user, logout_user
from itsdangerous import BadData, URLSafeTimedSerializer
from joserfc.errors import JoseError
from sqlalchemy import case, func, or_, select
from sqlalchemy.orm import contains_eager
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from werkzeug.security import check_password_hash, generate_password_hash

import payments
from community_db import Job, ListingOrder, Signup, User, account_by_identity, community_counts, db, ensure_schema


VISITOR_COOKIE = 'jk_visitor'
VISITOR_AGE = 365 * 24 * 3600
JOB_TYPES = ('Full-time', 'Part-time', 'Contract', 'Internship', 'Temporary', 'Freelance')
REGIONS = (
    'Jammu & Kashmir', 'Ladakh', 'Andaman & Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh',
    'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh', 'Dadra & Nagar Haveli and Daman & Diu',
    'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala',
    'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland',
    'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura',
    'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
)
DISTRICTS = "Anantnag Bandipora Baramulla Budgam Doda Ganderbal Jammu Kargil Kathua Kishtwar Kulgam Kupwara Leh Poonch Pulwama Rajouri Ramban Reasi Samba Shopian Srinagar Udhampur".split()
JOB_FIELDS = {
    'title': 100, 'occupation': 100, 'job_location': 100, 'job_type': 50,
    'experience': 50, 'salary': 50, 'eligibility': 100, 'functional_area': 100,
    'skills': 1000, 'detail': 3000,
}
AUTH_PAGES = {'login', 'register', 'google_login', 'authorize', 'facebook_login', 'facebook_callback'}


def local_session_key(instance):
    # Flask's signed sessions must survive restarts, including local development.
    directory = Path(instance)
    directory.mkdir(exist_ok=True, parents=True)
    key = directory / 'session.key'
    if not key.exists():
        temporary = directory / ('.session-' + secrets.token_hex(12))
        try:
            with open(temporary, 'xb', opener=lambda path, flags: os.open(path, flags, 0o600)) as file:
                file.write(secrets.token_bytes(32))
            try:
                os.link(temporary, key)
            except FileExistsError:
                pass
        finally:
            temporary.unlink(missing_ok=True)
    return key.read_bytes()


def init_community(app):
    hosted = bool(os.getenv('VERCEL'))
    uri = os.getenv('DATABASE_URL') or os.getenv('POSTGRES_URL')
    if uri and uri.startswith(('postgres://', 'postgresql://')):
        uri = 'postgresql+psycopg://' + uri.split('://', 1)[1]
    key = os.getenv('SECRET_KEY')
    app.secret_key = key or (secrets.token_bytes(32) if hosted else local_session_key(app.instance_path))
    app.config.update(
        SQLALCHEMY_DATABASE_URI=uri or ('sqlite:///:memory:' if hosted else 'sqlite:///jobs.db'),
        SQLALCHEMY_TRACK_MODIFICATIONS=False,
        COMMUNITY_ENABLED=bool(uri and key) if hosted else True,
        SESSION_COOKIE_SECURE=hosted, SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE='Lax',
    )
    if uri and uri.startswith('postgresql'):
        app.config['SQLALCHEMY_ENGINE_OPTIONS'] = {
            'pool_pre_ping': True, 'pool_size': 2, 'max_overflow': 2, 'pool_timeout': 5,
            'connect_args': {'connect_timeout': 5, 'prepare_threshold': None},
        }
    db.init_app(app)
    manager = LoginManager()
    manager.init_app(app, add_context_processor=False)
    manager.user_loader(load_user)
    manager.unauthorized_handler(lambda: redirect(url_for('login', next='/jobform'), 303))

    oauth = OAuth(app)
    oauth.register('google', client_id=os.getenv('GOOGLE_CLIENT_ID'),
                   client_secret=os.getenv('GOOGLE_CLIENT_SECRET'),
                   server_metadata_url='https://accounts.google.com/.well-known/openid-configuration',
                   client_kwargs={'scope': 'openid email profile', 'default_timeout': 10})
    version = 'v27.0'
    oauth.register('facebook', client_id=os.getenv('FACEBOOK_APP_ID'),
                   client_secret=os.getenv('FACEBOOK_APP_SECRET'),
                   authorize_url=f'https://www.facebook.com/{version}/dialog/oauth',
                   access_token_url=f'https://graph.facebook.com/{version}/oauth/access_token',
                   api_base_url=f'https://graph.facebook.com/{version}/',
                   client_kwargs={'scope': 'public_profile,email', 'token_endpoint_auth_method': 'client_secret_post',
                                  'default_timeout': 10})
    app.extensions['community_oauth'] = oauth
    app.config['SOCIAL_ENABLED'] = {
        'google': bool(os.getenv('GOOGLE_CLIENT_ID') and os.getenv('GOOGLE_CLIENT_SECRET')),
        'facebook': bool(os.getenv('FACEBOOK_APP_ID') and os.getenv('FACEBOOK_APP_SECRET')),
    }
    app.context_processor(lambda: {'accounts_enabled': app.config['COMMUNITY_ENABLED'],
                                    'social_enabled': app.config['SOCIAL_ENABLED'],
                                    'current_user': current_user,
                                    'csrf_token': csrf_token, 'return_to': destination(),
                                    'posting_plans': payments.PLANS, 'job_types': JOB_TYPES, 'regions': REGIONS, 'local_districts': DISTRICTS})
    app.add_url_rule('/register', 'register', register, methods=['GET', 'POST'])
    app.add_url_rule('/login', 'login', login, methods=['GET', 'POST'])
    app.add_url_rule('/logout', 'logout', logout, methods=['GET', 'POST'])
    app.add_url_rule('/google-login', 'google_login', start_oauth, defaults={'provider': 'google'})
    app.add_url_rule('/authorize', 'authorize', finish_oauth, defaults={'provider': 'google'})
    app.add_url_rule('/facebook-login', 'facebook_login', start_oauth, defaults={'provider': 'facebook'})
    app.add_url_rule('/oauth/facebook/callback', 'facebook_callback', finish_oauth, defaults={'provider': 'facebook'})
    app.add_url_rule('/api/community-jobs', 'public_jobs', public_jobs)
    app.add_url_rule('/job-posting', 'index5', job_board)
    app.add_url_rule('/jobform', 'index6', login_required(job_form))
    app.add_url_rule('/postjob', 'post_job', login_required(post_job), methods=['POST'])
    app.add_url_rule('/community/stats', 'site_stats', site_stats, methods=['GET', 'POST'])
    app.add_url_rule('/api/mobile/session', 'mobile_session', mobile_session)
    app.add_url_rule('/api/mobile/login', 'mobile_login', login, methods=['POST'])
    app.add_url_rule('/api/mobile/register', 'mobile_register', register, methods=['POST'])
    app.add_url_rule('/api/mobile/logout', 'mobile_logout', logout, methods=['POST'])
    app.add_url_rule('/api/mobile/jobs', 'mobile_publish', mobile_publish, methods=['POST'])
    app.add_url_rule('/api/mobile/jobs/<int:listing>', 'mobile_listing', mobile_listing)
    payments.init_payments(app, valid_form)
    app.after_request(visitor_cookie)
    app.register_error_handler(SQLAlchemyError, database_unavailable)
    app.cli.command('init-community')(initialize_community_database)


def initialize_community_database():
    """Create the community schema or upgrade an existing installation."""
    if not current_app.config['COMMUNITY_ENABLED']:
        raise click.ClickException('Configure the database and session key before initializing.')
    ensure_schema()
    click.echo('Community database is ready.')


def load_user(user_id):
    if current_app.config['COMMUNITY_ENABLED'] and str(user_id).isdecimal():
        ensure_schema()
        return db.session.get(User, int(user_id))
    return None


def destination():
    # Only pages served by this app may receive a completed login.
    target = request.args.get('next') or request.form.get('next')
    return target if target in {'/', '/jobform', '/job-posting', '/resume', '/exam', '/chatmodel'} else '/'


def csrf_token():
    if '_csrf' not in session:
        session['_csrf'] = secrets.token_urlsafe(32)
    return session['_csrf']


def valid_form():
    expected = session.get('_csrf')
    received = request.form.get('csrf_token', '')
    return bool(expected and received.isascii() and hmac.compare_digest(expected, received))


def mobile_session():
    if not current_app.config['COMMUNITY_ENABLED']:
        return jsonify(error='Accounts are temporarily unavailable.'), 503
    username = current_user.username if current_user.is_authenticated else None
    return jsonify(username=username, csrf_token=csrf_token(), regions=REGIONS,
                   districts=DISTRICTS, job_types=JOB_TYPES, posting=payments.posting_info(),
                   submission_id=secrets.token_hex(16) if username else None)


def mobile_publish():
    if not current_user.is_authenticated:
        return jsonify(error='Please sign in to post this job.'), 401
    return post_job()


def mobile_listing(listing):
    if not current_app.config['COMMUNITY_ENABLED']:
        return jsonify(error='Local listings are temporarily unavailable.'), 503
    ensure_schema()
    job = db.session.get(Job, listing) if 0 < listing <= 2147483647 else None
    if job is None:
        return jsonify(error='This listing is no longer available.'), 404
    until = job.listing_order.featured_until if job.listing_order else None
    return jsonify(id=job.id, featured_until=until, **{name: getattr(job, name) for name in JOB_FIELDS})


def auth_page(signup=False, error=None, status=200):
    if request.endpoint in ('mobile_login', 'mobile_register'):
        return jsonify(error=error), status
    return render_template('register.html' if signup else 'login.html', error=error), status


def signed_in(user, target):
    session.clear()
    login_user(user)
    session['username'] = user.username or 'Member'
    if request.endpoint in ('mobile_login', 'mobile_register'):
        session.permanent = True
        return mobile_session()
    return redirect(target, 303)


def email_lookup(email):
    return db.session.scalar(select(User).where(func.lower(User.email) == email).order_by(User.id).limit(1))


def valid_email(email):
    return len(email) <= 120 and re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+', email)


def register():
    if request.method == 'GET':
        return auth_page(True)
    if not current_app.config['COMMUNITY_ENABLED']:
        return auth_page(True, 'Registration is temporarily unavailable.', 503)
    if not valid_form():
        return auth_page(True, 'This form expired. Please submit it again.', 400)
    username = request.form.get('username', '').strip()
    email = request.form.get('email', '').strip().lower()
    password = request.form.get('password', '')
    if not re.fullmatch(r'[A-Za-z0-9._-]{3,50}', username) or not valid_email(email) or not 8 <= len(password) <= 128:
        return auth_page(True, 'Enter a valid email, a 3–50 character username and an 8–128 character password.', 400)
    ensure_schema()
    conflict = 'That email or username is already registered. Try signing in.'
    if email_lookup(email) or account_by_identity('email', username.lower()):
        return auth_page(True, conflict, 409)
    user = User(username=username, email=email, password=generate_password_hash(password))
    try:
        db.session.add(user)
        db.session.flush()
        db.session.add(Signup(user_id=user.id, provider='email', subject=username.lower()))
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return auth_page(True, conflict, 409)
    return signed_in(user, destination())


def login():
    if request.method == 'GET':
        return auth_page()
    if not current_app.config['COMMUNITY_ENABLED']:
        return auth_page(error='Sign-in is temporarily unavailable.', status=503)
    if not valid_form():
        return auth_page(error='This form expired. Please submit it again.', status=400)
    name = request.form.get('username', '').strip().lower()
    password = request.form.get('password', '')
    user = None
    if name and len(name) <= 120 and password and len(password) <= 4096:
        ensure_schema()
        user = email_lookup(name) if '@' in name else None
        if user is None:
            user = account_by_identity('email', name)
    if user and user.password:
        if re.fullmatch('[0-9a-f]{32}', user.password):
            # Upgrade a successful login from the original SQLite accounts.
            if hmac.compare_digest(hashlib.md5(password.encode(), usedforsecurity=False).hexdigest(), user.password):
                user.password = generate_password_hash(password)
                db.session.commit()
                return signed_in(user, destination())
        elif check_password_hash(user.password, password):
            return signed_in(user, destination())
    return auth_page(error='Check your username or email and password, or use the provider you registered with.', status=401)


def logout():
    if request.method == 'GET':
        return render_template('logout.html')
    if not valid_form():
        if request.endpoint == 'mobile_logout':
            return jsonify(error='Your session changed. Please try again.'), 400
        return render_template('logout.html', error='This form expired. Please submit it again.'), 400
    logout_user()
    session.clear()
    if request.endpoint == 'mobile_logout':
        return jsonify(username=None)
    return redirect(url_for('index'), 303)


def start_oauth(provider):
    if not current_app.config['COMMUNITY_ENABLED'] or not current_app.config['SOCIAL_ENABLED'][provider]:
        return auth_page(error=f'{provider.title()} sign-in is unavailable. You can use email when available.', status=503)
    endpoint = 'authorize' if provider == 'google' else 'facebook_callback'
    callback = os.getenv(provider.upper() + '_REDIRECT_URI') or url_for(endpoint, _external=True,
                     _scheme='https' if os.getenv('VERCEL') else request.scheme)
    session['after_' + provider] = destination()
    try:
        return current_app.extensions['community_oauth'].create_client(provider).authorize_redirect(callback)
    except (AuthlibBaseError, requests.RequestException, ValueError):
        return auth_page(error=f'{provider.title()} could not be reached. Please try again.', status=502)


def provider_profile(provider, client):
    token = client.authorize_access_token()
    if provider == 'google':
        # Authlib validates the ID token's signature, issuer, audience, expiry, and nonce.
        info = token.get('userinfo') or {}
        if info.get('email_verified') is not True:
            raise ValueError('Google did not confirm the email')
        return info.get('sub'), info.get('name'), info.get('email')
    proof = hmac.new(os.environ['FACEBOOK_APP_SECRET'].encode(), token['access_token'].encode(),
                     hashlib.sha256).hexdigest()
    response = client.get('me', params={'fields': 'id,name,email', 'appsecret_proof': proof}, token=token)
    response.raise_for_status()
    info = response.json()
    return info.get('id'), info.get('name'), info.get('email')


def finish_oauth(provider):
    if not current_app.config['COMMUNITY_ENABLED'] or not current_app.config['SOCIAL_ENABLED'][provider]:
        return auth_page(error=f'{provider.title()} sign-in is unavailable.', status=503)
    target = session.pop('after_' + provider, '/')
    if request.args.get('error') == 'access_denied':
        return auth_page(error='Sign-in was cancelled. Choose another method or try again.')
    try:
        subject, name, email = provider_profile(provider, current_app.extensions['community_oauth'].create_client(provider))
        if not isinstance(subject, str) or not 0 < len(subject) <= 200:
            raise ValueError('Missing provider identity')
        email = (email or '').strip().lower() or None
        if (provider == 'google' or email) and not valid_email(email or ''):
            raise ValueError('Invalid provider email')
    except (AuthlibBaseError, JoseError, requests.RequestException, KeyError, TypeError, ValueError):
        return auth_page(error='Sign-in could not be verified. Start again using the provider button.', status=400)
    ensure_schema()
    user = account_by_identity(provider, subject)
    if user:
        return signed_in(user, target)
    conflict = 'An account already uses this email. Sign in with the method you used to create it.'
    if email and email_lookup(email):
        return auth_page(error=conflict, status=409)
    user = User(username=(name or provider.title() + ' member')[:50], email=email,
                google_id=subject if provider == 'google' else None)
    try:
        db.session.add(user)
        db.session.flush()
        db.session.add(Signup(user_id=user.id, provider=provider, subject=subject))
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        user = account_by_identity(provider, subject)
        if not user:
            return auth_page(error=conflict, status=409)
    return signed_in(user, target)


def featured_rank(stamp):
    return case((ListingOrder.featured_until > stamp, 1), else_=0)


def public_jobs():
    """Featured jobs first, then newest listings. Retain the original integer cursor."""
    if not current_app.config['COMMUNITY_ENABLED']:
        return jsonify(items=[], before=None)
    ensure_schema()
    stamp = payments.now()
    rank = featured_rank(stamp)
    query = select(Job.id, Job.title, Job.job_location, Job.salary, Job.job_type,
                   Job.occupation, ListingOrder.featured_until).outerjoin(Job.listing_order)
    before = request.args.get('before', type=int)
    if before is not None:
        if before < 1 or before > 2147483647:
            return jsonify(items=[], before=None)
        until = db.session.scalar(select(ListingOrder.featured_until).where(ListingOrder.job_id == before))
        if until and until > stamp:
            query = query.where(or_(rank == 0, Job.id < before))
        else:
            query = query.where(rank == 0, Job.id < before)
    rows = db.session.execute(query.order_by(rank.desc(), Job.id.desc()).limit(101)).mappings().all()
    return jsonify(items=[dict(row) for row in rows[:100]], before=rows[99]['id'] if len(rows)>100 else None)


def job_board():
    stamp = payments.now()
    jobs = []
    if current_app.config['COMMUNITY_ENABLED']:
        ensure_schema()
        listing = request.args.get('listing', type=int)
        query = (select(Job).outerjoin(Job.listing_order).options(contains_eager(Job.listing_order))
                 .order_by(featured_rank(stamp).desc(), Job.id.desc()))
        if listing and 0 < listing <= 2147483647:
            query = query.where(Job.id == listing)
        jobs = db.paginate(query, per_page=24, max_per_page=24, error_out=False)
    return render_template('job-posting.html', jobs=jobs, stamp=stamp, plans=payments.PLANS)


def job_form(error=None, status=200):
    if request.endpoint == 'mobile_publish':
        return jsonify(error=error), status
    form_id = request.form.get('submission_id', '')
    if not re.fullmatch('[0-9a-f]{32}', form_id):
        form_id = secrets.token_hex(16)
    return render_template('jobform.html', submission_id=form_id, error=error, posting=payments.posting_info()), status


def post_job():
    if not valid_form():
        return job_form('This form expired. Please submit it again.', 400)
    form_id = request.form.get('submission_id', '')
    if not re.fullmatch('[0-9a-f]{32}', form_id):
        return job_form('Please review the job and submit this form again.', 400)
    fields = {name: request.form.get(name, '').strip() for name in JOB_FIELDS}
    if 'region' in request.form:
        region = request.form.get('region')
        if region not in REGIONS:
            return job_form('Choose a state or union territory.', 400)
        if fields['job_location']:
            fields['job_location'] += ', ' + region
    for name, limit in JOB_FIELDS.items():
        if not fields[name] or len(fields[name]) > limit:
            label = name.replace('job_', '').replace('_', ' ').capitalize()
            return job_form(f'{label} is required and must fit within {limit} characters.', 400)
    if fields['job_type'] not in JOB_TYPES:
        return job_form('Choose one of the listed job types.', 400)
    key = hashlib.sha256(f'{current_user.id}:{form_id}'.encode()).hexdigest()
    plan = request.form.get('plan')
    if plan not in payments.PLANS:
        return job_form('Choose a posting plan. Update JK Stream if you do not see the plans.', 400)
    order = payments.save_draft(key, fields, plan)
    if not order:
        return job_form('This form was already saved. Open My postings or start a new form.', 409)
    if request.endpoint == 'mobile_publish':
        return jsonify(payments.snapshot(order)), 200 if order.job_id else 202
    return redirect(url_for('posting_checkout', ref=order.ref), 303)


def browser_id():
    cookie = request.cookies.get(VISITOR_COOKIE, '')
    if not cookie or len(cookie) > 200:
        return None
    try:
        return URLSafeTimedSerializer(current_app.secret_key, salt='community-visitor').loads(cookie, max_age=VISITOR_AGE)
    except BadData:
        return None


def set_visitor_cookie(response):
    token = URLSafeTimedSerializer(current_app.secret_key, salt='community-visitor').dumps(secrets.token_hex(16))
    response.set_cookie(VISITOR_COOKIE, token, max_age=VISITOR_AGE, httponly=True,
                        secure=current_app.config['SESSION_COOKIE_SECURE'], samesite='Lax')


def visitor_cookie(response):
    full_page = response.mimetype == 'text/html' and request.endpoint not in {'static', 'feed_cards', 'guest_home'}
    if (current_app.config['COMMUNITY_ENABLED'] and full_page and request.method == 'GET'
            and response.status_code == 200 and not browser_id()):
        set_visitor_cookie(response)
        response.cache_control.private = True
        response.cache_control.no_store = True
    if request.path.startswith(('/api/mobile/', '/payments/')):
        response.cache_control.no_store = True
        response.cache_control.private = True
    if request.endpoint in AUTH_PAGES | {'logout', 'index6', 'post_job', 'site_stats'} or (full_page and session.get('_user_id')):
        response.cache_control.no_store = True
        response.cache_control.private = True
    return response


def site_stats():
    if not current_app.config['COMMUNITY_ENABLED']:
        return jsonify(error='Community counts are temporarily unavailable.'), 503
    if request.method == 'POST' and request.headers.get('Sec-Fetch-Site') == 'cross-site':
        return jsonify(error='Open JK Stream to record a visit.'), 403
    ensure_schema()
    visitor = browser_id() if request.method == 'POST' else None
    response = jsonify(community_counts(hashlib.sha256(visitor.encode()).hexdigest() if visitor else None))
    if request.method == 'POST' and not visitor:
        # A CDN-served homepage has no per-browser cookie. Count only once the browser returns it.
        set_visitor_cookie(response)
        response.headers['X-JK-Visit'] = 'confirm'
    return response


def database_unavailable(error):
    db.session.rollback()
    current_app.logger.warning('Community database unavailable (%s)', type(error).__name__)
    if request.path.startswith(('/api/mobile/', '/payments/')):
        return jsonify(error='The database is temporarily unavailable. Please retry shortly.'), 503
    if request.endpoint == 'site_stats':
        return jsonify(error='Community counts are temporarily unavailable.'), 503
    return make_response(render_template('error.html',
                         error_message='The community database is temporarily unavailable. Please try again shortly.'), 503)
