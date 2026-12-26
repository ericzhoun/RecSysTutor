// Run with Playwright and a local server on port 8765; all remote requests are intercepted.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ channel: 'msedge' });
  try {
    for (const name of ['   ', ' Ada ', '']) {
      const page = await browser.newPage();
      page.setDefaultTimeout(4000);
      let signup;
      await page.route('**/*', route => {
        const req = route.request();
        const url = new URL(req.url());
        if (url.origin === 'http://127.0.0.1:8765') return route.continue();
        if (url.pathname.endsWith('/signup')) {
          signup = req.postDataJSON();
          if (!name || signup.display_name === null) {
            const message = !name ? 'Invalid email' : 'Expected string, received null';
            return route.fulfill({ status: 400, json: { error: 'Invalid request body', details: [{ message }] } });
          }
          return route.fulfill({ json: {} });
        }
        if (url.pathname.endsWith('/login')) return route.fulfill({ json: {
          access_token: 'mock', refresh_token: 'mock', user: { id: 'test', email: 'test@example.com' }
        } });
        return route.fulfill({ json: [] });
      });
      await page.goto('http://127.0.0.1:8765/');
      await page.evaluate(name => {
        document.querySelector('#tabUp').click();
        document.querySelector('#acName').value = name;
        document.querySelector('#acEmail').value = name ? 'test@example.com' : 'invalid';
        const pass = document.querySelector('#acPass');
        for (const [value, missing] of [['Aa1!', '8 characters'], ['abcdefgh1!', 'uppercase'],
          ['ABCDEFGH1!', 'lowercase'], ['Abcdefgh!', 'number'], ['Abcdefg1', 'special character']]) {
          pass.value = value;
          pass.dispatchEvent(new Event('input'));
          if (!document.querySelector('#passHint')?.textContent.includes(missing)) throw Error(missing);
          document.querySelector('#acUp').click();
          if (pass.value !== value || pass.getAttribute('aria-invalid') !== 'true') throw Error('Invalid submit');
        }
        pass.value = crypto.randomUUID() + 'Aa9!';
        pass.dispatchEvent(new Event('input'));
        if (pass.getAttribute('aria-invalid') !== 'false') throw Error('Valid password rejected');
        document.querySelector('#acUp').click();
      }, name);
      await page.waitForSelector('#vCode, #acctNote.err', { state: 'attached' });
      const note = await page.locator('#acctNote').textContent();
      if (name) assert.equal(await page.locator('#vCode').count(), 1, note);
      else assert.equal(note, 'Invalid email');
      assert.equal(signup.display_name, name.trim() || undefined);
      await page.close();
    }
    console.log('PASS: blank name, supplied name, invalid email');
  } finally { await browser.close(); }
})();
