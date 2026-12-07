import { http, HttpResponse } from 'msw';
import { expect, test } from 'vitest';

import { late, server } from './server.js';

test('mock that matches the spec', async () => {
  const pet = await (await fetch('https://api.example.com/v1/pets/1')).json();
  expect(pet.name).toBe('Rex');
});

test('mock that drifts from the spec', async () => {
  server.use(http.get('https://api.example.com/v1/pets/:petId', () => HttpResponse.json({ id: '1' })));
  const pet = await (await fetch('https://api.example.com/v1/pets/1')).json();
  // The test itself passes; the mock check fails it.
  expect(pet.id).toBe('1');
});

test('request the test does not wait for', async () => {
  let handled!: () => void;
  const reached = new Promise<void>((resolve) => (handled = resolve));
  server.use(
    http.get('https://api.example.com/v1/pets/:petId', async () => {
      handled();
      await late.gate;
      return HttpResponse.json({ id: 'late' });
    }),
  );
  void fetch('https://api.example.com/v1/pets/9');
  // The test ends once the handler runs, before it responds.
  await reached;
});

test('test that runs while the late response arrives', async () => {
  const mocked = new Promise((resolve) => server.events.on('response:mocked', resolve));
  late.release();
  await mocked;
});
