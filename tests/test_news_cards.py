import unittest
from pathlib import Path

from bs4 import BeautifulSoup
from flask import render_template

from app import DISTRICTS, FEED_SECTIONS, app, feed_snapshots


RAILS = {'news-container': 'news', 'news-container2': 'news2', 'exam-bytes': 'gknews'}


class NewsCards(unittest.TestCase):
    def test_guest_page_and_refresh_fragments_use_the_same_card_layout(self):
        saved = feed_snapshots()
        public = Path(app.root_path) / 'public' / 'guest-home.html'
        for html in (public.read_bytes(), app.test_client().get('/').data):
            page = BeautifulSoup(html, 'html.parser')
            self.assertEqual({rail['id'] for rail in page.select('.news-rail')}, set(RAILS))
            self.assertEqual(len(page.select('#panel-news [data-rotate]')), 3)
            self.assertFalse(page.select('#latestSection .news-card-media, #panel-global .news-rail'))
            for rail in RAILS:
                self.assertTrue(page.select(f'#{rail} .jk-card .news-card-link[href]'))
                self.assertFalse(page.select(f'#{rail} .news-skeleton'))
        with app.test_request_context('/'):
            for rail, feed in RAILS.items():
                fragment = render_template('feed_fragments.html', sections=[rail], items=saved[feed]['items'])
                template = BeautifulSoup(fragment, 'html.parser').find('template', attrs={'data-slot': rail})
                self.assertIsNotNone(template)
                self.assertTrue(template.select('.jk-card .news-card-media img'))
                self.assertTrue(template.select('.news-card-link[href]'))

    def test_loading_cards_only_appear_for_a_missing_card_feed(self):
        saved = dict(feed_snapshots())
        saved.pop('news2')
        with app.test_request_context('/'):
            html = render_template('index.html', snapshots=saved, districts=DISTRICTS, feed_sections=FEED_SECTIONS)
        page = BeautifulSoup(html, 'html.parser')
        empty = page.select_one('#news-container2[aria-busy="true"]')
        self.assertTrue(empty.select('.news-skeleton[aria-hidden="true"]'))
        self.assertEqual(page.select('.news-skeleton'), empty.select('.news-skeleton'))
