"""One-time local listing payments shared by the website and the Expo app."""
import hashlib
import hmac
import json
import os
import re
import secrets
import time

import requests
from flask import abort, current_app, jsonify, render_template, request
from flask_login import current_user, login_required
from sqlalchemy import or_, select, update
from sqlalchemy.engine import make_url
from sqlalchemy.exc import IntegrityError

from community_db import Job, ListingOrder, db, ensure_schema


POSTING_PRICE = 99  # INR per job, set only on the server.
POSTING_AMOUNT = POSTING_PRICE * 100  # Razorpay accepts paise.
POSTING_KIND = 'standard'  # Retain the existing database and v1.4.0 client format.
POSTING_SUMMARY = 'One payment to publish this local job. No subscription.'
ORDER_ID = re.compile(r'order_[a-zA-Z0-9]{1,52}')
PAYMENT_ID = re.compile(r'pay_[a-zA-Z0-9]{1,52}')


class GatewayUnavailable(Exception):
    pass


def now():
    return int(time.time())


def init_payments(app, valid_form):
    for key in ('RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET'):
        app.config[key] = os.getenv(key, '').strip()
    app.config['PAYMENT_ENV'] = os.getenv('VERCEL_ENV') or ('production' if os.getenv('VERCEL') else 'local')
    # Only the dedicated Neon preview role exists exclusively on the isolated preview branch.
    if (app.config['PAYMENT_ENV'] == 'preview'
            and make_url(app.config['SQLALCHEMY_DATABASE_URI']).username == 'jkjobs_preview'):
        app.config['PAYMENT_ENV'] = 'isolated_preview'
    app.add_url_rule('/payments/postings/<ref>', 'posting_checkout', login_required(checkout))
    app.add_url_rule('/payments/razorpay/webhook', 'razorpay_webhook', webhook, methods=['POST'])

    @app.post('/api/mobile/postings/<ref>/<action>')
    def posting_payment(ref, action):
        if not current_user.is_authenticated:
            return jsonify(error='Sign in to manage this listing.'), 401
        if not valid_form():
            return jsonify(error='Session expired. Reopen your posting to continue.'), 400
        order = owned_order(ref)
        if not order or action not in ('start', 'verify', 'check'):
            return jsonify(error='Posting unavailable.'), 404
        if order.job_id:
            return jsonify(snapshot(order))
        if not enabled(order):
            return jsonify(error='Checkout is closed. Your draft is saved.'), 503
        try:
            if action == 'verify':
                return verify(order)
            if action == 'check':
                check(order)
                return jsonify(snapshot(order))
            return start(order)
        except GatewayUnavailable:
            return jsonify(error='Could not confirm with Razorpay. Your draft is saved. If you paid, check the status before retrying.'), 503


def key_id():
    return current_app.config['RAZORPAY_KEY_ID']


def enabled(order=None):
    config = current_app.config
    # A preview may share production data. Never let a sandbox payment publish there.
    mode = {'local': 'test', 'isolated_preview': 'test', 'production': 'live'}.get(config['PAYMENT_ENV'])
    return bool(mode and re.fullmatch('rzp_' + mode + r'_[a-zA-Z0-9]+', key_id())
                and config['RAZORPAY_KEY_SECRET']
                and (config['RAZORPAY_WEBHOOK_SECRET'] or config['PAYMENT_ENV'] == 'isolated_preview')
                and config['COMMUNITY_ENABLED']
                and (order is None or (order.plan == POSTING_KIND and order.amount == POSTING_AMOUNT
                                       and (not order.gateway_key or order.gateway_key == key_id()))))


def snapshot(order):
    return dict(ref=order.ref, title=order.fields['title'], location=order.fields['job_location'],
                plan=order.plan, name='Local job', price=order.amount // 100,
                state='published' if order.job_id else 'pending' if order.order_id else 'draft',
                id=order.job_id, available=enabled(order), test=key_id().startswith('rzp_test_'))


def posting_info():
    if not current_user.is_authenticated:
        return None
    query = (select(ListingOrder).where(ListingOrder.author_id == current_user.id)
             .order_by(ListingOrder.created_at.desc(), ListingOrder.ref.desc()).limit(12))
    recent = [snapshot(order) for order in db.session.scalars(query)]
    # The installed 1.4.0 app expects a list. It has one item and no upsell.
    compatibility = [dict(code=POSTING_KIND, name='Local job', price=POSTING_PRICE, summary=POSTING_SUMMARY)]
    return dict(price=POSTING_PRICE, plans=compatibility, available=enabled(),
                test=key_id().startswith('rzp_test_'), recent=recent)


def save_draft(key, fields):
    # Previously free listings may have already used this form token.
    if db.session.scalar(select(Job.id).outerjoin(Job.listing_order).where(
            Job.submission_key == key, ListingOrder.ref.is_(None))):
        return None
    order = ListingOrder(ref=secrets.token_hex(16), author_id=current_user.id,
                         submission_key=key, fields=fields, plan=POSTING_KIND,
                         amount=POSTING_AMOUNT, created_at=now())
    db.session.add(order)
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        order = db.session.scalar(select(ListingOrder).where(ListingOrder.submission_key == key))
        if not order:
            raise
        if order.fields != fields or order.plan != POSTING_KIND or order.amount != POSTING_AMOUNT or order.author_id != current_user.id:
            return None
    return order


def owned_order(ref):
    if not re.fullmatch('[a-f0-9]{32}', ref):
        return None
    return db.session.scalar(select(ListingOrder).where(
        ListingOrder.ref == ref, ListingOrder.author_id == current_user.id))


def checkout(ref):
    order = owned_order(ref)
    if not order:
        abort(404)
    return render_template('posting_checkout.html', posting=snapshot(order), fields=order.fields,
                           summary=POSTING_SUMMARY)


def gateway(path, body=None):
    try:
        response = requests.request('POST' if body else 'GET', 'https://api.razorpay.com/v1/' + path,
                                    auth=(key_id(), current_app.config['RAZORPAY_KEY_SECRET']),
                                    json=body, timeout=(3, 9), allow_redirects=False)
        if response.status_code not in (200, 201):
            raise GatewayUnavailable
        data = response.json()
        if not isinstance(data, dict):
            raise GatewayUnavailable
        return data
    except (ValueError, requests.RequestException):
        raise GatewayUnavailable from None


def start(order):
    if order.order_id:
        # A lost callback must not send someone through a second checkout.
        if check(order):
            return jsonify(snapshot(order))
    else:
        ref, stamp, amount = order.ref, now(), order.amount
        # Claim creation before the network call. A worker crash releases the lease after 45s.
        claim = db.session.execute(update(ListingOrder).where(
            ListingOrder.ref == ref, ListingOrder.order_id.is_(None),
            or_(ListingOrder.starting_at.is_(None), ListingOrder.starting_at < stamp - 45)
        ).values(starting_at=stamp))
        db.session.commit()
        if not claim.rowcount:
            return jsonify(error='Checkout is already starting. Try again shortly.'), 409
        receipt = 'jk_' + ref
        try:
            remote = gateway('orders', dict(amount=amount, currency='INR', receipt=receipt,
                                            partial_payment=False))
            if (not ORDER_ID.fullmatch(str(remote.get('id'))) or remote.get('currency') != 'INR'
                    or remote.get('amount') != amount or remote.get('receipt') != receipt
                    or remote.get('status') != 'created'):
                raise GatewayUnavailable
        except GatewayUnavailable:
            db.session.execute(update(ListingOrder).where(
                ListingOrder.ref == ref, ListingOrder.starting_at == stamp).values(starting_at=None))
            db.session.commit()
            raise
        saved = db.session.execute(update(ListingOrder).where(
            ListingOrder.ref == ref, ListingOrder.starting_at == stamp, ListingOrder.order_id.is_(None)
        ).values(order_id=remote['id'], gateway_key=key_id(), starting_at=None))
        db.session.commit()
        if not saved.rowcount:
            raise GatewayUnavailable
    options = dict(key=key_id(), amount=order.amount, currency='INR', order_id=order.order_id,
                   name='JK Stream', description='One local job listing',
                   theme={'color': '#086747'})
    return jsonify(**snapshot(order), gateway=options)


def signed(raw, signature, secret):
    return bool(secret and signature and signature.isascii() and hmac.compare_digest(
        hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest(), signature))


def verify(order):
    payment_id = request.form.get('razorpay_payment_id', '')
    if (not order.order_id or order.order_id != request.form.get('razorpay_order_id')
            or not PAYMENT_ID.fullmatch(payment_id)
            or not signed(f'{order.order_id}|{payment_id}'.encode(), request.form.get('razorpay_signature'),
                          current_app.config['RAZORPAY_KEY_SECRET'])):
        return jsonify(error='Payment could not be verified. Check the status before retrying.'), 400
    db.session.commit()
    payment = gateway('payments/' + payment_id)
    if payment.get('id') != payment_id or not matches(order, payment):
        return jsonify(error='The payment does not match this listing.'), 409
    if captured(payment):
        publish(order, payment_id)
    return jsonify(snapshot(order))


def matches(order, payment):
    return (isinstance(payment, dict) and PAYMENT_ID.fullmatch(str(payment.get('id')))
            and payment.get('order_id') == order.order_id and payment.get('currency') == 'INR'
            and payment.get('amount') == order.amount == POSTING_AMOUNT and payment.get('amount_refunded', 0) == 0)


def captured(payment):
    return payment.get('status') == 'captured' and payment.get('captured') is True


def check(order):
    """Return True if the employer should wait or the order is already paid."""
    if not order.order_id:
        return False
    order_id = order.order_id
    db.session.commit()
    items = gateway(f'orders/{order_id}/payments').get('items')
    if not isinstance(items, list):
        raise GatewayUnavailable
    waiting = False
    for payment in items:
        if not isinstance(payment, dict) or payment.get('order_id') != order_id:
            raise GatewayUnavailable
        if captured(payment):
            if not matches(order, payment):
                raise GatewayUnavailable
            publish(order, payment['id'])
            return True
        if payment.get('status') in ('authorized', 'captured', 'refunded'):
            waiting = True
    return waiting or bool(order.job_id)


def publish(order, payment_id):
    # Claim and create the public listing in one transaction, including when a webhook
    # races a mobile receipt. Repeated notifications cannot create another listing.
    ref = order.ref
    stamp = now()
    claimed = db.session.execute(update(ListingOrder).where(
        ListingOrder.ref == ref, ListingOrder.job_id.is_(None), ListingOrder.payment_id.is_(None)
    ).values(payment_id=payment_id, published_at=stamp))
    if claimed.rowcount:
        job = Job(author_id=order.author_id, submission_key=order.submission_key, **order.fields)
        db.session.add(job)
        db.session.flush()
        order.job_id = job.id
    db.session.commit()


def webhook():
    if not enabled() or not current_app.config['RAZORPAY_WEBHOOK_SECRET']:
        return '', 503
    request.max_content_length = 256 * 1024
    raw = request.get_data()
    if not signed(raw, request.headers.get('X-Razorpay-Signature'), current_app.config['RAZORPAY_WEBHOOK_SECRET']):
        return '', 400
    try:
        event = json.loads(raw)
        if event['event'] not in ('payment.captured', 'order.paid'):
            return '', 204
        payload = event['payload']
        payment = payload.get('payment', {}).get('entity', {})
        order_id = payment.get('order_id') or payload.get('order', {}).get('entity', {}).get('id')
    except (KeyError, ValueError, TypeError, AttributeError):
        return '', 400
    if not isinstance(order_id, str) or not ORDER_ID.fullmatch(order_id):
        return '', 400
    ensure_schema()
    order = db.session.scalar(select(ListingOrder).where(ListingOrder.order_id == order_id))
    if not order or order.job_id or not enabled(order):
        return '', 204
    if not payment and event['event'] == 'order.paid':
        try:
            check(order)
        except GatewayUnavailable:
            return '', 503
        if not order.job_id:
            return '', 503
    elif matches(order, payment) and captured(payment):
        publish(order, payment['id'])
    else:
        return '', 400
    return '', 204
