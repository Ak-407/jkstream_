from io import BytesIO
import unittest
from unittest.mock import patch
from app import app


class MobileResume(unittest.TestCase):
    def test_resume_json(self):
        with app.test_client() as client:
            path = '/api/mobile/resume'
            self.assertEqual(client.post(path).status_code, 400)
            bad = client.post(path, data={'resume': (BytesIO(b'test'), 'file.exe')})
            self.assertEqual(bad.status_code, 400)
            self.assertIn('error', bad.get_json())
            cv = b'Python developer with SQL, data science and 3 years of experience.'
            with patch('app.pred', return_value=('Developer', None)), patch('app.rank_jobs', return_value=[]):
                ok = client.post(path, data={'resume': (BytesIO(cv), 'resume.txt')})
            self.assertEqual(ok.status_code, 200)
            self.assertEqual(ok.get_json()['score'], 66.67)
            self.assertIn('SQL', ok.get_json()['skills'])
            self.assertNotIn('resume_text', ok.get_json())
