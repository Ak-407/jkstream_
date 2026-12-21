import hashlib
import hmac
import json
import time
import os
import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

from joserfc import jwt
from joserfc.jwk import RSAKey
from requests import Response

from bs4 import BeautifulSoup
from flask import Flask

from community import init_community
from community_db import Job, Signup, User, Visitor, db


ROOT = Path(__file__).resolve().parents[1]
OPENING = dict(title='Staff nurse', occupation='Nursing', job_location='Srinagar',
               job_type='Full-time', salary='₹25,000–₹35,000', experience='0–2 years',
               eligibility='B.Sc. Nursing', functional_area='Healthcare',
               skills='Patient care', detail='Work with our clinical team. ' * 10)
ACCOUNT = dict(username='NewMember', email='Member@Example.org', password='correct-passphrase')


def inputs(response):
    page = BeautifulSoup(response.data, 'html.parser')
    return {i['name']: i.get('value', '') for i in page.select('form input[type=hidden]')}


class CommunityFixture:
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.file = Path(self.temp.name) / 'community.sqlite'
        env = patch.dict(os.environ, {
            'DATABASE_URL': 'sqlite:///' + str(self.file), 'SECRET_KEY': 'test-only-stable-session',
            'GOOGLE_CLIENT_ID': 'test-google', 'GOOGLE_CLIENT_SECRET': 'test-google-secret',
            'FACEBOOK_APP_ID': 'test-facebook', 'FACEBOOK_APP_SECRET': 'test-facebook-secret',
        })
        env.start()
        self.addCleanup(env.stop)
        self.app = Flask(__name__, root_path=str(ROOT))
        self.app.testing = True
        init_community(self.app)
        self.app.add_url_rule('/', 'index', lambda: 'JK Stream')
        self.app.config.update(PAYMENT_ENV='local', RAZORPAY_KEY_ID='rzp_test_example',
                               RAZORPAY_KEY_SECRET='test-api', RAZORPAY_WEBHOOK_SECRET='test-hook')
        self.client = self.app.test_client()

    def capture(self, ref):
        csrf = self.client.get('/api/mobile/session').json['csrf_token']
        path = '/api/mobile/postings/' + ref
        def remote(_, body):
            return dict(body, id='order_example', status='created')
        with patch('payments.gateway', side_effect=remote):
            result = self.client.post(path + '/start', data={'csrf_token':csrf})
        self.assertEqual(result.status_code, 200)
        payment = dict(id='pay_example', order_id='order_example', currency='INR',
                       amount=result.json['gateway']['amount'], status='captured', captured=True)
        raw = json.dumps({'event':'payment.captured', 'payload':{'payment':{'entity':payment}}}).encode()
        signature = hmac.new(b'test-hook', raw, hashlib.sha256).hexdigest()
        response = self.client.post('/payments/razorpay/webhook', data=raw,
                                    headers={'X-Razorpay-Signature':signature})
        self.assertEqual(response.status_code, 204)
        return self.client.post(path + '/check', data={'csrf_token':csrf}).json['id']


class CommunityFlows(CommunityFixture, unittest.TestCase):

    def test_mobile_auth_publishing_logout(self):
        def post(path, **data):
            response = self.client.post('/api/mobile/' + path, data=data)
            self.assertTrue(response.is_json)
            self.assertIn('no-store', response.headers['Cache-Control'])
            return response

        def state():
            return self.client.get('/api/mobile/session').get_json()

        self.assertIsNone(state()['username'])
        self.assertEqual(post('jobs', **OPENING).status_code, 401)
        self.assertEqual(post('register', **ACCOUNT).status_code, 400)
        account = post('register', csrf_token=state()['csrf_token'], **ACCOUNT).get_json()
        self.assertEqual(account['username'], ACCOUNT['username'])
        self.assertNotIn('password', account)
        self.assertEqual(state()['username'], ACCOUNT['username'])
        data = {**OPENING, 'plan':'standard', 'region': 'Jammu & Kashmir', 'csrf_token': account['csrf_token'],
                'submission_id': account['submission_id']}
        self.assertEqual(post('jobs', **dict(data, csrf_token='wrong')).status_code, 400)
        result = post('jobs', **data)
        self.assertEqual(result.status_code, 202)
        self.assertIsNone(result.json['id'])
        self.assertEqual(post('jobs', **data).get_json(), result.get_json())
        url = '/api/mobile/jobs/' + str(self.capture(result.json['ref']))
        listing = self.app.test_client().get(url).get_json()
        self.assertEqual(listing['title'], OPENING['title'])
        self.assertNotIn('author_id', listing)
        self.assertNotIn('submission_key', listing)
        self.assertEqual(post('logout').status_code, 400)
        self.assertEqual(post('logout', csrf_token=state()['csrf_token']).status_code, 200)
        self.assertIsNone(state()['username'])
        self.assertEqual(post('jobs', **data).status_code, 401)
        self.assertEqual(post('login', csrf_token=state()['csrf_token'],
                              username=ACCOUNT['email'], password='incorrect').status_code, 401)
        for name in (ACCOUNT['email'], ACCOUNT['username']):
            result = post('login', csrf_token=state()['csrf_token'],
                          username=name, password=ACCOUNT['password'])
            self.assertEqual(result.get_json()['username'], ACCOUNT['username'])
            self.assertEqual(self.client.get('/jobform').status_code, 200)
            post('logout', csrf_token=state()['csrf_token'])

    def signup(self, client=None, account=None, target='/jobform'):
        client = client or self.client
        form = inputs(client.get('/register', query_string={'next': target}))
        return client.post('/register', data={**form, **(account or ACCOUNT)})

    def test_guest_can_browse_but_only_an_account_can_publish(self):
        self.assertEqual(self.client.get('/job-posting').status_code, 200)
        for response in (self.client.get('/jobform'), self.client.post('/postjob', data=OPENING)):
            self.assertEqual(response.status_code, 303)
            self.assertEqual(response.location, '/login?next=/jobform')
        self.assertEqual(self.signup().location, '/jobform')
        form = inputs(self.client.get('/jobform'))
        self.assertEqual(self.client.post('/postjob', data=OPENING).status_code, 400)
        self.assertEqual(self.client.post('/postjob', data={**form, **OPENING, 'occupation': ''}).status_code, 400)
        data = {**form, **OPENING, 'plan':'standard', 'author_id': '9898'}
        first = self.client.post('/postjob', data=data)
        self.assertEqual(first.status_code, 303)
        self.assertEqual(self.client.post('/postjob', data=data).location, first.location)
        self.assertEqual(self.app.test_client().get('/api/community-jobs').json['items'], [])
        self.capture(first.location.split('/')[-1])
        board = self.app.test_client().get('/job-posting').get_data(as_text=True)
        self.assertIn('Nursing', board)
        self.assertIn(OPENING['salary'], board)
        self.assertIn(OPENING['detail'].strip(), board)
        with self.app.app_context():
            self.assertEqual(Job.query.count(), 1)
            self.assertEqual(Job.query.one().author_id, User.query.one().id)
        self.assertEqual(self.client.post('/logout', data=inputs(self.client.get('/logout'))).status_code, 303)
        self.assertEqual(self.client.get('/jobform').status_code, 303)
        for ident in ('newmember', 'MEMBER@EXAMPLE.ORG'):
            c = self.app.test_client()
            form = inputs(c.get('/login?next=/jobform'))
            self.assertEqual(c.post('/login', data={**form,'username':ident,'password':'wrong'}).status_code, 401)
            self.assertEqual(c.post('/login', data={**form,'username':ident,'password':ACCOUNT['password']}).location, '/jobform')

    def test_local_listing_summaries_and_detail_link(self):
        self.signup()
        form = inputs(self.client.get('/jobform'))
        data = {**form, **OPENING, 'plan':'featured', 'region': 'Jammu & Kashmir'}
        self.assertEqual(self.client.post('/postjob', data={**data, 'region': 'Invalid'}).status_code, 400)
        result = self.client.post('/postjob', data=data)
        self.assertEqual(result.status_code, 303)
        self.capture(result.location.split('/')[-1])
        guest = self.app.test_client()
        item, = guest.get('/api/community-jobs').get_json()['items']
        self.assertEqual(item['job_location'], 'Srinagar, Jammu & Kashmir')
        self.assertNotIn('author_id', item)
        self.assertNotIn('submission_key', item)
        page = guest.get('/job-posting', query_string={'listing':item['id']})
        self.assertIn(OPENING['detail'].strip(), page.get_data(as_text=True))

    def test_registration_validates_and_preserves_existing_accounts(self):
        self.assertEqual(self.signup(target='//example.org').location, '/')
        for account, code in (({**ACCOUNT, 'email': 'second@example.org', 'username': 'newmember'},409),
                              ({**ACCOUNT, 'username': 'Another'},409),
                              ({**ACCOUNT, 'email': 'invalid'},400),
                              ({**ACCOUNT, 'password': 's'},400)):
            self.assertEqual(self.signup(self.app.test_client(), account).status_code, code)
        self.assertEqual(self.client.get('/community/stats').json['accounts'],1)

    def test_counts_include_visit_records_already_in_the_database(self):
        self.client.get('/community/stats')
        with self.app.app_context():
            db.session.add(Visitor(browser_hash=hashlib.sha256(b'prior-visit').hexdigest()))
            db.session.commit()
        self.assertEqual(self.client.get('/community/stats').json['visitors'], 1)
        self.client.get('/login')
        for _ in range(2):
            self.assertEqual(self.client.post('/community/stats').json['visitors'], 2)

    def test_first_visit_from_the_static_homepage(self):
        from app import app as site
        from scripts.prepare_vercel import write_guest_home

        output = Path(self.temp.name) / 'guest-home.html'
        write_guest_home(output)
        page = BeautifulSoup(output.read_bytes(), 'html.parser')
        self.assertIsNotNone(page.select_one('a[href="/login"]'))
        self.assertIsNotNone(page.select_one('#news-container article a'))
        self.assertIsNotNone(page.select_one('[data-community-stats]'))
        self.assertIsNone(page.select_one('input[name=csrf_token]'))
        fallback = site.test_client().get('/guest-home.html')
        self.assertEqual(fallback.status_code, 200)
        self.assertIn(b'id="news-container"', fallback.data)
        self.assertNotIn('Set-Cookie', fallback.headers)
        fallback.close()
        bootstrap = self.client.post('/community/stats')
        self.assertEqual(bootstrap.headers['X-JK-Visit'], 'confirm')
        self.assertEqual(bootstrap.json['visitors'], 0)
        for _ in range(2):
            counted = self.client.post('/community/stats')
            self.assertNotIn('X-JK-Visit', counted.headers)
            self.assertEqual(counted.json['visitors'], 1)

    def test_unique_visitors_across_requests_and_sign_in(self):
        self.assertEqual(self.client.get('/community/stats').json['visitors'], 0)
        self.assertEqual(self.client.post('/community/stats').json['visitors'], 0)
        self.client.get('/login')
        cookie = self.client.get_cookie('jk_visitor').value
        def record(_):
            c = self.app.test_client()
            c.set_cookie('jk_visitor', cookie)
            return c.post('/community/stats').json['visitors']
        with ThreadPoolExecutor(6) as pool:
            self.assertEqual(list(pool.map(record, range(10))), [1] * 10)
        self.signup()
        self.assertEqual(self.client.post('/community/stats').json['visitors'], 1)
        other = self.app.test_client()
        other.get('/register')
        self.assertEqual(other.post('/community/stats',headers={'Sec-Fetch-Site':'cross-site'}).status_code,403)
        self.assertEqual(other.post('/community/stats').json['visitors'], 2)

    def test_oauth_first_registration_repeat_and_email_collisions(self):
        # Provider payloads stand in for consent by a real Google/Facebook account.
        self.signup()
        with patch('community.provider_profile', return_value=('google-A', 'Nurse', 'a@example.org')):
            for _ in range(2):
                c = self.app.test_client()
                with c.session_transaction() as s: s['after_google']='/jobform'
                self.assertEqual(c.get('/authorize').location, '/jobform')
                self.assertEqual(c.get('/jobform').status_code, 200)
        with patch('community.provider_profile',return_value=('facebook-A','Nurse',None)):
            for _ in range(2):
                self.assertEqual(self.app.test_client().get('/oauth/facebook/callback').status_code,303)
        with patch('community.provider_profile',return_value=('facebook-B','Member','member@example.org')):
            self.assertEqual(self.app.test_client().get('/oauth/facebook/callback').status_code,409)
        self.assertEqual(self.client.get('/community/stats').json,dict(accounts=3,google=1,facebook=1,visitors=0))

    def test_facebook_authorization_state_and_cancellation(self):
        start=self.client.get('/facebook-login?next=/jobform')
        self.assertTrue(start.location.startswith('https://www.facebook.com/'))
        self.assertIn('state=',start.location)
        self.assertIn('client_id=test-facebook',start.location)
        self.assertEqual(self.client.get('/oauth/facebook/callback?state=unknown&code=test').status_code,400)
        self.assertEqual(self.client.get('/authorize?error=access_denied').status_code,200)
        self.assertEqual(self.client.get('/community/stats').json['accounts'],0)

    def test_signed_google_token_and_facebook_profile_exchange(self):
        # Network responses belong to a local test issuer. Authlib processes the real
        # code-flow state, nonce, signature, issuer and audience checks.
        issuer = 'https://accounts.google.com'
        key = RSAKey.generate_key(parameters={'kid': 'test-signing-key'})
        google = self.app.extensions['community_oauth'].create_client('google')
        google.server_metadata.update({
            '_loaded_at': time.time(), 'issuer': issuer,
            'authorization_endpoint': issuer + '/o/oauth2/v2/auth',
            'token_endpoint': 'https://oauth2.googleapis.com/token',
            'jwks': {'keys':[key.as_dict()]}, 'id_token_signing_alg_values_supported':['RS256'],
        })
        start = self.client.get('/google-login?next=/jobform')
        args = parse_qs(urlsplit(start.location).query)
        self.assertEqual(args['redirect_uri'], ['http://localhost/authorize'])
        now = int(time.time())
        claims = {'iss':issuer,'sub':'stable-google-id','aud':'test-google','iat':now,'exp':now+300,
                  'nonce':args['nonce'][0],'email':'member@social.example','email_verified':True,'name':'Member'}
        signed = jwt.encode({'alg':'RS256','kid':'test-signing-key'},claims,key)

        def json_response(url, data):
            response = Response()
            response.status_code = 200
            response.url = url
            response.headers['Content-Type'] = 'application/json'
            response._content = json.dumps(data).encode()
            return response

        def provider(request, **kwargs):
            if request.url == 'https://oauth2.googleapis.com/token':
                return json_response(request.url, {'access_token':'google-test-access','token_type':'Bearer','id_token':signed})
            if request.url.endswith('/oauth/access_token'):
                return json_response(request.url, {'access_token':'facebook-test-access','token_type':'Bearer'})
            if '/me?' in request.url:
                self.assertIn('appsecret_proof=', request.url)
                return json_response(request.url, {'id':'stable-facebook-id','name':'Another member'})
            self.fail('Unexpected OAuth request')

        with patch('requests.sessions.Session.send', side_effect=provider):
            callback = self.client.get('/authorize', query_string={'code':'test-code','state':args['state'][0]})
            self.assertEqual(callback.location, '/jobform')
            c = self.app.test_client()
            start = c.get('/facebook-login?next=/jobform')
            args = parse_qs(urlsplit(start.location).query)
            self.assertEqual(args['redirect_uri'], ['http://localhost/oauth/facebook/callback'])
            callback = c.get('/oauth/facebook/callback',query_string={'code':'test-code','state':args['state'][0]})
            self.assertEqual(callback.location, '/jobform')
        self.assertEqual(self.client.get('/community/stats').json,
                         dict(accounts=2, google=1, facebook=1, visitors=0))

    def test_legacy_database_keeps_accounts_posts_and_signup_methods(self):
        with sqlite3.connect(self.file) as old:
            old.executescript("""
                CREATE TABLE user(id INTEGER PRIMARY KEY, username VARCHAR(50), email VARCHAR(120) UNIQUE,
                    password VARCHAR(200), google_id VARCHAR(200), profile_pic VARCHAR(300));
                CREATE TABLE job(id INTEGER PRIMARY KEY, title VARCHAR(100), job_location VARCHAR(100),
                    experience VARCHAR(50), salary VARCHAR(50), job_type VARCHAR(50), eligibility VARCHAR(100),
                    functional_area VARCHAR(100), detail VARCHAR(100), skills TEXT);
                INSERT INTO user(id,username,email,password,google_id) VALUES(2,'Legacy Google','g@example.org','','stable-G');
                INSERT INTO job(id,title,functional_area,detail) VALUES(7,'Older opening','Education','Teaching');
            """)
            old.execute("INSERT INTO user(id,username,email,password) VALUES(1,?,?,?)",
                        ('Legacy','Old@example.org',hashlib.md5(b'old-password',usedforsecurity=False).hexdigest()))
        self.assertEqual(self.client.get('/community/stats').json,dict(accounts=2,google=1,facebook=0,visitors=0))
        self.assertIn('Older opening',self.client.get('/job-posting').get_data(as_text=True))
        data=inputs(self.client.get('/login'))
        self.assertEqual(self.client.post('/login',data={**data,'username':'OLD@example.org','password':'old-password'}).status_code,303)
        with self.app.app_context():
            self.assertNotEqual(len(db.session.get(User,1).password),32)
            self.assertIsNone(db.session.get(Job,7).author_id)
            self.assertEqual(db.session.get(Signup,2).subject,'stable-G')


if __name__ == '__main__':
    unittest.main()
