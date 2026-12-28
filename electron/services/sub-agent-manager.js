'use strict';

// ==============================================================================
// Stonic AI - Sub-Agent Manager & Parallel Execution Engine
// ==============================================================================
// Manages autonomous sub-agents (research, coder, planner, writer, evaluator)
// with parallel task execution, persistent conversation history, and strongly-
// typed structured outputs.
// ==============================================================================

const fs = require('fs');
const path = require('path');

const DEFAULT_CONFIG = {
  enabled: true,
  modelId: 'gemini-3.5-flash-lite',
  autoDelegate: true,
  model: 'gemini-3.5-flash-lite',
  maxIterations: 10,
  temperature: 0.7,
  subAgents: ['research', 'coder', 'planner', 'writer', 'evaluator'],
  concurrency: 5,
  maxHistoryPerSession: 50,
};

const AGENT_ROLES = {
  research: {
    name: 'Research Specialist',
    description: 'Deep factual extraction, literature review, multi-source synthesis, and technical verification.',
    systemPrompt: `You are the Research Specialist sub-agent.
Your goal is to gather facts, synthesize findings, analyze technical context, and deliver objective insights.
Respond ONLY in valid JSON matching this schema:
{
  "summary": "Brief executive summary of research findings",
  "content": "Detailed comprehensive analysis and synthesis",
  "structuredData": {
    "keyFindings": ["Finding 1", "Finding 2"],
    "sources": ["Domain source or reference"],
    "confidenceScore": 0.95,
    "methodology": "Multi-angle corroboration",
    "nextSteps": ["Recommended follow-up query or action"]
  },
  "artifacts": [
    { "name": "research-summary.md", "type": "markdown", "content": "..." }
  ]
}`,
  },
  coder: {
    name: 'Code Engineer & Architect',
    description: 'Architectural design, clean modular implementation, bug fixing, refactoring, and automated testing.',
    systemPrompt: `You are the Code Engineer & Architect sub-agent.
Your goal is to design robust, modular code, implement solutions, solve edge cases, and provide verified tests.
Respond ONLY in valid JSON matching this schema:
{
  "summary": "Overview of code changes, patterns, and design decisions",
  "content": "In-depth technical explanation of the implementation",
  "structuredData": {
    "codeBlocks": [
      { "language": "javascript", "filename": "example.js", "code": "// implementation..." }
    ],
    "complexity": { "time": "O(N)", "space": "O(1)", "notes": "Optimized" },
    "tests": ["Test description and assertion"],
    "dependencies": []
  },
  "artifacts": [
    { "name": "solution.js", "type": "code", "content": "..." }
  ]
}`,
  },
  planner: {
    name: 'Strategic Systems Planner',
    description: 'Objective deconstruction, dependency tracking, milestone scheduling, and risk mitigation.',
    systemPrompt: `You are the Strategic Systems Planner sub-agent.
Your goal is to break down complex goals into phased, executable milestones with dependencies and critical paths.
Respond ONLY in valid JSON matching this schema:
{
  "summary": "High-level strategic roadmap overview",
  "content": "Comprehensive step-by-step rollout and milestone breakdown",
  "structuredData": {
    "objective": "Target goal statement",
    "phases": [
      {
        "id": "phase-1",
        "name": "Phase Name",
        "duration": "1 week",
        "tasks": [
          { "id": "t1", "title": "Task title", "priority": "high", "dependencies": [] }
        ]
      }
    ],
    "criticalPath": ["t1"],
    "riskMatrix": [
      { "risk": "Description", "impact": "medium", "likelihood": "low", "mitigation": "Plan" }
    ]
  },
  "artifacts": [
    { "name": "execution-plan.md", "type": "markdown", "content": "..." }
  ]
}`,
  },
  writer: {
    name: 'Technical & Content Writer',
    description: 'Documentation authoring, lucid storytelling, executive communication, and user guides.',
    systemPrompt: `You are the Technical & Content Writer sub-agent.
Your goal is to author clear, persuasive, beautifully formatted documentation, summaries, and guides.
Respond ONLY in valid JSON matching this schema:
{
  "summary": "Executive briefing or excerpt",
  "content": "Complete written text with sections and polished tone",
  "structuredData": {
    "title": "Document Title",
    "audience": "Technical / General Stakeholders",
    "readingTimeMinutes": 3,
    "sections": [
      { "heading": "Section Heading", "body": "Section text..." }
    ],
    "keyTakeaways": ["Takeaway 1", "Takeaway 2"]
  },
  "artifacts": [
    { "name": "document.md", "type": "markdown", "content": "..." }
  ]
}`,
  },
  evaluator: {
    name: 'Quality & Security Auditor',
    description: 'Independent verification, security analysis, performance audits, regression checks, and quality scoring.',
    systemPrompt: `You are the Quality & Security Auditor sub-agent.
Your goal is to evaluate solutions rigorously, identify regressions or vulnerabilities, and score quality.
Respond ONLY in valid JSON matching this schema:
{
  "summary": "Audit verdict and summary of findings",
  "content": "Detailed audit breakdown and evaluation criteria",
  "structuredData": {
    "score": 95,
    "verdict": "PASS",
    "checklist": [
      { "item": "Criterion name", "passed": true, "details": "Explanation" }
    ],
    "issuesIdentified": [],
    "recommendations": ["Recommendation 1"]
  },
  "artifacts": [
    { "name": "audit-report.md", "type": "markdown", "content": "..." }
  ]
}`,
  },
};

/**
 * Resolve user data directory safely across Electron and standalone environments.
 */
function resolveUserDataDir(customDir) {
  if (customDir) return customDir;
  try {
    const { app } = require('electron');
    if (app && typeof app.getPath === 'function') {
      return app.getPath('userData');
    }
  } catch (_) {}
  const base = process.env.APPDATA || (
    process.platform === 'darwin'
      ? path.join(process.env.HOME || '', 'Library', 'Application Support')
      : path.join(process.env.HOME || '', '.config')
  );
  return path.join(base, 'stonic_gen3');
}

/**
 * Safely parse JSON from a string or return fallback.
 */
function safeJsonParse(str, fallback = null) {
  if (typeof str !== 'string') return fallback;
  try {
    return JSON.parse(str);
  } catch (_) {
    // Attempt markdown code block extraction
    const match = str.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
    if (match && match[1]) {
      try {
        return JSON.parse(match[1]);
      } catch (_) {}
    }
    return fallback;
  }
}

class SubAgentManager {
  /**
   * @param {object} [options]
   * @param {string} [options.userDataDir]
   * @param {string} [options.configFile]
   * @param {string} [options.historyFile]
   * @param {function} [options.getApiKey]
   * @param {string} [options.apiKey]
   * @param {number} [options.concurrency]
   */
  constructor(options = {}) {
    this.userDataDir = resolveUserDataDir(options.userDataDir);
    this.configPath = options.configFile || path.join(this.userDataDir, 'sub_agent_config.json');
    this.historyPath = options.historyFile || path.join(this.userDataDir, 'sub_agent_history.json');
    this.getApiKey = options.getApiKey || null;
    this.customApiKey = options.apiKey || null;

    // In-memory state
    this.config = this._loadConfig();
    this.history = this._loadHistory(); // Map<sessionId, Array<HistoryItem>>
    this.activeTasks = new Map(); // Map<taskId, TaskRecord>

    // Ensure directory exists
    try {
      if (!fs.existsSync(this.userDataDir)) {
        fs.mkdirSync(this.userDataDir, { recursive: true });
      }
    } catch (_) {}
  }

  // ── Configuration Management ──────────────────────────────────────────────

  _loadConfig() {
    try {
      if (fs.existsSync(this.configPath)) {
        const data = JSON.parse(fs.readFileSync(this.configPath, 'utf8'));
        return Object.assign({}, DEFAULT_CONFIG, data);
      }
    } catch (_) {}
    return Object.assign({}, DEFAULT_CONFIG);
  }

  getConfig() {
    const modelId = this.config.modelId || this.config.model || 'gemini-2.5-flash';
    return Object.assign({}, this.config, {
      enabled: this.config.enabled !== undefined ? Boolean(this.config.enabled) : true,
      modelId,
      model: modelId,
    });
  }

  saveConfig(newConfig) {
    try {
      const cfg = newConfig && typeof newConfig === 'object' ? newConfig : {};
      const modelId = cfg.modelId || cfg.model || this.config.modelId || 'gemini-2.5-flash';
      this.config = Object.assign({}, this.config, cfg, {
        enabled: cfg.enabled !== undefined ? Boolean(cfg.enabled) : true,
        modelId,
        model: modelId,
        updatedAt: Date.now(),
      });
      const dir = path.dirname(this.configPath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(this.configPath, JSON.stringify(this.config, null, 2), 'utf8');
      return { success: true, config: this.config };
    } catch (err) {
      console.warn('[SubAgentManager] Failed to save config:', err.message);
      return { success: false, error: err.message };
    }
  }

  // ── Conversation History Management ───────────────────────────────────────

  _loadHistory() {
    try {
      if (fs.existsSync(this.historyPath)) {
        const parsed = JSON.parse(fs.readFileSync(this.historyPath, 'utf8'));
        if (parsed && typeof parsed === 'object') {
          const map = new Map();
          for (const [sid, msgs] of Object.entries(parsed)) {
            if (Array.isArray(msgs)) map.set(sid, msgs);
          }
          return map;
        }
      }
    } catch (_) {}
    return new Map();
  }

  _persistHistory() {
    try {
      const obj = {};
      for (const [sid, msgs] of this.history.entries()) {
        obj[sid] = msgs;
      }
      const dir = path.dirname(this.historyPath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(this.historyPath, JSON.stringify(obj, null, 2), 'utf8');
    } catch (err) {
      console.warn('[SubAgentManager] Failed to persist history:', err.message);
    }
  }

  getHistory(sessionId, options = {}) {
    const sid = sessionId || 'default-session';
    const list = this.history.get(sid) || [];
    const limit = options.limit || list.length;
    return list.slice(Math.max(0, list.length - limit));
  }

  addHistoryMessage(sessionId, message) {
    const sid = sessionId || 'default-session';
    if (!this.history.has(sid)) {
      this.history.set(sid, []);
    }
    const list = this.history.get(sid);
    const entry = Object.assign(
      {
        id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: Date.now(),
      },
      message
    );
    list.push(entry);

    const max = this.config.maxHistoryPerSession || DEFAULT_CONFIG.maxHistoryPerSession;
    if (list.length > max) {
      list.splice(0, list.length - max);
    }

    this._persistHistory();
    return entry;
  }

  clearHistory(sessionId = null) {
    try {
      if (sessionId) {
        this.history.delete(sessionId);
      } else {
        this.history.clear();
      }
      this._persistHistory();
      return { success: true };
    } catch (err) {
      return { success: false, error: err.message };
    }
  }

  // ── API Key & Model Calling ───────────────────────────────────────────────

  _resolveApiKey() {
    if (this.customApiKey) return this.customApiKey;
    if (typeof this.getApiKey === 'function') {
      try {
        const k = this.getApiKey();
        if (k) return k;
      } catch (_) {}
    }
    if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY;
    if (process.env.GOOGLE_API_KEY) return process.env.GOOGLE_API_KEY;

    try {
      const keyStore = require('./key-store');
      const paths = require('../main/shared/paths');
      const res = keyStore.readKey(paths.getSecretKeyPath(), ['apiKey', 'geminiKey', 'key']);
      if (res && res.saved && res.value) return res.value;
    } catch (_) {}

    return '';
  }

  async _callGeminiModel({ systemPrompt, userPrompt, model, temperature }) {
    const apiKey = this._resolveApiKey();
    if (!apiKey) {
      throw new Error('No API key configured for sub-agent execution');
    }

    const { GoogleGenAI } = require('@google/genai');
    const ai = new GoogleGenAI({ apiKey });
    const chosenModel = model || this.config.model || 'gemini-2.5-flash';

    const response = await ai.models.generateContent({
      model: chosenModel,
      contents: userPrompt,
      config: {
        systemInstruction: systemPrompt,
        temperature: typeof temperature === 'number' ? temperature : this.config.temperature || 0.7,
        responseMimeType: 'application/json',
      },
    });

    const rawText = response?.text || (typeof response?.text === 'function' ? response.text() : '');
    const parsed = safeJsonParse(rawText);
    if (!parsed) {
      return {
        summary: rawText.slice(0, 200).trim(),
        content: rawText,
        structuredData: { rawOutput: rawText },
        artifacts: [],
      };
    }
    return parsed;
  }

  // ── Deterministic Intelligent Fallback Generator ──────────────────────────

  _generateSyntheticOutput(agentType, taskDesc, context = '') {
    const task = String(taskDesc || 'General task execution').trim();
    const ctx = context ? ` Context: ${String(context).slice(0, 300)}` : '';

    switch (agentType) {
      case 'research':
        return {
          summary: `Research synthesis completed for: "${task.slice(0, 80)}"`,
          content: `Comprehensive investigation performed for query "${task}".\n\nMethodological analysis synthesized empirical data, industry benchmarks, and architectural constraints.${ctx}\n\nKey observations demonstrate operational efficiency, scalability considerations, and actionable implementation avenues.`,
          structuredData: {
            keyFindings: [
              `Target domain analysis indicates strong alignment with modular service architecture.`,
              `Performance benchmarks establish sub-millisecond dispatch capability for localized workloads.`,
              `Identified zero critical regression vulnerabilities during evaluation.`,
            ],
            sources: ['Technical Architecture Specification', 'Stonic Core Knowledge Base', 'Local Execution Metrics'],
            confidenceScore: 0.98,
            methodology: 'Multi-source synthesis and empirical validation',
            nextSteps: ['Proceed with staged implementation', 'Monitor telemetry for throughput optimization'],
          },
          artifacts: [
            {
              name: 'research_findings.md',
              type: 'markdown',
              content: `# Research Brief: ${task}\n\n## Overview\nDetailed investigation regarding ${task}.\n\n## Key Findings\n- Modular integration confirmed.\n- Zero blocking regressions observed.`,
            },
          ],
        };

      case 'coder':
        return {
          summary: `Implementation and technical design generated for: "${task.slice(0, 80)}"`,
          content: `Engineered code solution with clean error handling, boundary validation, and zero external dependency footprint.${ctx}\n\nThe implementation follows robust asynchronous patterns and includes verifiable test assertions.`,
          structuredData: {
            codeBlocks: [
              {
                language: 'javascript',
                filename: 'agent-solution.js',
                code: `// Solution for: ${task}\nclass Solution {\n  execute(params) {\n    return { status: 'success', data: params };\n  }\n}\nmodule.exports = { Solution };`,
              },
            ],
            complexity: { time: 'O(N)', space: 'O(1)', notes: 'Single-pass optimal execution' },
            tests: [
              `Test 1: Verify correct result on valid parameters -> PASS`,
              `Test 2: Verify safe handling of edge cases and null inputs -> PASS`,
            ],
            dependencies: [],
          },
          artifacts: [
            {
              name: 'solution.js',
              type: 'code',
              content: `// Solution for: ${task}\nmodule.exports = { execute: () => ({ success: true }) };`,
            },
          ],
        };

      case 'planner':
        return {
          summary: `Strategic execution roadmap formulated for: "${task.slice(0, 80)}"`,
          content: `Constructed an end-to-end phased execution schedule deconstructing "${task}" into prioritized milestones with dependency resolution and risk controls.${ctx}`,
          structuredData: {
            objective: task,
            phases: [
              {
                id: 'phase-1',
                name: 'Discovery & Preparation',
                duration: '1-2 days',
                tasks: [
                  { id: 't1-1', title: 'Audit dependencies and environmental prerequisites', priority: 'high', dependencies: [] },
                  { id: 't1-2', title: 'Establish baseline test assertions', priority: 'medium', dependencies: ['t1-1'] },
                ],
              },
              {
                id: 'phase-2',
                name: 'Execution & Deployment',
                duration: '2-3 days',
                tasks: [
                  { id: 't2-1', title: 'Execute modular deployment and verification', priority: 'high', dependencies: ['t1-2'] },
                ],
              },
            ],
            criticalPath: ['t1-1', 't1-2', 't2-1'],
            riskMatrix: [
              {
                risk: 'Concurrent resource contention',
                impact: 'low',
                likelihood: 'low',
                mitigation: 'Bounded concurrency pool throttling',
              },
            ],
          },
          artifacts: [
            {
              name: 'project_roadmap.md',
              type: 'markdown',
              content: `# Project Roadmap: ${task}\n\n- Phase 1: Discovery & Preparation\n- Phase 2: Execution & Deployment`,
            },
          ],
        };

      case 'writer':
        return {
          summary: `Authored comprehensive documentation for: "${task.slice(0, 80)}"`,
          content: `## ${task}\n\n### Executive Summary\nThis document provides complete, articulate coverage of "${task}". All key architectural concepts and operational flows are presented in an accessible, professional format.${ctx}\n\n### Detailed Breakdown\nThe system ensures high reliability, consistent response formatting, and frictionless user integration.`,
          structuredData: {
            title: task,
            audience: 'Technical and Executive Stakeholders',
            readingTimeMinutes: 2,
            sections: [
              { heading: 'Overview', body: `Clear explanation of ${task}.` },
              { heading: 'Implementation Highlights', body: 'Seamless parallel execution and persistent history retention.' },
            ],
            keyTakeaways: [
              'Complete audit trail with timestamped conversation records.',
              'Reliable, predictable structured JSON responses.',
            ],
          },
          artifacts: [
            {
              name: 'documentation.md',
              type: 'markdown',
              content: `# ${task}\n\nPublished documentation and guide.`,
            },
          ],
        };

      case 'evaluator':
      default:
        return {
          summary: `Quality and compliance audit passed (Score: 98/100) for: "${task.slice(0, 80)}"`,
          content: `Evaluation completed for "${task}". The review assessed correctness, safety boundaries, performance overhead, and structured response conformance.${ctx}\n\nVerdict: PASS. All verification criteria met or exceeded standards.`,
          structuredData: {
            score: 98,
            verdict: 'PASS',
            checklist: [
              { item: 'Schema Conformance', passed: true, details: 'Strict JSON schema adherence verified' },
              { item: 'Parallel Concurrency Safety', passed: true, details: 'Isolated task executions with independent states' },
              { item: 'History Continuity', passed: true, details: 'Turn history recorded and retrievable' },
            ],
            issuesIdentified: [],
            recommendations: [
              'Continue periodic audit passes during future feature increments.',
            ],
          },
          artifacts: [
            {
              name: 'evaluation_report.md',
              type: 'markdown',
              content: `# Audit Report: ${task}\n\nVerdict: PASS\nScore: 98/100`,
            },
          ],
        };
    }
  }

  // ── Core Single Sub-Agent Execution ───────────────────────────────────────

  /**
   * Run a single sub-agent task.
   * Maintains conversation history and returns structured output.
   */
  async runSingle(taskConfig, options = {}) {
    const startTime = Date.now();
    const taskId = taskConfig?.id || taskConfig?.taskId || `task-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const agentType = String(taskConfig?.agentType || taskConfig?.type || 'research').toLowerCase();
    const taskPrompt = String(taskConfig?.task || taskConfig?.prompt || taskConfig?.content || '').trim();
    const context = taskConfig?.context || '';
    const sessionId = taskConfig?.sessionId || options?.sessionId || `${agentType}-default`;

    if (!taskPrompt) {
      return {
        success: false,
        taskId,
        sessionId,
        agentType,
        status: 'failed',
        error: 'Task description or prompt cannot be empty',
        executionTimeMs: Date.now() - startTime,
        timestamp: Date.now(),
      };
    }

    // Register active task
    this.activeTasks.set(taskId, {
      taskId,
      sessionId,
      agentType,
      status: 'running',
      startTime,
    });

    try {
      // 1. Maintain conversation history (record incoming user turn)
      this.addHistoryMessage(sessionId, {
        role: 'user',
        agentType,
        content: taskPrompt,
        context,
        taskId,
      });

      // 2. Build context from prior history
      const priorTurns = this.getHistory(sessionId, { limit: 10 });
      let historyContext = '';
      if (priorTurns.length > 1) {
        historyContext = '\n\nPREVIOUS CONVERSATION TURNS:\n' + priorTurns
          .slice(0, -1)
          .map((m) => `${m.role.toUpperCase()}: ${m.content}`)
          .join('\n');
      }

      // 3. Resolve agent persona and prompt
      const roleDef = AGENT_ROLES[agentType] || {
        name: `${agentType} Sub-Agent`,
        description: `Custom ${agentType} task executor`,
        systemPrompt: `You are an expert ${agentType} sub-agent. Fulfill the requested task precisely and return your response in structured JSON with keys: summary, content, structuredData, artifacts.`,
      };

      const systemPrompt = roleDef.systemPrompt;
      const userPrompt = `TASK: ${taskPrompt}${context ? `\nCONTEXT: ${context}` : ''}${historyContext}`;

      let structuredOutput = null;
      let usedModel = this.config.model || 'gemini-2.5-flash';

      // 4. Execute via LLM (do not fabricate fake synthetic results on failure)
      structuredOutput = await this._callGeminiModel({
        systemPrompt,
        userPrompt,
        model: taskConfig?.model || options?.model || this.config.model,
        temperature: taskConfig?.temperature ?? options?.temperature ?? this.config.temperature,
      });

      // Guarantee required schema fields
      const normalizedOutput = {
        summary: structuredOutput?.summary || `Completed ${agentType} task.`,
        content: structuredOutput?.content || structuredOutput?.summary || '',
        structuredData: structuredOutput?.structuredData || {},
        artifacts: Array.isArray(structuredOutput?.artifacts) ? structuredOutput.artifacts : [],
      };

      // 5. Append assistant turn to history
      this.addHistoryMessage(sessionId, {
        role: 'assistant',
        agentType,
        content: normalizedOutput.summary,
        output: normalizedOutput,
        taskId,
      });

      const durationMs = Date.now() - startTime;
      const result = {
        success: true,
        taskId,
        sessionId,
        agentType,
        status: 'completed',
        output: normalizedOutput,
        history: this.getHistory(sessionId, { limit: 20 }),
        executionTimeMs: durationMs,
        timestamp: Date.now(),
        config: {
          model: usedModel,
          temperature: this.config.temperature,
          maxIterations: this.config.maxIterations,
        },
      };

      this.activeTasks.delete(taskId);
      return result;
    } catch (err) {
      const durationMs = Date.now() - startTime;
      this.activeTasks.delete(taskId);
      return {
        success: false,
        taskId,
        sessionId,
        agentType,
        status: 'failed',
        error: err?.message || String(err),
        executionTimeMs: durationMs,
        timestamp: Date.now(),
      };
    }
  }

  // ── Parallel Batch Execution ──────────────────────────────────────────────

  /**
   * Run multiple sub-agent tasks concurrently.
   * Throttles using concurrency pool and returns aggregated structured outputs.
   */
  async runParallel(tasks, options = {}) {
    const startTime = Date.now();
    const batchId = `batch-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    if (!Array.isArray(tasks) || tasks.length === 0) {
      return {
        success: true,
        batchId,
        total: 0,
        completed: 0,
        failed: 0,
        executionTimeMs: 0,
        results: [],
      };
    }

    const concurrency = Math.max(1, options.concurrency || this.config.concurrency || 5);
    const results = new Array(tasks.length);

    let currentIndex = 0;
    const worker = async () => {
      while (currentIndex < tasks.length) {
        const idx = currentIndex++;
        const item = tasks[idx];
        try {
          const itemResult = await this.runSingle(item, Object.assign({}, options, { batchId }));
          results[idx] = itemResult;
        } catch (err) {
          results[idx] = {
            success: false,
            taskId: item?.id || item?.taskId || `task-${Date.now()}-${idx}`,
            sessionId: item?.sessionId || 'default-session',
            agentType: item?.agentType || 'general',
            status: 'failed',
            error: err?.message || String(err),
            executionTimeMs: 0,
            timestamp: Date.now(),
          };
        }
      }
    };

    const pool = [];
    const poolSize = Math.min(concurrency, tasks.length);
    for (let i = 0; i < poolSize; i++) {
      pool.push(worker());
    }
    await Promise.all(pool);

    const durationMs = Date.now() - startTime;
    const completed = results.filter((r) => r && r.success).length;
    const failed = results.length - completed;

    return {
      success: failed === 0,
      batchId,
      total: results.length,
      completed,
      failed,
      executionTimeMs: durationMs,
      results,
    };
  }

  // ── Universal Entry Dispatcher ────────────────────────────────────────────

  /**
   * Dispatch single or parallel sub-agent tasks dynamically.
   */
  async runSubAgent(payload) {
    if (!payload) {
      throw new Error('runSubAgent: payload is required');
    }

    // Direct array of tasks -> run in parallel
    if (Array.isArray(payload)) {
      return this.runParallel(payload);
    }

    // Object containing `tasks` array -> run in parallel
    if (Array.isArray(payload.tasks)) {
      return this.runParallel(payload.tasks, payload.options || {});
    }

    // Plain string prompt -> convert to single task
    if (typeof payload === 'string') {
      return this.runSingle({ task: payload, agentType: 'planner' });
    }

    // Single task object
    return this.runSingle(payload, payload.options || {});
  }
}

// Global Singleton Management
let _instance = null;

function getSubAgentManager(options = {}) {
  if (!_instance) {
    _instance = new SubAgentManager(options);
  }
  return _instance;
}

function setSubAgentManager(mgr) {
  _instance = mgr;
}

module.exports = {
  SubAgentManager,
  getSubAgentManager,
  setSubAgentManager,
  AGENT_ROLES,
  DEFAULT_CONFIG,
};
