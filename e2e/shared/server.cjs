// A tiny API used by the consumer projects: two documented routes and one that breaks the spec.
const { createServer } = require('node:http');

function startServer() {
  const server = createServer((request, response) => {
    const send = (status, body) => {
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(JSON.stringify(body));
    };
    if (request.url === '/v1/pets') return send(200, [{ id: 1, name: 'Rex' }]);
    if (request.url === '/v1/pets/1') return send(200, { id: 1, name: 'Rex' });
    if (request.url === '/v1/pets/2') return send(200, { id: 'two' });
    return send(404, {});
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({
        baseUrl: `http://127.0.0.1:${server.address().port}`,
        close: () => new Promise((done) => server.close(done)),
      });
    });
  });
}

module.exports = { startServer };
