/**
 *
 * Copyright (c) 2026 Analog Devices, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 *
 */

import {expect} from 'chai';
import {runCommand} from '@oclif/test';
import {execFileSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {
  assertSuccessEnvelopeData,
  assertValidEnvelope
} from '../../utils/assert-json-envelope.js';

/**
 * Test suite for tasks:list command.
 *
 * Tests cover:
 * - Listing all tasks for a workspace
 * - Filtering tasks by project
 * - Verbose output showing command details
 * - Error handling for invalid workspace
 * - Error handling for workspace with no tasks
 */

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Path to test fixture workspace containing sample tasks
const testWorkspacePath = path.resolve(
  __dirname,
  '..',
  '..',
  'fixtures',
  'tasks-workspace'
);
const project1Path = path.join(testWorkspacePath, 'project1');
const cliRootPath = path.resolve(__dirname, '..', '..', '..');
const cliDevEntryPoint = path.join(cliRootPath, 'bin', 'dev.js');

describe('tasks:list', () => {
  describe('list all tasks for workspace', () => {
    it('lists all tasks from multiple projects', async () => {
      const {stdout} = await runCommand(
        ['tasks:list', '--workspace', testWorkspacePath],
        {
          root: '..'
        }
      );
      // Should show tasks from both project1 and project2
      expect(stdout).to.contain('Tasks for workspace');
      expect(stdout).to.contain('=== Project: project1 ===');
      expect(stdout).to.contain('=== Project: project2 ===');
      expect(stdout).to.contain('Build');
      expect(stdout).to.contain('Clean');
      expect(stdout).to.contain('Test');
      expect(stdout).to.contain('Build_NPM');
      expect(stdout).to.contain('Lint');
    });

    it('lists tasks with verbose output showing commands', async () => {
      const {stdout} = await runCommand(
        ['tasks:list', '--workspace', testWorkspacePath, '--verbose'],
        {
          root: '..'
        }
      );
      expect(stdout).to.contain('Tasks for workspace');
      expect(stdout).to.contain('Command:');
      expect(stdout).to.contain('make build');
      expect(stdout).to.contain('npm run build');
    });

    it("appends a task's args to the command in verbose output", async () => {
      const {stdout} = await runCommand(
        [
          'tasks:list',
          '--workspace',
          testWorkspacePath,
          '--project',
          'project1',
          '--verbose'
        ],
        {
          root: '..'
        }
      );
      expect(stdout).to.contain('Flash_with_Args');
      // The args are appended to the command, including the value that
      // contains a space, so they appear on the Command line.
      expect(stdout).to.match(
        /Command:.*flash.*--image BASE_IMAGE2.*--jlink-path c:\/Program Files\/SEGGER\/JLink_V928.*--soc ae822/
      );
    });

    it('infers the project when workspace points to a project path', async () => {
      const {stdout} = await runCommand(
        ['tasks:list', '--workspace', project1Path],
        {
          root: '..'
        }
      );
      expect(stdout).to.contain(
        `Tasks for workspace "${project1Path}"`
      );
      expect(stdout).to.contain('=== Project: project1 ===');
      expect(stdout).to.contain('Build');
      expect(stdout).to.contain('Clean');
      expect(stdout).to.contain('Test');
      expect(stdout).not.to.contain('=== Project: project2 ===');
    });

    it('infers the project from cwd when no workspace flag is provided', () => {
      const stdout = execFileSync(
        process.execPath,
        ['--import', 'tsx', cliDevEntryPoint, 'tasks:list'],
        {
          cwd: project1Path,
          env: process.env,
          encoding: 'utf8'
        }
      );

      expect(stdout).to.contain(
        `Tasks for workspace "${project1Path}"`
      );
      expect(stdout).to.contain('=== Project: project1 ===');
      expect(stdout).to.contain('Build');
      expect(stdout).to.contain('Clean');
      expect(stdout).to.contain('Test');
      expect(stdout).not.to.contain('=== Project: project2 ===');
    });
  });

  describe('filter tasks by project', () => {
    it('lists only tasks for the specified project', async () => {
      const {stdout} = await runCommand(
        [
          'tasks:list',
          '--workspace',
          testWorkspacePath,
          '--project',
          'project1'
        ],
        {
          root: '..'
        }
      );
      expect(stdout).to.contain('=== Project: project1 ===');
      expect(stdout).to.contain('Build');
      expect(stdout).to.contain('Clean');
      expect(stdout).to.contain('Test');
      // Should not contain project2 tasks
      expect(stdout).not.to.contain('=== Project: project2 ===');
      expect(stdout).not.to.contain('Build_NPM');
      expect(stdout).not.to.contain('Lint');
    });

    it('lists only tasks for project2', async () => {
      const {stdout} = await runCommand(
        [
          'tasks:list',
          '--workspace',
          testWorkspacePath,
          '--project',
          'project2'
        ],
        {
          root: '..'
        }
      );
      expect(stdout).to.contain('=== Project: project2 ===');
      expect(stdout).to.contain('Build_NPM');
      expect(stdout).to.contain('Lint');
      // Should not contain project1 tasks
      expect(stdout).not.to.contain('=== Project: project1 ===');
      expect(stdout).not.to.contain('Clean');
      expect(stdout).not.to.contain('Test');
    });
  });

  describe('error handling', () => {
    it('shows error when workspace cwd is not a valid CFS workspace', async () => {
      const {error} = await runCommand(['tasks:list'], {
        root: '..'
      });
      expect(error?.message).to.contain(
        'Please ensure this is a valid workspace folder'
      );
    });

    it('shows error when workspace does not exist', async () => {
      const {error} = await runCommand(
        [
          'tasks:list',
          '--workspace',
          path.resolve(__dirname, 'nonexistent-workspace')
        ],
        {
          root: '..'
        }
      );
      expect(error?.message).to.contain(
        ' Please ensure this is a valid workspace folder'
      );
    });

    it('shows error when project filter matches no tasks', async () => {
      const {error} = await runCommand(
        [
          'tasks:list',
          '--workspace',
          testWorkspacePath,
          '--project',
          'nonexistent-project'
        ],
        {
          root: '..'
        }
      );
      expect(error?.message).to.contain('No project with the name');
    });
  });

  describe('task sorting and formatting', () => {
    it('tasks are sorted alphabetically within each project', async () => {
      const {stdout} = await runCommand(
        ['tasks:list', '--workspace', testWorkspacePath],
        {
          root: '..'
        }
      );
      // Check that tasks appear in alphabetical order
      const buildIndex = stdout.indexOf('Build');
      const cleanIndex = stdout.indexOf('Clean');
      const testIndex = stdout.indexOf('Test');

      expect(buildIndex).to.be.lessThan(cleanIndex);
      expect(cleanIndex).to.be.lessThan(testIndex);
    });

    it('shows workspace and project info in output header', async () => {
      const {stdout} = await runCommand(
        [
          'tasks:list',
          '--workspace',
          testWorkspacePath,
          '--project',
          'project1'
        ],
        {
          root: '..'
        }
      );
      expect(stdout).to.match(
        /Tasks for workspace .* and project "project1"/
      );
    });
  });

  describe('platform-specific commands', () => {
    let workspaceDir: string;

    // The same command for every OS so the expectations hold on any host.
    const osCommands = {
      windows: {command: 'os-cmd'},
      osx: {command: 'os-cmd'},
      linux: {command: 'os-cmd'}
    };

    beforeEach(() => {
      workspaceDir = mkdtempSync(
        path.join(os.tmpdir(), 'cfs-tasks-list-os-')
      );
      mkdirSync(path.join(workspaceDir, '.cfs'), {recursive: true});
      writeFileSync(
        path.join(workspaceDir, '.cfs', '.cfsworkspace'),
        '{}'
      );
      mkdirSync(path.join(workspaceDir, 'project', '.vscode'), {
        recursive: true
      });
      writeFileSync(
        path.join(
          workspaceDir,
          'project',
          '.vscode',
          'cfs.tasks.json'
        ),
        JSON.stringify({
          version: '2.0.0',
          tasks: [
            {
              // No base command at all: only OS-specific commands.
              type: 'shell',
              label: 'OsOnly',
              ...osCommands,
              args: ['--soc', 'ae822']
            },
            {
              // An empty base command counts as not set.
              type: 'shell',
              label: 'EmptyBaseOsOnly',
              command: '',
              ...osCommands
            },
            {
              // A base command takes precedence over OS-specific ones.
              type: 'shell',
              label: 'BaseAndOs',
              command: 'base-cmd',
              ...osCommands
            }
          ]
        })
      );
    });

    afterEach(() => {
      rmSync(workspaceDir, {recursive: true, force: true});
    });

    it('shows the OS-specific command of a task that has no base command', async () => {
      const {stdout} = await runCommand(
        ['tasks:list', '--workspace', workspaceDir, '--verbose'],
        {root: '..'}
      );

      expect(stdout).to.contain('OsOnly');
      // The OS command is shown with the task's args appended, not N/A.
      expect(stdout).to.contain('Command: os-cmd --soc ae822');
      expect(stdout).not.to.contain('Command: N/A');
    });

    it('resolves OS-only, empty-base and base-plus-OS commands in the JSON envelope', async () => {
      const {stdout} = await runCommand(
        [
          'tasks:list',
          '--workspace',
          workspaceDir,
          '--format',
          'json'
        ],
        {root: '..'}
      );

      const data = assertSuccessEnvelopeData<{
        tasks: {
          project: string;
          tasks: {name: string; command?: string}[];
        }[];
      }>(stdout, 'tasks list');

      const commands = Object.fromEntries(
        data.tasks
          .find((group) => group.project === 'project')!
          .tasks.map((task) => [task.name, task.command])
      );

      expect(commands.OsOnly).to.equal('os-cmd --soc ae822');
      expect(commands.EmptyBaseOsOnly).to.equal('os-cmd');
      expect(commands.BaseAndOs).to.equal('base-cmd');
    });
  });

  describe('JSON envelope', () => {
    it('returns a tasks envelope grouped by project in JSON mode', async () => {
      const {stdout} = await runCommand(
        [
          'tasks:list',
          '--workspace',
          testWorkspacePath,
          '--format',
          'json'
        ],
        {root: '..'}
      );

      const data = assertSuccessEnvelopeData<{
        tasks: {
          project: string;
          tasks: {name: string; command?: string}[];
        }[];
      }>(stdout, 'tasks list');

      const project1 = data.tasks.find(
        (group) => group.project === 'project1'
      );
      expect(project1).to.not.be.undefined;
      expect(
        project1!.tasks.map((task) => task.name)
      ).to.include.members(['Build', 'Clean', 'Test']);
    });

    it("includes a task's args in the command string in the JSON envelope", async () => {
      const {stdout} = await runCommand(
        [
          'tasks:list',
          '--workspace',
          testWorkspacePath,
          '--project',
          'project1',
          '--format',
          'json'
        ],
        {root: '..'}
      );

      const data = assertSuccessEnvelopeData<{
        tasks: {
          project: string;
          tasks: {name: string; command?: string}[];
        }[];
      }>(stdout, 'tasks list');

      const project1 = data.tasks.find(
        (group) => group.project === 'project1'
      );
      const flashTask = project1?.tasks.find(
        (task) => task.name === 'Flash_with_Args'
      );

      expect(flashTask, 'Flash_with_Args task').to.not.be.undefined;
      // The task's args are folded into the command string rather than
      // surfaced as a separate array.
      expect(flashTask!.command).to.equal(
        'flash --image BASE_IMAGE2 --jlink-path c:/Program Files/SEGGER/JLink_V928 --soc ae822'
      );
    });

    const errorCodeFor = async (args: string[]): Promise<string> => {
      const {stdout} = await runCommand(
        ['tasks:list', ...args, '--format', 'json'],
        {root: '..'}
      );
      const parsed = assertValidEnvelope(stdout);
      expect(parsed.ok).to.be.false;
      if (parsed.ok) throw new Error('expected an error envelope');
      expect(parsed.command).to.equal('tasks list');

      return parsed.errors[0].code;
    };

    it('returns the same error code for any invalid workspace path', async () => {
      const first = await errorCodeFor([
        '--workspace',
        path.join(__dirname, 'nonexistent-workspace-a')
      ]);
      const second = await errorCodeFor([
        '--workspace',
        path.join(__dirname, 'nonexistent-workspace-b')
      ]);

      expect(first).to.equal('INVALID_WORKSPACE');
      expect(second).to.equal(first);
    });

    it('returns the same error code for any unknown project', async () => {
      const first = await errorCodeFor([
        '--workspace',
        testWorkspacePath,
        '--project',
        'unknown-project-a'
      ]);
      const second = await errorCodeFor([
        '--workspace',
        testWorkspacePath,
        '--project',
        'unknown-project-b'
      ]);

      expect(first).to.equal('PROJECT_NOT_FOUND');
      expect(second).to.equal(first);
    });
  });
});
