import unittest
from pathlib import Path

from bs4 import BeautifulSoup
from flask import render_template

from app import DISTRICTS, app, deadline_label, feed_snapshots


class JobSearch(unittest.TestCase):
    def test_news_rails_come_before_job_notifications_on_both_homepages(self):
        cached = Path(app.root_path, 'public', 'guest-home.html').read_bytes()
        for body in (cached, app.test_client().get('/').data):
            page = BeautifulSoup(body, 'html.parser')
            panel = page.select_one('#panel-news')
            self.assertEqual(panel.select_one('#updates').find_next_sibling().get('id'), 'trendingSection')
            rails = [e.get('id') for e in panel.select('section')][:4]
            self.assertEqual(rails, ['trendingSection','storiesSection','examBytesSection','notifications'])

    def test_original_brand_and_job_navigation_on_guest_and_dynamic_pages(self):
        cached = Path(app.root_path, 'public', 'guest-home.html').read_bytes()
        for body in (cached, app.test_client().get('/').data):
            page = BeautifulSoup(body, 'html.parser')
            self.assertIsNotNone(page.select_one('link[rel="icon"][href="/static/logo.webp"]'))
            for area in ('.site-header', '.menu-drawer', '.site-footer'):
                self.assertIsNotNone(page.select_one(f'{area} a.brand[href="/"] img[src="/static/logo.webp"]'))
            desktop = [a['href'] for a in page.select('.primary-nav .job-links a')]
            mobile = [a['href'] for a in page.select('.menu-drawer .job-links a')]
            self.assertEqual(desktop, mobile)
            self.assertIn('/#saved', desktop)
            self.assertIn('/job-posting', desktop)

    def test_guest_and_dynamic_pages_support_search_and_saving(self):
        cached = Path(app.root_path, 'public', 'guest-home.html').read_bytes()
        for body in (cached, app.test_client().get('/').data):
            page = BeautifulSoup(body, 'html.parser')
            choices = page.select('#job-finder option[value]')
            self.assertEqual([x['value'] for x in choices], ['', *DISTRICTS])
            self.assertTrue(page.find('template', id='job-template').select_one('.save-job'))
            self.assertTrue(page.select_one('script[src="/static/jobs.js"][defer]'))
            self.assertEqual(len(page.select('#chat-launch')), 1)
            self.assertEqual(len(page.select('#job-grid')), 1)

    def test_refresh_keeps_leading_jobs_and_omits_unsafe_links(self):
        jobs = feed_snapshots()['news']['items']
        with app.test_request_context('/'):
            html = render_template('feed_fragments.html', sections=['news-container'],
                                   items=jobs + [dict(title='Invalid', link='javascript:void(0)')])
        fragment = BeautifulSoup(html, 'html.parser')
        links = [x['href'] for x in fragment.find('template').select('.news-card-link')]
        self.assertIn(jobs[0]['link'], links)
        self.assertNotIn('javascript:void(0)', links)

    def test_deadlines_use_publisher_snapshot_time_in_india(self):
        instant = '2026-12-01T21:45:12+00:00'
        self.assertEqual(deadline_label('Today', instant), '02-12-2026')
        self.assertEqual(deadline_label('Tomorrow', instant), '03-12-2026')
        self.assertEqual(deadline_label('03-12-2026(Tomorrow)', instant), '03-12-2026')
        self.assertEqual(deadline_label('Today', None), 'See notice')
        self.assertEqual(deadline_label('Until filled', instant), 'Until filled')
