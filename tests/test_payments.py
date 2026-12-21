"""Exercise real Flask routes against a temporary DB and simulated Razorpay responses."""
import hashlib
import hmac
import json
import subprocess
import sys
from pathlib import Path
import unittest
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch

import requests

import payments
from community_db import Job, ListingOrder, db
from test_community import ACCOUNT, OPENING, CommunityFixture


class ListingPayments(CommunityFixture, unittest.TestCase):
    def setUp(self):
        super().setUp()
        csrf = self.client.get('/api/mobile/session').json['csrf_token']
        self.state = self.client.post('/api/mobile/register', data=dict(ACCOUNT, csrf_token=csrf)).json
        self.csrf = self.state['csrf_token']
        self.form = dict(OPENING, region='Jammu & Kashmir', submission_id=self.state['submission_id'],
                         csrf_token=self.csrf)
        self.payment = dict(id='pay_42', order_id='order_42', amount=9900, currency='INR',
                            status='captured', captured=True, amount_refunded=0)
        self.receipt = dict(razorpay_payment_id='pay_42', razorpay_order_id='order_42',
                            razorpay_signature=hmac.new(b'test-api', b'order_42|pay_42', hashlib.sha256).hexdigest())

    def draft(self, **values):
        draft = self.client.post('/api/mobile/jobs', data=dict(self.form, **values))
        self.assertEqual(draft.status_code, 202)
        self.assertEqual(draft.json['state'], 'draft')
        self.ref = draft.json['ref']
        self.url = '/api/mobile/postings/' + self.ref + '/'
        return draft.json

    def call(self, action, **values):
        return self.client.post(self.url + action, data={'csrf_token':self.csrf, **values})

    def start(self):
        self.draft(amount=1, status='paid', featured_until=9999999999)
        def remote(endpoint, body):
            self.assertEqual(endpoint, 'orders')
            self.assertEqual(body, dict(amount=9900, currency='INR', receipt='jk_' + self.ref, partial_payment=False))
            return dict(body, id='order_42', status='created')
        with patch('payments.gateway', side_effect=remote):
            result = self.call('start')
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json['gateway']['amount'], 9900)
        self.assertNotIn('test-api', result.text)
        self.assertNotIn('test-hook', result.text)
        return result.json

    def hook(self, payment=None, event='payment.captured', secret=b'test-hook', client=None):
        raw = json.dumps({'event':event, 'payload':{'payment':{'entity':payment or self.payment}}}).encode()
        signature = hmac.new(secret, raw, hashlib.sha256).hexdigest()
        return (client or self.app.test_client()).post('/payments/razorpay/webhook', data=raw,
                                                       headers={'X-Razorpay-Signature':signature})

    def feed(self):
        return self.app.test_client().get('/api/community-jobs').json['items']

    def test_closed_checkout_preserves_drafts_and_cannot_publish(self):
        self.app.config['RAZORPAY_WEBHOOK_SECRET'] = ''
        draft = self.draft(plan='standard')
        self.assertEqual(draft['price'], 99)
        self.assertFalse(draft['available'])
        self.assertIn('Draft saved', self.client.get('/payments/postings/' + self.ref).text)
        self.assertIn('Resume draft', self.client.get('/jobform').text)
        with patch('payments.gateway') as remote:
            self.assertEqual(self.call('start').status_code, 503)
            self.assertEqual(self.hook().status_code, 503)
            remote.assert_not_called()
        self.assertEqual(self.feed(), [])

    def test_public_board_can_be_the_first_request_on_a_cold_worker(self):
        code = """
import os
os.environ.update(DATABASE_URL='sqlite:///:memory:', SECRET_KEY='local-only')
from community import init_community
from flask import Flask
app = Flask('community')
app.testing = True
init_community(app)
with app.test_client() as client:
    assert client.get('/api/community-jobs').json['items'] == []
    assert client.get('/job-posting').status_code == 200
"""
        subprocess.run([sys.executable, '-c', code], check=True, cwd=Path(__file__).resolve().parents[1])

    def test_isolated_preview_test_checkout_uses_the_api_even_without_webhooks(self):
        self.app.config.update(PAYMENT_ENV='isolated_preview', RAZORPAY_WEBHOOK_SECRET='')
        self.start()
        self.assertEqual(self.hook().status_code, 503)
        with patch('payments.gateway', return_value=self.payment):
            self.assertEqual(self.call('verify', **self.receipt).json['state'], 'published')

    def test_test_mode_and_live_credentials_are_separated(self):
        with self.app.app_context():
            for env, key, allowed in [('production','rzp_test_fake',False),
                                      ('preview','rzp_test_fake',False), ('isolated_preview','rzp_live_fake',False), ('local','rzp_live_fake',False),
                                      ('preview','rzp_live_fake',False), ('production','rzp_live_fake',True)]:
                self.app.config.update(PAYMENT_ENV=env, RAZORPAY_KEY_ID=key)
                self.assertEqual(payments.enabled(), allowed)

    def test_submission_replay_csrf_and_ownership(self):
        for plan in ('free', '', 'bogus', 'featured'):
            self.assertEqual(self.client.post('/api/mobile/jobs', data=dict(self.form, plan=plan)).status_code, 400)
        first = self.draft()
        self.assertEqual(first, self.draft())
        self.assertEqual(self.client.post('/api/mobile/jobs', data=dict(self.form, title='Changed')).status_code, 409)
        self.assertEqual(self.call('start', csrf_token='wrong').status_code, 400)
        other = self.app.test_client()
        self.assertEqual(other.post(self.url+'start').status_code, 401)
        token = other.get('/api/mobile/session').json['csrf_token']
        account = other.post('/api/mobile/register', data=dict(ACCOUNT, username='other',
                             email='other@example.org', csrf_token=token)).json
        self.assertEqual(account['posting']['recent'], [])
        self.assertEqual(other.get('/payments/postings/'+self.ref).status_code, 404)
        for action in ['start','check','verify']:
            self.assertEqual(other.post(self.url+action, data={'csrf_token':account['csrf_token']}).status_code,404)
        self.assertEqual(self.feed(), [])

    def test_order_creation_never_accepts_an_incorrect_amount_and_releases_lease(self):
        self.draft()
        with patch('payments.gateway', return_value=dict(self.payment, status='created', id='order_42',
                   amount=1, receipt='jk_' + self.ref)):
            self.assertEqual(self.call('start').status_code, 503)
        with patch('payments.requests.request', side_effect=requests.Timeout):
            self.assertEqual(self.call('start').status_code, 503)
        self.start()
        self.assertEqual(self.feed(), [])

    def test_browser_signature_and_server_amount_are_both_required(self):
        self.start()
        with patch('payments.gateway') as remote:
            for change in [dict(razorpay_signature='bad'), dict(razorpay_order_id='order_9'),
                           dict(razorpay_payment_id='pay_34')]:
                self.assertEqual(self.call('verify', **dict(self.receipt, **change)).status_code, 400)
            remote.assert_not_called()
            for change in [dict(amount=1), dict(amount=19900), dict(amount=49900), dict(currency='USD'), dict(order_id='order_99'),
                           dict(id='pay_43'), dict(amount_refunded=9900)]:
                remote.return_value = dict(self.payment, **change)
                self.assertEqual(self.call('verify', **self.receipt).status_code, 409)
            remote.return_value = dict(self.payment, status='authorized', captured=False)
            self.assertEqual(self.call('verify', **self.receipt).json['state'], 'pending')
            self.assertEqual(self.feed(), [])
            remote.return_value = self.payment
            confirmed = self.call('verify', **self.receipt)
            remote.assert_called_with('payments/pay_42')
            self.assertEqual(confirmed.json['state'], 'published')
            self.assertEqual(self.call('start').json['id'], confirmed.json['id'])
            self.assertNotIn('gateway', self.call('start').json)
            self.assertEqual(len(self.feed()), 1)

    def test_retry_reuses_order_and_handles_late_payment(self):
        result = self.start()
        with patch('payments.gateway', return_value={'items':[]}) as remote:
            self.assertEqual(self.call('start').json['gateway'], result['gateway'])
            remote.assert_called_once_with('orders/order_42/payments')
            remote.return_value = {'items':[dict(self.payment, status='authorized', captured=False)]}
            self.assertNotIn('gateway', self.call('start').json)
            self.assertEqual(self.feed(), [])
            remote.return_value = {'items':[dict(self.payment, status='failed', captured=False),self.payment]}
            self.assertEqual(self.call('check').json['state'], 'published')
            self.assertEqual(len(self.feed()), 1)

    def test_signed_webhook_requires_the_correct_order_amount_and_capture(self):
        self.start()
        self.assertEqual(self.hook(secret=b'bad').status_code, 400)
        for change in [dict(amount=100),dict(currency='USD'),dict(status='authorized'),dict(captured=False)]:
            self.assertEqual(self.hook(dict(self.payment, **change)).status_code, 400)
        self.assertEqual(self.hook(dict(self.payment, order_id='order_different')).status_code, 204)
        self.assertEqual(self.hook(event='payment.authorized').status_code, 204)
        self.assertEqual(self.feed(), [])
        self.assertEqual(self.hook(event='order.paid').status_code, 204)
        self.assertEqual(len(self.feed()), 1)

    def test_concurrent_webhooks_create_one_job(self):
        self.start()
        with ThreadPoolExecutor(max_workers=4) as pool:
            status = list(pool.map(lambda _: self.hook().status_code, range(4)))
        self.assertEqual(status, [204] * 4)
        self.assertEqual(len(self.feed()), 1)

    def test_only_the_signed_in_posting_flow_offers_payment(self):
        guest = self.app.test_client()
        self.assertIsNone(guest.get('/api/mobile/session').json['posting'])
        self.assertEqual(guest.get('/jobform').location, '/login?next=/jobform')
        for url in ['/job-posting','/login?next=/jobform','/register?next=/jobform']:
            page = guest.get(url).text
            self.assertNotIn('₹99', page)
            self.assertNotIn('Employer pricing', page)
            self.assertNotIn('Razorpay', page)
        self.assertEqual(self.state['posting']['price'], 99)
        self.assertEqual(len(self.state['posting']['plans']), 1)
        form = self.client.get('/jobform').text
        self.assertIn('₹99', form)
        self.assertNotIn('name="plan"', form)
        self.assertNotIn('Choose a listing plan', form)
        with patch('payments.gateway') as remote:
            result = self.client.post('/postjob', data=dict(self.form, price='0', amount='49900'))
            self.assertEqual(result.status_code,303)
            checkout = self.client.get(result.location)
            self.assertIn('Pay ₹99 with Razorpay',checkout.text)
            self.assertNotIn('₹499',checkout.text)
            self.assertIn('no-store', checkout.headers['Cache-Control'])
            self.assertEqual(guest.get(result.location).status_code,303)
            remote.assert_not_called()
        self.assertEqual(self.feed(), [])

    def test_no_old_payment_can_open_a_checkout_at_a_different_price(self):
        self.draft()
        with self.app.app_context():
            order = ListingOrder.query.one()
            order.amount = 49900
            db.session.commit()
        with patch('payments.gateway') as remote:
            self.assertEqual(self.call('start').status_code,503)
            remote.assert_not_called()

    def test_all_jobs_are_newest_first_and_replayed_events_are_idempotent(self):
        self.start()
        self.assertEqual(self.hook().status_code, 204)
        with self.app.app_context():
            order = ListingOrder.query.one()
            self.assertIsNone(order.featured_until)
            self.assertEqual(order.amount,9900)
            db.session.add_all(Job(**dict(OPENING, title='Legacy '+str(n))) for n in range(102))
            db.session.commit()
        page = self.client.get('/api/community-jobs').json
        self.assertEqual(page['items'][0]['id'],103)
        self.assertNotIn('order_42',str(page))
        tail = self.client.get('/api/community-jobs?before='+str(page['before'])).json
        self.assertEqual([i['id'] for i in page['items']+tail['items']],list(range(103,0,-1)))
        self.assertEqual(self.hook(event='order.paid').status_code,204)
        self.assertNotIn('Featured',self.client.get('/job-posting?listing=1').text)
        self.assertNotIn('featured_until',self.client.get('/api/mobile/jobs/1').json)
        with self.app.app_context():
            self.assertEqual(Job.query.count(),103)
