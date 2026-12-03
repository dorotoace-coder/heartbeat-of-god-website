import importlib.util
from pathlib import Path
import smtplib
import unittest
from unittest.mock import MagicMock

spec = importlib.util.spec_from_file_location('mailer', Path(__file__).parents[2] / 'scripts/training-mailer.py')
mailer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mailer)

class DeliveryTests(unittest.TestCase):
    def setUp(self):
        self.row = dict(message_id='fictional-id',claim_id='claim',email='learner@example.test',module_id='media',title='Media',kind='quiz_result',correct=2,total=3)
        self.db = MagicMock()
        self.cursor = self.db.cursor.return_value.__enter__.return_value
        self.cursor.fetchone.return_value = [True]
        self.smtp = MagicMock()
    def test_result_has_protected_course_link(self):
        message = mailer.build_message(self.row,'training@example.test','https://example.test')
        self.assertIn('2 out of 3',message.get_content())
        self.assertIn('/admin?view=training&course=media',message.get_content())
        self.assertNotIn('newsletter',message.get_content())
    def test_success(self):
        self.assertEqual(mailer.deliver(self.db,self.smtp,[self.row],'training@example.test','https://example.test')['sent'],1)
        self.smtp.send_message.assert_called_once()
        self.assertEqual(self.cursor.execute.call_args.args[1][-1],'sent')
    def test_opt_out_recheck_prevents_send(self):
        self.cursor.fetchone.return_value=[False]
        self.assertEqual(mailer.deliver(self.db,self.smtp,[self.row],'training@example.test','https://example.test')['cancelled'],1)
        self.smtp.send_message.assert_not_called()
    def test_uncertain_delivery_is_terminal(self):
        self.smtp.send_message.side_effect=smtplib.SMTPServerDisconnected('uncertain')
        self.assertEqual(mailer.deliver(self.db,self.smtp,[self.row],'training@example.test','https://example.test')['failed'],1)
        self.smtp.send_message.assert_called_once()
        self.assertEqual(self.cursor.execute.call_args.args[1][-1],'failed')
    def test_rejects_insecure_site(self):
        with self.assertRaises(ValueError): mailer.build_message(self.row,'training@example.test','http://example.test')

if __name__=='__main__': unittest.main()
