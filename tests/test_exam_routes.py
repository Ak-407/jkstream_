import unittest

from bs4 import BeautifulSoup

from app import EXAMS, app


class ExamRoutes(unittest.TestCase):
    def test_catalogue_links_submission_and_retry_for_every_exam(self):
        client = app.test_client()
        page = BeautifulSoup(client.get('/exam').data, 'html.parser')
        links = page.select('.test-choice')
        self.assertEqual(len(links), len(EXAMS))
        for link in links:
            title = link.h3.get_text(strip=True)
            with self.subTest(exam=title):
                self.assertRegex(link['href'], r'^/test/[a-z0-9-]+$')
                response = client.get(link['href'])
                self.assertEqual(response.status_code, 200)
                quiz = BeautifulSoup(response.data, 'html.parser').select_one('#quiz')
                self.assertEqual(quiz['action'], link['href'].replace('/test/', '/submit/'))
                questions = EXAMS[title]
                self.assertEqual(len(quiz.select('fieldset')), len(questions))
                answers = {}
                for q in questions:
                    field = 'question_' + str(q['id'])
                    self.assertIn(q['answer'], [el['value'] for el in quiz.select(f'input[name="{field}"]')])
                    answers[field] = q['answer']
                result = client.post(quiz['action'], data=answers)
                self.assertEqual(result.status_code, 200)
                report = BeautifulSoup(result.data, 'html.parser')
                self.assertEqual(report.select_one('.score-big').text, f'{len(questions)}/{len(questions)}')
                self.assertEqual(report.select_one('.result-card .primary-action')['href'], link['href'])

    def test_legacy_links_still_work(self):
        for path in ('Web%20Development', 'Machine%2520Learning', 'JK%20Fire%20%26%20Emergency%20Service', 'gate'):
            self.assertIn(b'id="quiz"', app.test_client().get('/test/'+path).data)
