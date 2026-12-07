import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

export const server = setupServer(
  http.get('https://api.example.com/v1/pets/:petId', () => HttpResponse.json({ id: 1, name: 'Rex' })),
);
