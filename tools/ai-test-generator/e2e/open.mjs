// Opens the built tool.
import assert from 'node:assert/strict';
import { fakeProfile } from '../../../testing/fake-clis.mjs';
import { launchApp } from '../../../testing/launch.mjs';

const { page, errors, close } = await launchApp('ai-test-generator', fakeProfile({}));
try {
  await page.getByRole('heading', { name: 'AI Test Generator' }).waitFor({ timeout: 30_000 });
  assert.equal(await page.evaluate(() => window.app.ping()), 'pong');
  assert.deepEqual(errors, []);
  console.log('ok abre');
} finally {
  await close();
}
