import unittest
from unittest.mock import patch

import requests

import app
import jk_feeds


class Recruitment(unittest.TestCase):
    def test_both_tables_and_safe_links(self):
        row = """<tr><td class="kar-c-board">JKSSB</td>
          <td class="kar-c-title"><a href="/articles/one"><span class="kar-t-desk">Clerk</span>
          <span class="kar-t-mob">Mobile title</span></a></td>
          <td class="kar-c-date"><span class="kar-t-mob">16/12/2026</span></td>
          <td class="kar-c-last">04-01-2027</td></tr>"""
        tables = ''.join('<table class="kar-jobs">' + rows + '</table>' for rows in
                         (row, row + row.replace('/one', '/two') + row.replace('/articles/one', 'https://invalid.test/')))
        jobs = jk_feeds.parse_jobs(tables)
        self.assertEqual(len(jobs), 2)
        self.assertEqual(jobs[0]['title'], 'Clerk')
        self.assertEqual(jobs[0]['post_date'], '16-12-2026')
        self.assertEqual(jobs[0]['last_date'], '04-01-2027')

    def test_official_links(self):
        html = """<li style="display: none"><a href="Pdf/Downloader1.ashx?nid=43&type=n">Verification of documents</a>
        <a href="//bad.example/result.pdf">Exam notification</a></li>"""
        self.assertEqual([i['link'] for i in jk_feeds.official('jkpsc', html)],
                         ['https://jkpsc.nic.in/Pdf/Downloader1.ashx?nid=43&type=n'])
        self.assertEqual(len(jk_feeds.official('jkssb', '<a href="/Pdf/r.pdf">Selection list of applicants</a>')), 1)

    @patch('jk_feeds.page', side_effect=requests.Timeout)
    def test_outage(self, _):
        with patch.dict(app._feed_cache, clear=True), app.app.test_client() as client:
            for path, message, names in [('/chat', 'JKSSB', ['JKSSB']), ('/chatmodel', 'jkpsc', ['JKPSC']),
                                         ('/chat', 'latest J&K SSB and JK PSC notices', ['JKSSB', 'JKPSC'])]:
                data = client.post(path, json={'message': message}).get_json()
                self.assertEqual([b['name'] for b in data['boards']], names)
                for board in data['boards']:
                    self.assertTrue(board['cached'] and board['items'])
                    self.assertIn(board['items'][0]['link'], data['response'])
            self.assertTrue(client.get('/api/freejobalert').get_json())
        self.assertFalse(jk_feeds.requested_boards('How to prepare for JKSSB?'))

    def test_publisher_categories(self):
        html = """
          <div class="qlw-body"><a href="/a">One</a><a href="/a">One</a></div>
          <div class="nuw-item"><a href="/a">One</a></div>
          <div id="fja-tab-latest"><div class="fja-row"><span class="fja-badge">Result</span><a href="/result">Result 1</a></div></div>
          <div id="fja-tab-viewed"><div class="fja-row"><a href="/b">Two</a></div></div>
          <div class="fja-ldr-widget"><a href="/b" class="fja-ldr-item"><span class="fja-ldr-date">18 DEC</span>
          <span class="fja-ldr-title">Two</span></a></div>"""
        rows = jk_feeds.parse_updates(html)
        self.assertEqual([r["group"] for r in rows], ["trending", "new", "latest", "biggest", "reminders"])
        self.assertEqual(rows[2]["badge"], "Result")
        self.assertEqual(rows[-1]["date"], "18 DEC")
        self.assertEqual(rows[-1]["title"], "Two")
