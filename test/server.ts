import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/** A small HTTP server with one route per kind of body. */
export async function startServer(): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  const server: Server = createServer((request, response) => {
    const path = request.url ?? '/';

    if (path.startsWith('/json')) {
      response.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      response.end(JSON.stringify({ id: 1 }));
    } else if (path === '/multi') {
      // Sent as two header lines: clients join them into one value with ", ".
      response.writeHead(200, { 'content-type': 'application/json', 'x-ids': ['1', '2'] });
      response.end('{}');
    } else if (path === '/empty') {
      response.writeHead(204);
      response.end();
    } else if (path === '/price') {
      response.writeHead(200, { 'content-type': 'text/plain' });
      response.end('1.50');
    } else if (path === '/text') {
      response.writeHead(200, { 'content-type': 'text/plain' });
      response.end('hello');
    } else {
      response.writeHead(200, { 'content-type': 'application/octet-stream' });
      response.end(Buffer.from([1, 2, 3]));
    }
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
