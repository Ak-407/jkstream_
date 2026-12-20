import unittest
from unittest.mock import patch
from bs4 import BeautifulSoup
import app


class PhotoFeeds(unittest.TestCase):
    def test_lazy_image_beats_placeholder_and_handles_relative_urls(self):
        html = '<div><img src="data:image/gif;base64,R0lGODdhAQAB" data-lazy-src="/media/job.jpg"></div>'
        self.assertEqual(app.publisher_image(BeautifulSoup(html, 'html.parser'), 'https://jkadworld.com/news/'),
                         'https://jkadworld.com/media/job.jpg')

    def test_alternate_sources(self):
        for field, value in [('data-srcset', '//jkadworld.com/photo.jpg 600w, /other.jpg 300w'),
                             ('data-src-hq', 'https://jkadworld.com/photo.jpg'),
                             ('src', 'http://jkadworld.com/photo.jpg')]:
            html = '<picture><img src="data:image/gif;base64,blank"><img %s="%s"></picture>' % (field, value)
            self.assertEqual(app.publisher_image(BeautifulSoup(html, 'html.parser'), 'https://jkadworld.com/'),
                             'https://jkadworld.com/photo.jpg')

    def test_blank_and_non_web_urls_are_skipped(self):
        html = '<img src="data:image/gif;base64,empty"><img src="/blank.gif"><img src="file:///local/path">'
        self.assertEqual(app.publisher_image(BeautifulSoup(html,'html.parser'),'https://jkadworld.com/'), '')

    def test_thumbnail_preserves_image_url_and_snapshot(self):
        raw = 'https://jkadworld.com/a.jpg'
        sample = {'gkimage_url':raw,'gktitle':'Report','gklink_url':'https://jkadworld.com/news'}
        cache = {'gknews':{'items':[sample],'updated':'2026-12-01'}}
        with patch.dict(app._feed_cache, clear=True), patch('app.feed_snapshots', return_value=cache), \
                patch('app.saved_image_urls', return_value={raw:'feed-thumbs/a.webp'}), \
                patch('app.read_publisher',return_value=[]), app.app.test_client() as client:
            response = client.get('/api/gknews')
            self.assertEqual(response.status_code,200)
            self.assertEqual(response.headers.get('X-Feed-Stale'),'1')
            self.assertEqual(response.get_json()[0],dict(sample, thumbnail='/static/feed-thumbs/a.webp'))
            self.assertNotIn('thumbnail',sample)
