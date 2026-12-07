import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

export const server = setupServer(
  http.get('https://api.example.com/v1/pets/:petId', () => HttpResponse.json({ id: 1, name: 'Rex' })),
);

/** Holds the late response of pets.check.ts until the test that follows lets it go. */
export const late = (() => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  return { gate, release };
})();
