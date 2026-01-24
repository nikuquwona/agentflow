const http = require('http');
const { randomUUID } = require('crypto');

const PORT = process.env.PORT || 8787;

const store = createStore();
seedDefaultProject(store);

const server = http.createServer(async (req, res) => {
  const { method } = req;
  const url = new URL(req.url, `http://${req.headers.host}`);
  const { pathname } = url;

  setCorsHeaders(res);

  if (method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (method === 'GET' && pathname === '/api/health') {
    return sendJson(res, 200, {
      ok: true,
      service: 'agentflow-backend',
      version: '0.1.0',
      time: new Date().toISOString()
    });
  }

  const publicMatch = pathname.match(/^\/api\/public\/([^/]+)$/);
  if (publicMatch && method === 'POST') {
    const projectId = publicMatch[1];
    const project = store.projects.get(projectId);
    if (!project || !project.api?.published) {
      return sendJson(res, 404, { error: 'Published endpoint not found' });
    }
    const authHeader = req.headers.authorization || '';
    const token = authHeader.replace(/^Bearer\s+/i, '');
    if (!project.api.apiKey || token !== project.api.apiKey) {
      return sendJson(res, 401, { error: 'Invalid API key' });
    }
    const body = await readJson(req, res);
    if (!body) return;
    return sendJson(res, 200, {
      projectId,
      runId: randomUUID(),
      status: 'accepted',
      input: body,
      message: 'Request queued for orchestration'
    });
  }

  if (pathname === '/api/projects' && method === 'GET') {
    const projects = Array.from(store.projects.values()).map(stripProject);
    return sendJson(res, 200, { items: projects });
  }

  if (pathname === '/api/projects' && method === 'POST') {
    const body = await readJson(req, res);
    if (!body) return;
    const project = createProject(body?.name || 'New Agentflow Project');
    store.projects.set(project.id, project);
    return sendJson(res, 201, project);
  }

  const projectMatch = pathname.match(/^\/api\/projects\/([^/]+)(?:\/(.+))?$/);
  if (projectMatch) {
    const [, projectId, action] = projectMatch;
    const project = store.projects.get(projectId);

    if (!project) {
      return sendJson(res, 404, { error: 'Project not found' });
    }

    if (!action && method === 'GET') {
      return sendJson(res, 200, project);
    }

    if (!action && method === 'PUT') {
      const body = await readJson(req, res);
      if (!body) return;
      const updated = updateProject(project, body);
      store.projects.set(project.id, updated);
      return sendJson(res, 200, updated);
    }

    if (action === 'nodes' && method === 'POST') {
      const body = await readJson(req, res);
      if (!body) return;
      const node = createNode(body);
      project.nodes.push(node);
      touchProject(project);
      return sendJson(res, 201, node);
    }

    if (action === 'edges' && method === 'POST') {
      const body = await readJson(req, res);
      if (!body) return;
      const edge = createEdge(body);
      project.edges.push(edge);
      touchProject(project);
      return sendJson(res, 201, edge);
    }

    if (action === 'run' && method === 'POST') {
      const run = createRun(project);
      store.runs.set(run.id, run);
      return sendJson(res, 202, run);
    }

    if (action === 'publish' && method === 'POST') {
      const api = publishProject(project, store);
      return sendJson(res, 200, api);
    }

    if (action === 'export' && method === 'GET') {
      return sendJson(res, 200, {
        exportedAt: new Date().toISOString(),
        project
      });
    }

    return sendJson(res, 405, { error: 'Unsupported operation' });
  }

  sendJson(res, 404, { error: 'Route not found' });
});

server.listen(PORT, () => {
  console.log(`Agentflow backend listening on http://localhost:${PORT}`);
});

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

async function readJson(req, res) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  if (chunks.length === 0) {
    return {};
  }
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf-8'));
    return parsed !== null ? parsed : {};
  } catch (error) {
    sendJson(res, 400, { error: 'Invalid JSON body' });
    return null;
  }
}

function createStore() {
  return {
    projects: new Map(),
    runs: new Map()
  };
}

function stripProject(project) {
  return {
    id: project.id,
    name: project.name,
    description: project.description,
    status: project.status,
    nodes: project.nodes.length,
    edges: project.edges.length,
    updatedAt: project.updatedAt,
    api: project.api
  };
}

function createProject(name) {
  const now = new Date().toISOString();
  return {
    id: randomUUID(),
    name,
    description: 'Composable agent workflow with tools, memory, and evaluation.',
    status: 'draft',
    createdAt: now,
    updatedAt: now,
    nodes: [],
    edges: [],
    api: {
      published: false,
      endpoint: null,
      apiKey: null
    },
    settings: {
      concurrency: 4,
      retryPolicy: 'smart-backoff',
      tracing: 'standard'
    }
  };
}

function updateProject(project, body) {
  const updated = { ...project };
  if (typeof body.name === 'string') updated.name = body.name;
  if (typeof body.description === 'string') updated.description = body.description;
  if (Array.isArray(body.nodes)) updated.nodes = body.nodes;
  if (Array.isArray(body.edges)) updated.edges = body.edges;
  if (typeof body.status === 'string') updated.status = body.status;
  if (body.settings && typeof body.settings === 'object') {
    updated.settings = { ...updated.settings, ...body.settings };
  }
  if (body.api && typeof body.api === 'object') {
    updated.api = { ...updated.api, ...body.api };
  }
  updated.updatedAt = new Date().toISOString();
  return updated;
}

function touchProject(project) {
  project.updatedAt = new Date().toISOString();
}

function createNode(payload = {}) {
  return {
    id: payload.id || randomUUID(),
    type: payload.type || 'llm',
    name: payload.name || 'Agent Node',
    description: payload.description || 'Compose prompts, tools, and memory',
    position: payload.position || { x: 120, y: 160 },
    inputs: payload.inputs || [],
    outputs: payload.outputs || [],
    config: {
      model: payload.config?.model || 'gpt-4.1',
      temperature: payload.config?.temperature ?? 0.4,
      tools: payload.config?.tools || [],
      memory: payload.config?.memory || 'short',
      endpoint: payload.config?.endpoint || ''
    }
  };
}

function createEdge(payload = {}) {
  return {
    id: payload.id || randomUUID(),
    from: payload.from,
    to: payload.to,
    label: payload.label || 'flows to'
  };
}

function createRun(project) {
  const runId = randomUUID();
  return {
    id: runId,
    projectId: project.id,
    status: 'queued',
    createdAt: new Date().toISOString(),
    output: {
      summary: `Run queued for ${project.nodes.length} nodes`,
      steps: project.nodes.map((node) => ({
        nodeId: node.id,
        status: 'pending'
      }))
    }
  };
}

function publishProject(project, store) {
  const apiKey = randomUUID().replace(/-/g, '');
  project.api = {
    published: true,
    endpoint: `/api/public/${project.id}`,
    apiKey
  };
  touchProject(project);
  return project.api;
}

function seedDefaultProject(store) {
  const project = createProject('Agentflow Starter');
  project.status = 'active';
  project.nodes = [
    createNode({
      name: 'Intake',
      type: 'router',
      position: { x: 120, y: 180 },
      description: 'Route user intent to the right path',
      config: { model: 'router-v1', temperature: 0.1 }
    }),
    createNode({
      name: 'Planner',
      type: 'planner',
      position: { x: 420, y: 120 },
      description: 'Decompose tasks into steps',
      config: { model: 'planner-v2', temperature: 0.2 }
    }),
    createNode({
      name: 'Toolbox',
      type: 'tool',
      position: { x: 420, y: 280 },
      description: 'Call external APIs and tools',
      config: { endpoint: 'https://api.example.com/tools' }
    }),
    createNode({
      name: 'Verifier',
      type: 'evaluator',
      position: { x: 720, y: 200 },
      description: 'Check quality and safety',
      config: { model: 'eval-v1', temperature: 0 }
    })
  ];
  project.edges = [
    createEdge({ from: project.nodes[0].id, to: project.nodes[1].id, label: 'plan' }),
    createEdge({ from: project.nodes[0].id, to: project.nodes[2].id, label: 'execute' }),
    createEdge({ from: project.nodes[1].id, to: project.nodes[3].id, label: 'review' }),
    createEdge({ from: project.nodes[2].id, to: project.nodes[3].id, label: 'review' })
  ];
  store.projects.set(project.id, project);
}
