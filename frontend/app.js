const API_BASE = window.AGENTFLOW_API_BASE || 'http://localhost:8787/api';

const state = {
  backend: false,
  project: null,
  selectedId: null,
  linkMode: false,
  linkFrom: null,
  runs: 0,
  justDragged: false
};

const dom = {
  app: document.querySelector('.app'),
  canvas: document.getElementById('canvas'),
  edges: document.getElementById('edges'),
  palette: document.getElementById('palette'),
  emptyState: document.getElementById('emptyState'),
  projectName: document.getElementById('projectName'),
  projectStatus: document.getElementById('projectStatus'),
  backendStatus: document.getElementById('backendStatus'),
  nodeCount: document.getElementById('nodeCount'),
  edgeCount: document.getElementById('edgeCount'),
  runCount: document.getElementById('runCount'),
  inspectorForm: document.getElementById('inspectorForm'),
  inspectorEmpty: document.getElementById('inspectorEmpty'),
  chatFeed: document.getElementById('chatFeed'),
  chatForm: document.getElementById('chatForm'),
  chatInput: document.getElementById('chatInput'),
  apiEndpoint: document.getElementById('apiEndpoint'),
  apiKey: document.getElementById('apiKey'),
  connectBtn: document.getElementById('connectBtn'),
  publishBtn: document.getElementById('publishBtn'),
  exportBtn: document.getElementById('exportBtn'),
  copyCurl: document.getElementById('copyCurl'),
  linkBtn: document.getElementById('linkBtn'),
  layoutBtn: document.getElementById('layoutBtn'),
  runBtn: document.getElementById('runBtn')
};

init();

function init() {
  setupTabs();
  setupPalette();
  setupCanvas();
  setupInspector();
  setupChat();
  setupTopbar();
  setupToolbar();
  checkBackend().then(loadProject).catch(loadProject);
}

function setupTabs() {
  const tabs = document.querySelectorAll('.tab');
  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      tabs.forEach((item) => item.classList.remove('active'));
      tab.classList.add('active');
      dom.app.dataset.view = tab.dataset.view;
    });
  });
}

function setupPalette() {
  dom.palette.addEventListener('dragstart', (event) => {
    const target = event.target.closest('.palette-item');
    if (!target) return;
    event.dataTransfer.setData('text/plain', target.dataset.type);
  });
}

function setupCanvas() {
  dom.canvas.addEventListener('dragover', (event) => {
    event.preventDefault();
  });

  dom.canvas.addEventListener('drop', (event) => {
    event.preventDefault();
    const type = event.dataTransfer.getData('text/plain');
    if (!type) return;
    const rect = dom.canvas.getBoundingClientRect();
    const position = {
      x: event.clientX - rect.left - 100,
      y: event.clientY - rect.top - 40
    };
    addNode(type, position);
  });

  dom.canvas.addEventListener('mousedown', (event) => {
    const nodeEl = event.target.closest('.node');
    if (!nodeEl) return;
    startNodeDrag(event, nodeEl);
  });

  dom.canvas.addEventListener('click', (event) => {
    if (state.justDragged) {
      state.justDragged = false;
      return;
    }
    const nodeEl = event.target.closest('.node');
    if (!nodeEl) {
      selectNode(null);
      return;
    }
    if (state.linkMode) {
      handleLinkSelection(nodeEl.dataset.id);
      return;
    }
    selectNode(nodeEl.dataset.id);
  });
}

function setupInspector() {
  dom.inspectorForm.addEventListener('input', (event) => {
    if (!state.project || !state.selectedId) return;
    const node = state.project.nodes.find((item) => item.id === state.selectedId);
    if (!node) return;

    const formData = new FormData(dom.inspectorForm);
    node.name = formData.get('name') || node.name;
    node.type = formData.get('type') || node.type;
    node.config = node.config || {};
    node.config.model = formData.get('model') || node.config.model;
    const tempValue = parseFloat(formData.get('temperature'));
    if (!Number.isNaN(tempValue)) node.config.temperature = tempValue;
    node.config.memory = formData.get('memory') || node.config.memory;
    const tools = formData.get('tools');
    node.config.tools = tools ? tools.split(',').map((t) => t.trim()).filter(Boolean) : [];
    node.config.prompt = formData.get('prompt') || '';

    renderNodes();
    saveProject();
  });
}

function setupChat() {
  dom.chatForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const message = dom.chatInput.value.trim();
    if (!message) return;
    pushChat('user', message);
    dom.chatInput.value = '';

    const agentName = getSelectedNode()?.name || 'Workflow';
    const reply = `Received. ${agentName} will coordinate the flow.`;
    setTimeout(() => pushChat('agent', reply), 400);
  });
}

function setupTopbar() {
  dom.projectName.addEventListener('blur', () => {
    if (!state.project) return;
    state.project.name = dom.projectName.value.trim() || state.project.name;
    saveProject();
  });

  dom.connectBtn.addEventListener('click', async () => {
    await checkBackend();
    await loadProject();
  });

  dom.publishBtn.addEventListener('click', async () => {
    if (!state.project) return;
    if (state.backend) {
      try {
        const response = await fetch(`${API_BASE}/projects/${state.project.id}/publish`, {
          method: 'POST'
        });
        if (!response.ok) {
          console.error('Failed to publish project:', response.status);
          return;
        }
        const data = await response.json();
        state.project.api = data;
      } catch (error) {
        console.error('Failed to publish project:', error);
        return;
      }
    } else {
      state.project.api = generateLocalApi(state.project.id);
    }
    updateApiCard();
    saveProject();
  });

  dom.exportBtn.addEventListener('click', () => {
    if (!state.project) return;
    const payload = JSON.stringify({ project: state.project }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${state.project.name.replace(/\s+/g, '-').toLowerCase()}.json`;
    link.click();
    URL.revokeObjectURL(url);
  });

  dom.copyCurl.addEventListener('click', async () => {
    const endpoint = dom.apiEndpoint.textContent;
    const apiKey = dom.apiKey.textContent;
    const curl = `curl -X POST ${endpoint} -H "Authorization: Bearer ${apiKey}" -d '{"input":"hello"}'`;
    try {
      await navigator.clipboard.writeText(curl);
      dom.copyCurl.textContent = 'Copied';
      setTimeout(() => (dom.copyCurl.textContent = 'Copy curl'), 1200);
    } catch (error) {
      console.warn('Clipboard unavailable', error);
    }
  });
}

function setupToolbar() {
  dom.linkBtn.addEventListener('click', () => {
    state.linkMode = !state.linkMode;
    state.linkFrom = null;
    dom.linkBtn.textContent = state.linkMode ? 'Link mode on' : 'Link mode';
  });

  dom.layoutBtn.addEventListener('click', () => {
    if (!state.project) return;
    autoLayout();
    saveProject();
  });

  dom.runBtn.addEventListener('click', async () => {
    if (!state.project) return;
    if (state.backend) {
      try {
        const response = await fetch(`${API_BASE}/projects/${state.project.id}/run`, { method: 'POST' });
        if (!response.ok) {
          console.error('Failed to run workflow:', response.status);
          pushChat('agent', 'Failed to queue workflow run. Please try again.');
          return;
        }
      } catch (error) {
        console.error('Failed to run workflow:', error);
        pushChat('agent', 'Failed to queue workflow run. Please try again.');
        return;
      }
    }
    state.runs += 1;
    dom.runCount.textContent = `${state.runs}`;
    pushChat('agent', 'Workflow run queued. Tracking outputs in traces.');
  });
}

async function checkBackend() {
  try {
    const response = await fetch(`${API_BASE}/health`);
    state.backend = response.ok;
  } catch (error) {
    state.backend = false;
  }
  dom.backendStatus.textContent = state.backend ? 'API online' : 'Offline API';
  dom.backendStatus.style.background = state.backend
    ? 'rgba(31, 107, 99, 0.18)'
    : 'rgba(255, 107, 74, 0.14)';
  dom.backendStatus.style.color = state.backend ? '#1f6b63' : '#ff6b4a';
}

async function loadProject() {
  if (state.backend) {
    try {
      const response = await fetch(`${API_BASE}/projects`);
      if (!response.ok) {
        throw new Error(`Failed to fetch projects: ${response.status}`);
      }
      const data = await response.json();
      if (data.items && data.items.length) {
        const projectResponse = await fetch(`${API_BASE}/projects/${data.items[0].id}`);
        if (!projectResponse.ok) {
          throw new Error(`Failed to fetch project: ${projectResponse.status}`);
        }
        state.project = await projectResponse.json();
      } else {
        const create = await fetch(`${API_BASE}/projects`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: 'Agentflow Starter' })
        });
        if (!create.ok) {
          throw new Error(`Failed to create project: ${create.status}`);
        }
        state.project = await create.json();
      }
    } catch (error) {
      console.error('Failed to load project from backend:', error);
      state.backend = false;
      dom.backendStatus.textContent = 'Offline API';
      dom.backendStatus.style.background = 'rgba(255, 107, 74, 0.14)';
      dom.backendStatus.style.color = '#ff6b4a';
      state.project = createLocalProject();
    }
  } else {
    const cached = localStorage.getItem('agentflow.project');
    if (cached) {
      try {
        state.project = JSON.parse(cached);
      } catch (error) {
        console.warn('Failed to parse cached project, creating new one:', error);
        state.project = createLocalProject();
      }
    } else {
      state.project = createLocalProject();
    }
  }

  state.runs = 0;
  dom.chatFeed.innerHTML = '';
  pushChat('agent', 'Agentflow ready. Drag blocks to start building.');
  render();
}

async function saveProject() {
  if (!state.project) return;
  state.project.updatedAt = new Date().toISOString();
  if (state.backend) {
    try {
      const response = await fetch(`${API_BASE}/projects/${state.project.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(state.project)
      });
      if (!response.ok) {
        console.error('Failed to save project to server:', response.status);
      }
    } catch (error) {
      console.error('Failed to save project:', error);
    }
  } else {
    localStorage.setItem('agentflow.project', JSON.stringify(state.project));
  }
}

function render() {
  if (!state.project) return;
  dom.projectName.value = state.project.name;
  dom.projectStatus.textContent = state.project.status || 'draft';
  dom.nodeCount.textContent = `${state.project.nodes.length}`;
  dom.edgeCount.textContent = `${state.project.edges.length}`;
  dom.runCount.textContent = `${state.runs}`;
  renderNodes();
  renderEdges();
  updateApiCard();
}

function renderNodes() {
  dom.canvas.querySelectorAll('.node').forEach((node) => node.remove());
  if (state.project.nodes.length === 0) {
    dom.emptyState.style.display = 'flex';
  } else {
    dom.emptyState.style.display = 'none';
  }

  state.project.nodes.forEach((node) => {
    const nodeEl = document.createElement('div');
    nodeEl.className = 'node';
    nodeEl.dataset.id = node.id;
    if (node.id === state.selectedId) nodeEl.classList.add('selected');
    nodeEl.style.left = `${node.position.x}px`;
    nodeEl.style.top = `${node.position.y}px`;
    nodeEl.innerHTML = `
      <div class="node-header">
        <span class="node-type">${escapeHtml(node.type)}</span>
        <span class="node-tag">${escapeHtml(node.config?.memory || 'short')}</span>
      </div>
      <div class="node-title">${escapeHtml(node.name)}</div>
      <div class="node-desc">${escapeHtml(node.description || '')}</div>
      <div class="node-meta">
        <span class="node-tag">${escapeHtml(node.config?.model || 'model')}</span>
        <span class="node-tag">temp ${escapeHtml(String(node.config?.temperature ?? 0.4))}</span>
      </div>
    `;
    dom.canvas.appendChild(nodeEl);
  });

  renderEdges();
}

function renderEdges() {
  dom.edges.innerHTML = '';
  if (!state.project) return;
  state.project.edges.forEach((edge) => {
    const from = state.project.nodes.find((node) => node.id === edge.from);
    const to = state.project.nodes.find((node) => node.id === edge.to);
    if (!from || !to) return;
    const { x: x1, y: y1 } = getNodeCenter(from);
    const { x: x2, y: y2 } = getNodeCenter(to);
    const dx = (x2 - x1) * 0.5;
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`);
    path.setAttribute('class', 'edge-path');
    dom.edges.appendChild(path);
  });
}

function getNodeCenter(node) {
  return {
    x: node.position.x + 105,
    y: node.position.y + 50
  };
}

function startNodeDrag(event, nodeEl) {
  const node = state.project.nodes.find((item) => item.id === nodeEl.dataset.id);
  if (!node) return;

  selectNode(node.id);

  const rect = dom.canvas.getBoundingClientRect();
  const offsetX = event.clientX - rect.left - node.position.x;
  const offsetY = event.clientY - rect.top - node.position.y;
  let moved = false;

  function onMove(moveEvent) {
    moved = true;
    node.position.x = clamp(moveEvent.clientX - rect.left - offsetX, 0, Math.max(0, rect.width - 220));
    node.position.y = clamp(moveEvent.clientY - rect.top - offsetY, 0, Math.max(0, rect.height - 120));
    nodeEl.style.left = `${node.position.x}px`;
    nodeEl.style.top = `${node.position.y}px`;
    renderEdges();
  }

  function onUp() {
    document.removeEventListener('mousemove', onMove);
    document.removeEventListener('mouseup', onUp);
    if (moved) {
      state.justDragged = true;
      saveProject();
    }
  }

  document.addEventListener('mousemove', onMove);
  document.addEventListener('mouseup', onUp);
}

function addNode(type, position) {
  if (!state.project) return;
  const node = {
    id: makeId(),
    type,
    name: `${capitalize(type)} node`,
    description: getNodeDescription(type),
    position: clampPosition(position),
    config: {
      model: type === 'tool' ? 'toolkit-v1' : 'gpt-4.1',
      temperature: type === 'evaluator' ? 0 : 0.4,
      memory: type === 'memory' ? 'long' : 'short',
      tools: [],
      prompt: ''
    }
  };
  state.project.nodes.push(node);
  selectNode(node.id);
  saveProject();
  render();
}

function handleLinkSelection(nodeId) {
  if (!state.linkFrom) {
    state.linkFrom = nodeId;
    return;
  }
  if (state.linkFrom === nodeId) {
    state.linkFrom = null;
    return;
  }
  const edge = {
    id: makeId(),
    from: state.linkFrom,
    to: nodeId,
    label: 'flow'
  };
  state.project.edges.push(edge);
  state.linkFrom = null;
  saveProject();
  renderEdges();
}

function selectNode(nodeId) {
  state.selectedId = nodeId;
  if (!nodeId) {
    dom.inspectorEmpty.style.display = 'block';
    dom.inspectorForm.style.display = 'none';
    renderNodes();
    return;
  }
  const node = state.project.nodes.find((item) => item.id === nodeId);
  if (!node) return;
  dom.inspectorEmpty.style.display = 'none';
  dom.inspectorForm.style.display = 'grid';
  dom.inspectorForm.elements.name.value = node.name || '';
  dom.inspectorForm.elements.type.value = node.type || 'llm';
  dom.inspectorForm.elements.model.value = node.config?.model || '';
  dom.inspectorForm.elements.temperature.value = node.config?.temperature ?? 0.4;
  dom.inspectorForm.elements.memory.value = node.config?.memory || 'short';
  dom.inspectorForm.elements.tools.value = (node.config?.tools || []).join(',');
  dom.inspectorForm.elements.prompt.value = node.config?.prompt || '';
  renderNodes();
}

function updateApiCard() {
  const api = state.project?.api;
  if (!api || !api.published) {
    dom.apiEndpoint.textContent = '/api/public/not-published';
    dom.apiKey.textContent = '---';
    return;
  }
  const base = state.backend ? API_BASE.replace('/api', '') : 'http://localhost:8787';
  dom.apiEndpoint.textContent = `${base}${api.endpoint}`;
  dom.apiKey.textContent = api.apiKey;
}

function pushChat(role, text) {
  const bubble = document.createElement('div');
  bubble.className = `chat-bubble ${role}`;
  bubble.textContent = text;
  dom.chatFeed.appendChild(bubble);
  dom.chatFeed.scrollTop = dom.chatFeed.scrollHeight;
}

function autoLayout() {
  const width = dom.canvas.getBoundingClientRect().width;
  const columns = Math.max(1, Math.floor(width / 260));
  state.project.nodes.forEach((node, index) => {
    const col = index % columns;
    const row = Math.floor(index / columns);
    node.position.x = 40 + col * 240;
    node.position.y = 40 + row * 180;
  });
  render();
}

function getSelectedNode() {
  return state.project?.nodes.find((node) => node.id === state.selectedId) || null;
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function clampPosition(position) {
  const rect = dom.canvas.getBoundingClientRect();
  return {
    x: clamp(position.x, 20, Math.max(20, rect.width - 240)),
    y: clamp(position.y, 20, Math.max(20, rect.height - 140))
  };
}

function capitalize(value) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function getNodeDescription(type) {
  const descriptions = {
    router: 'Route requests to the right specialist',
    llm: 'Core reasoning and chat capability',
    tool: 'Connect to external APIs',
    memory: 'Store and recall context',
    evaluator: 'Validate and score responses',
    webhook: 'Trigger external workflows'
  };
  return descriptions[type] || 'Agent node';
}

function createLocalProject() {
  return {
    id: makeId(),
    name: 'Agentflow Starter',
    status: 'draft',
    description: 'Compose workflows, tools, memory, and evaluation gates.',
    nodes: [],
    edges: [],
    api: { published: false, endpoint: null, apiKey: null },
    updatedAt: new Date().toISOString()
  };
}

function generateLocalApi(projectId) {
  return {
    published: true,
    endpoint: `/api/public/${projectId}`,
    apiKey: makeId().replace(/-/g, '')
  };
}

function makeId() {
  if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
