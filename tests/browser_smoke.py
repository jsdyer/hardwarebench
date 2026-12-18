"""Visit a project-path build in Chromium with no network dependencies."""
import os
import shutil
import tempfile
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import Error, sync_playwright

ROOT = Path(__file__).resolve().parents[1]


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def capture(page, path):
    """Retry only the transient compositor failure seen on headless Chromium."""
    for attempt in range(3):
        try:
            page.screenshot(path=str(path), full_page=attempt < 2, animations="disabled")
            return
        except Error as error:
            if "Page.captureScreenshot" not in str(error) or "Unable to capture screenshot" not in str(error) or attempt == 2:
                raise
            page.wait_for_timeout(250 * (attempt + 1))


def main():
    checks = ROOT/'browser-checks'
    checks.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as root:
        shutil.copytree(ROOT/'dist', Path(root)/'hardwarebench')
        handler = partial(Quiet, directory=root)
        with ThreadingHTTPServer(('127.0.0.1', 0), handler) as http:
            threading.Thread(target=http.serve_forever, daemon=True).start()
            with sync_playwright() as pw:
                browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
                url = f'http://127.0.0.1:{http.server_port}/hardwarebench/'
                for w in (1280, 768, 390, 320):
                    p = browser.new_page(viewport={'width':w,'height':900})
                    p.set_default_timeout(3500)
                    p.route('**/assets/tool-metrics.js', lambda r:r.fulfill(body='',content_type='text/javascript'))
                    errors = []
                    p.on('pageerror',lambda e: errors.append(str(e)))
                    p.goto(url)
                    def fit():
                        assert p.evaluate('document.documentElement.scrollWidth <= innerWidth'), w
                    assert '50% more jobs per hour' in p.inner_text('#summary')
                    assert '20% fewer jobs per watt-hour' in p.inner_text('#summary')
                    assert '120 W' in p.inner_text('#threshold')
                    assert p.locator('#own').bounding_box()['y'] < 610
                    fit()
                    capture(p, checks/f'render-{w}.png')
                    p.locator('#power').evaluate("(x) => {x.value=120; x.dispatchEvent(new Event('input'))}")
                    assert 'same efficiency' in p.inner_text('#summary')
                    p.click('#restore')
                    assert '20% fewer' in p.inner_text('#summary')
                    p.click('#example-threads')
                    assert 'Different settings' in p.inner_text('#summary')
                    assert not p.is_visible('#energy') and not p.is_visible('#download')
                    assert not p.inner_text('#perWh')
                    p.click('#example-encode')
                    assert '20% more jobs per watt-hour' in p.inner_text('#summary')
                    assert p.url.endswith('#example=encode')
                    p.reload()
                    assert 'H.264' in p.inner_text('#result-title')
                    p.click('#own')
                    assert not p.is_visible('#energy')
                    fit()
                    # Local CSV, seconds-only eligibility, power gating and a downloaded report.
                    a = ROOT / 'web/template.csv'
                    p.set_input_files('#file-a',a)
                    p.set_input_files('#file-b',a)
                    p.wait_for_function("document.querySelector('#status-b').textContent.includes('1 result')")
                    p.check('#matched')
                    assert 'same throughput' in p.inner_text('#summary')
                    assert not p.is_visible('#energy')
                    p.fill('#watts-a','80')
                    p.fill('#watts-b','120')
                    assert not p.is_visible('#energy')
                    p.check('#measured')
                    assert '33.33% fewer' in p.inner_text('#summary')
                    p.fill('#watts-b','0')
                    assert not p.is_visible('#energy')
                    p.fill('#watts-b','120')
                    with p.expect_download() as event:
                        p.click('#download')
                    import json
                    report = json.loads(Path(event.value.path()).read_text())
                    assert report['comparison']['energy']['joules'] == [960,1440]
                    assert report['example'] is None and report['watts'] == [80,120]
                    fit()
                    capture(p, checks/f'files-{w}.png')
                    # An invalid replacement must remove every stale result.
                    p.set_input_files('#file-b',dict(name='bad.csv', mimeType='text/csv',buffer=b'abcd'))
                    p.wait_for_function("document.querySelector('#status-b').textContent.includes('Unable to load')")
                    assert not p.is_visible('#charts') and not p.is_visible('#download')
                    # Real schema, literal rendering of hostile labels and multi-command switching.
                    command = '<img src=x onerror="bad()"> secret123'+'x'*300
                    data = {'results': [dict(command=cmd,times=[6,8],exit_codes=[0,0]) for cmd in [command,'other']]}
                    upload = dict(name='private.json',mimeType='application/json',buffer=json.dumps(data).encode())
                    seen = []
                    p.on('request', lambda request: seen.append(request.url))
                    for side in ['a','b']:
                        p.set_input_files('#file-'+side,upload)
                        p.wait_for_function(f"document.querySelector('#status-{side}').textContent.includes('2 results')")
                    p.check('#matched')
                    assert command in p.inner_text('#raw') and p.locator('#raw img').count() == 0
                    assert 'secret123' not in p.url and not seen
                    assert p.evaluate('localStorage.length + sessionStorage.length') == 0
                    fit()
                    p.select_option('#job-b','1')
                    assert not p.is_checked('#matched') and not p.is_visible('#charts')
                    assert 'Different workloads' in p.inner_text('#summary')
                    p.click('#clear')
                    assert 'secret123' not in p.inner_text('body')
                    p.click('#example-render')
                    p.emulate_media(media='print')
                    assert p.is_visible('#energy') and not p.is_visible('#own')
                    assert not errors, errors
                    p.close()
                    print('Passed Hardware Bench',w)
                browser.close()
            http.shutdown()


if __name__ == '__main__':
    main()
