// The API under test. Pet 3 has a bug on purpose: it was saved without a name, and the spec
// says every pet has one. The tests show the matchers catching it.
const express = require('express');

const pets = [
  { id: 1, name: 'Rex', tag: 'dog' },
  { id: 2, name: 'Tom' },
  { id: 3 },
];

const app = express();

app.get('/pets', (req, res) => {
  res.json(pets.filter((pet) => pet.name));
});

app.get('/pets/:petId', (req, res) => {
  const pet = pets.find((p) => p.id === Number(req.params.petId));
  if (!pet) return res.status(404).json({ message: 'Pet not found' });
  res.json(pet);
});

/** Starts the app on a free port, for clients that need a URL (fetch, axios, Playwright). */
function listen() {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      resolve({
        url: `http://127.0.0.1:${server.address().port}`,
        close: () => new Promise((done) => server.close(done)),
      });
    });
  });
}

module.exports = { app, listen };
