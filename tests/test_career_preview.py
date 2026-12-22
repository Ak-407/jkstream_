"""The demo needs no sign-in, checkout or client request to a live API."""
from pathlib import Path
import unittest

from bs4 import BeautifulSoup
from test_community import CommunityFixture


class CareerPreviewTests(CommunityFixture, unittest.TestCase):
    def test_standalone_preview(self):
        response = self.client.get('/preview')
        self.assertEqual(response.status_code, 200)
        doc = BeautifulSoup(response.data, 'html.parser')
        self.assertIsNotNone(doc.select_one('#career-preview'))
        self.assertIn('noindex', doc.select_one('meta[name=robots]')['content'])
        self.assertIsNone(doc.select_one('[data-community-stats]'))
        self.assertEqual(len(doc.select('nav a[href="/preview"][aria-current=page]')), 2)
        self.assertEqual(self.client.post('/preview').status_code, 405)
        for path in ('preview.js', 'preview.css', 'qrcode.js'):
            with self.client.get('/static/preview/' + path) as resource:
                self.assertEqual(resource.status_code, 200)

    def test_cached_home_links_and_no_preview_network_writes(self):
        root = Path(self.app.root_path)
        home = BeautifulSoup((root / 'public' / 'guest-home.html').read_bytes(), 'html.parser')
        self.assertEqual(len(home.select('nav a[href="/preview"]')), 2)
        source = (root / 'static' / 'preview' / 'preview.js').read_text()
        for forbidden in ('fetch(', 'XMLHttpRequest', '/api/', 'Razorpay', 'sendBeacon('):
            self.assertNotIn(forbidden, source)
