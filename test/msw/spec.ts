/** A spec for the MSW tests: one JSON operation with a required header, and one event stream. */
export const mswSpec = {
  openapi: '3.1.0',
  info: { title: 'msw', version: '1' },
  servers: [{ url: 'https://api.example.com' }],
  paths: {
    '/pets/{id}': {
      get: {
        responses: {
          '200': {
            description: 'One pet',
            headers: { 'X-Request-Id': { required: true, schema: { type: 'string' } } },
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['id', 'name'],
                  properties: {
                    id: { type: 'integer' },
                    name: { type: 'string' },
                    status: { enum: ['available', 'sold'] },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/events': {
      get: { responses: { '200': { description: 'Events', content: { 'text/event-stream': { schema: { type: 'string' } } } } } },
    },
  },
};

export const requestId = { 'X-Request-Id': 'r1' };
