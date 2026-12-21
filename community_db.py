"""Persistent accounts, job listings, and anonymous community counts."""
from threading import Lock

from flask import current_app
from flask_login import UserMixin
from flask_sqlalchemy import SQLAlchemy
from sqlalchemy import func, inspect, select, text
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert


db = SQLAlchemy()
_schema_lock = Lock()


class User(UserMixin, db.Model):
    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(50))
    email = db.Column(db.String(120), unique=True)
    password = db.Column(db.String(200))
    google_id = db.Column(db.String(200))
    profile_pic = db.Column(db.String(300))


class Signup(db.Model):
    """The original sign-in method. Provider subjects are unique per provider."""
    user_id = db.Column(db.Integer, db.ForeignKey('user.id'), primary_key=True)
    provider = db.Column(db.String(12), nullable=False)
    subject = db.Column(db.String(200), nullable=False)
    __table_args__ = (db.UniqueConstraint('provider', 'subject'),)


class Job(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    author_id = db.Column(db.Integer, db.ForeignKey('user.id'))
    submission_key = db.Column(db.String(64), unique=True)
    occupation = db.Column(db.String(100))
    job_type = db.Column(db.String(50), nullable=False)
    title = db.Column(db.String(100), nullable=False)
    job_location = db.Column(db.String(100), nullable=False)
    experience = db.Column(db.String(50), nullable=False)
    salary = db.Column(db.String(50), nullable=False)
    eligibility = db.Column(db.String(100), nullable=False)
    functional_area = db.Column(db.String(100), nullable=False)
    detail = db.Column(db.Text, nullable=False)
    skills = db.Column(db.Text, nullable=False)
    listing_order = db.relationship("ListingOrder", uselist=False, back_populates="job")


class ListingOrder(db.Model):
    """A private, immutable listing and its payment. Old public jobs have no order."""
    ref = db.Column(db.String(32), primary_key=True)
    author_id = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False, index=True)
    submission_key = db.Column(db.String(64), nullable=False, unique=True)
    fields = db.Column(db.JSON, nullable=False)
    plan = db.Column(db.String(16), nullable=False)
    amount = db.Column(db.Integer, nullable=False)  # paise
    created_at = db.Column(db.BigInteger, nullable=False)
    starting_at = db.Column(db.BigInteger)
    gateway_key = db.Column(db.String(64))
    order_id = db.Column(db.String(64), unique=True)
    payment_id = db.Column(db.String(64), unique=True)
    job_id = db.Column(db.Integer, db.ForeignKey('job.id'), unique=True)
    published_at = db.Column(db.BigInteger)
    featured_until = db.Column(db.BigInteger, index=True)
    job = db.relationship(Job, back_populates='listing_order')


class Visitor(db.Model):
    browser_hash = db.Column(db.String(64), primary_key=True)


def ensure_schema():
    """Upgrade existing installs in place, including concurrent cold starts."""
    if current_app.extensions.get('community_schema_ready'):
        return
    with _schema_lock:
        if current_app.extensions.get('community_schema_ready'):
            return
        with db.engine.begin() as connection:
            postgres = connection.dialect.name == 'postgresql'
            if postgres:
                connection.execute(text('SELECT pg_advisory_xact_lock(480167230)'))
            else:
                connection.exec_driver_sql('BEGIN IMMEDIATE')
            schema = inspect(connection)
            new_signups = not schema.has_table('signup')
            if schema.has_table('job'):
                columns = {col['name']: col['type'] for col in schema.get_columns('job')}
                if 'author_id' not in columns:
                    connection.exec_driver_sql('ALTER TABLE job ADD COLUMN author_id INTEGER REFERENCES "user"(id)')
                if 'occupation' not in columns:
                    connection.exec_driver_sql('ALTER TABLE job ADD COLUMN occupation VARCHAR(100)')
                if 'submission_key' not in columns:
                    connection.exec_driver_sql('ALTER TABLE job ADD COLUMN submission_key VARCHAR(64)')
                    connection.exec_driver_sql('CREATE UNIQUE INDEX job_submission_key ON job (submission_key)')
                if postgres and getattr(columns['detail'], 'length', None):
                    connection.exec_driver_sql('ALTER TABLE job ALTER COLUMN detail TYPE TEXT')
            db.metadata.create_all(connection)
            if new_signups:
                # Legacy Google-only accounts are identifiable by Google's stable ID.
                connection.execute(text("""
                    INSERT INTO signup (user_id, provider, subject)
                    SELECT id, 'google', google_id FROM "user"
                    WHERE COALESCE(password, '') = '' AND COALESCE(google_id, '') <> ''
                    ORDER BY id ON CONFLICT DO NOTHING
                """))
                connection.execute(text("""
                    INSERT INTO signup (user_id, provider, subject)
                    SELECT id, 'email', lower(trim(username)) FROM "user"
                    WHERE COALESCE(password, '') <> '' AND COALESCE(trim(username), '') <> ''
                    ORDER BY id ON CONFLICT DO NOTHING
                """))
        current_app.extensions['community_schema_ready'] = True


def account_by_identity(provider, subject):
    return db.session.scalar(select(User).join(Signup).where(
        Signup.provider == provider, Signup.subject == subject))


def community_counts(browser_hash=None):
    if browser_hash:
        insert = pg_insert if db.engine.dialect.name == 'postgresql' else sqlite_insert
        db.session.execute(insert(Visitor).values(browser_hash=browser_hash)
                           .on_conflict_do_nothing(index_elements=['browser_hash']))
        db.session.commit()
    statement = select(
        select(func.count()).select_from(Visitor).scalar_subquery().label('visitors'),
        select(func.count()).select_from(User).scalar_subquery().label('accounts'),
        func.count().filter(Signup.provider == 'google').label('google'),
        func.count().filter(Signup.provider == 'facebook').label('facebook'),
    ).select_from(Signup)
    return dict(db.session.execute(statement).mappings().one())
