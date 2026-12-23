import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  activityLocation,
  rowKey,
  workspaceRequestCount,
  workspaceRunCount,
  workspacesOf,
} from '../src/core/workspaces';
import type { MobileRemoteHello } from '../src/core/shared';

const baseHello = (): MobileRemoteHello => ({
  protocol: 1,
  desktop: { name: 'Desk', version: '0.3.89', language: 'ja' },
  device: { id: 'dev-1', name: 'Phone' },
  agents: [{ id: 'codex', name: 'Codex', available: true }],
  vaults: [
    { scopeId: 'v1', name: 'Notes', workspaces: ['Work'] },
    { scopeId: 'v2', name: 'Code', workspaces: ['Work'] },
    { scopeId: 'v3', name: 'Loose', workspaces: [] },
  ],
  activity: { runs: [], requests: [] },
});

test('workspacesOf uses desktop workspaces and collects unassigned vaults', () => {
  const hello: MobileRemoteHello = {
    ...baseHello(),
    iroriAgent: { scopeId: 'irori-1', ready: true },
    workspaces: [
      { id: 'ws-1', name: 'Work', scopeIds: ['v1', 'v2'], iroriAgentReady: true },
      { id: 'ws-2', name: 'Empty', scopeIds: [], iroriAgentReady: false },
    ],
    activity: {
      runs: [
        { runId: 'r1', scopeId: 'irori-1', workspaceId: 'ws-1', conversationId: 'c1' },
        { runId: 'r2', scopeId: 'v1', conversationId: 'c2' },
      ],
      requests: [
        {
          requestId: 'req-1',
          runId: 'r1',
          scopeId: 'irori-1',
          workspaceId: 'ws-1',
          conversationId: 'c1',
          type: 'permission',
          text: 'Allow?',
        },
      ],
    },
  };

  const result = workspacesOf(hello);
  assert.equal(result.workspaces.length, 2);
  assert.equal(result.workspaces[0].virtual, false);
  assert.equal(result.workspaces[0].iroriAgentSupported, true);
  assert.equal(result.workspaces[0].iroriAgentReady, true);
  assert.deepEqual(
    result.workspaces[0].vaults.map((v) => v.scopeId),
    ['v1', 'v2'],
  );
  assert.equal(result.workspaces[1].iroriAgentReady, false);
  assert.deepEqual(
    result.unassignedVaults.map((v) => v.scopeId),
    ['v3'],
  );

  assert.equal(workspaceRunCount(result.workspaces[0], hello.activity, 'irori-1'), 2);
  assert.equal(workspaceRunCount(result.workspaces[1], hello.activity, 'irori-1'), 0);
  assert.equal(workspaceRequestCount(result.workspaces[0], hello.activity, 'irori-1'), 1);

  assert.equal(activityLocation(hello.activity.runs[0], hello), 'Work · irori agent');
  assert.equal(activityLocation(hello.activity.runs[1], hello), 'Notes');
});

test('workspacesOf falls back to virtual workspaces on older desktops', () => {
  const hello = baseHello();
  const result = workspacesOf(hello);
  assert.equal(result.workspaces.length, 1);
  assert.equal(result.workspaces[0].id, 'name:Work');
  assert.equal(result.workspaces[0].name, 'Work');
  assert.equal(result.workspaces[0].virtual, true);
  assert.equal(result.workspaces[0].iroriAgentSupported, false);
  assert.equal(result.workspaces[0].iroriAgentReady, false);
  assert.deepEqual(
    result.workspaces[0].vaults.map((v) => v.scopeId),
    ['v1', 'v2'],
  );
  assert.deepEqual(
    result.unassignedVaults.map((v) => v.scopeId),
    ['v3'],
  );
});

test('rowKey separates irori agent histories per workspace', () => {
  assert.equal(rowKey('v1'), 'v1');
  assert.equal(rowKey('irori', 'ws-1'), 'irori:ws-1');
  assert.notEqual(rowKey('irori', 'ws-1'), rowKey('irori', 'ws-2'));
});
