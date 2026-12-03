import importlib.util
from pathlib import Path
import unittest
from unittest.mock import MagicMock

spec=importlib.util.spec_from_file_location('monitor',Path(__file__).parents[2]/'scripts/site-care-monitor.py')
monitor=importlib.util.module_from_spec(spec)
spec.loader.exec_module(monitor)
class SiteCareTests(unittest.TestCase):
    def test_missing_content_is_reported_as_unhealthy(self):
        response=MagicMock()
        response.__enter__.return_value=response
        response.status=200
        response.read.return_value=b'Heartbeat Programs'
        result=monitor.check_pages('https://example.test',lambda *a,**kw:response)
        self.assertTrue(result['/'])
        self.assertFalse(result['/login'])
        self.assertTrue(result['/programs'])
    def test_login_client_shell_is_healthy(self):
        response=MagicMock()
        response.__enter__.return_value=response
        response.status=200
        response.read.return_value=b'Heartbeat Programs Opening sign in'
        self.assertTrue(all(monitor.check_pages('https://example.test',lambda *a,**kw:response).values()))
    def test_network_failure_is_not_a_clean_report(self):
        def unavailable(*a,**kw): raise OSError('offline')
        self.assertFalse(any(monitor.check_pages('https://example.test',unavailable).values()))
if __name__=='__main__':unittest.main()
