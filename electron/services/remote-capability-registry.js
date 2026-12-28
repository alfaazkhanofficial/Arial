'use strict';

/**
 * Central Remote Capability Bridge for ARIAL.
 * Declares every PC-side capability exposed to ARIAL Remote with its
 * permission requirements, approval policy, and real PC implementation.
 */

const BLOCKED_MODULES = [
  { id: 'shell-runner', reason: 'Unrestricted OS shell execution is blocked from remote devices.' },
  { id: 'key-store', reason: 'Raw API keys and provider credentials never leave the Windows PC.' },
  { id: 'facelock-manager', reason: 'Biometric Face Lock stays local to the Windows webcam.' },
  { id: 'gesture-control', reason: 'Air-gesture motor control requires local desktop camera tracking.' },
];

function buildCapabilityRegistry({
  getComputerManager,
  getFileMemoryService,
  getConfiguredProviders,
  webSearchFn,
}) {
  return [
    {
      id: 'pc.status',
      action: 'status',
      module: 'remote-server / active-character / computer-manager',
      permission: null,
      requiresApproval: false,
      cancellable: false,
      available: true,
    },
    {
      id: 'pc.computer.run',
      action: 'computer:run',
      module: 'computer-manager',
      permission: 'aiExecution',
      requiresApproval: false,
      cancellable: true,
      available: () => Boolean(getComputerManager()?.runTask || getComputerManager()?.run),
    },
    {
      id: 'pc.computer.stop',
      action: 'computer:stop',
      module: 'computer-manager',
      permission: 'aiExecution',
      requiresApproval: false,
      cancellable: false,
      available: () => Boolean(getComputerManager()?.stop),
    },
    {
      id: 'pc.memory.list',
      action: 'memory:list',
      module: 'file-memory',
      permission: 'aiExecution',
      requiresApproval: false,
      cancellable: false,
      available: () => Boolean(getFileMemoryService()?.store?.scan),
    },
    {
      id: 'pc.memory.write',
      action: 'memory:write',
      module: 'file-memory',
      permission: 'aiExecution',
      requiresApproval: false,
      cancellable: false,
      available: () => Boolean(getFileMemoryService()?.store?.write),
    },
    {
      id: 'pc.web.search',
      action: 'web:search',
      module: 'web-search',
      permission: 'aiExecution',
      requiresApproval: false,
      cancellable: false,
      available: () => typeof webSearchFn === 'function' && Boolean(getConfiguredProviders),
    },
    {
      id: 'pc.system.lock',
      action: 'system:lock',
      module: 'os-lock',
      permission: 'systemControl',
      requiresApproval: true,
      cancellable: false,
      available: true,
    },
    {
      id: 'pc.voice.turn',
      action: 'voice:turn',
      module: 'ai-orchestrator + computer-manager + voice-tts',
      permission: 'aiExecution',
      requiresApproval: false,
      cancellable: true,
      available: true,
    },
  ];
}

module.exports = {
  BLOCKED_MODULES,
  buildCapabilityRegistry,
};
