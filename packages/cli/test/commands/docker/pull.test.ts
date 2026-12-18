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
import type {CfsApiClient} from 'cfs-lib';
import {extractRegistryAndRepoName} from 'cfs-lib';

import {dockerPullDeps} from '../../../dist/commands/docker/pull.js';

/**
 * Feature: Docker Pull Command
 *
 * Tests cover:
 * - extractRegistryAndRepoName: pure function, unit tested directly
 * - Command flag/argument validation via @oclif/test
 * - Docker pull command flow branches via mocked dependencies
 */

describe('extractRegistryAndRepoName', () => {
  describe('ADI Cloudsmith images', () => {
    it('strips https:// before parsing', () => {
      const result = extractRegistryAndRepoName(
        'https://docker.cloudsmith.io/adi/codefusion-restricted/image:1.0'
      );
      expect(result.registry).to.equal('docker.cloudsmith.io');
      expect(result.repo).to.equal(
        'docker.cloudsmith.io/adi/codefusion-restricted/image'
      );
    });

    it('strips http:// before parsing', () => {
      const result = extractRegistryAndRepoName(
        'http://docker.cloudsmith.io/adi/codefusion-restricted/image:1.0'
      );
      expect(result.registry).to.equal('docker.cloudsmith.io');
      expect(result.repo).to.equal(
        'docker.cloudsmith.io/adi/codefusion-restricted/image'
      );
    });

    it('strips digest (@sha256:...) before parsing', () => {
      const result = extractRegistryAndRepoName(
        'docker.cloudsmith.io/adi/codefusion-restricted/image@sha256:abc123def456'
      );
      expect(result.registry).to.equal('docker.cloudsmith.io');
      expect(result.repo).to.equal(
        'docker.cloudsmith.io/adi/codefusion-restricted/image'
      );
    });
  });

  describe('non-ADI registries', () => {
    it('returns registry and full repo for non-ADI images', () => {
      const result = extractRegistryAndRepoName(
        'myregistry.example.com/myorg/myimage:1.0'
      );
      expect(result.registry).to.equal('myregistry.example.com');
      expect(result.repo).to.equal(
        'myregistry.example.com/myorg/myimage'
      );
    });

    it('strips tag from non-ADI image', () => {
      const result = extractRegistryAndRepoName(
        'ghcr.io/org/repo/image:v2.3.1'
      );
      expect(result.registry).to.equal('ghcr.io');
      expect(result.repo).to.equal('ghcr.io/org/repo/image');
    });

    it('handles image with no tag', () => {
      const result = extractRegistryAndRepoName(
        'myregistry.example.com/myimage'
      );
      expect(result.registry).to.equal('myregistry.example.com');
      expect(result.repo).to.equal('myregistry.example.com/myimage');
    });

    it('does not treat port number as a tag separator', () => {
      // The colon in "registry:5000" comes before the last slash, so it is not a tag
      const result = extractRegistryAndRepoName(
        'myregistry.example.com:5000/myimage:latest'
      );
      expect(result.registry).to.equal('myregistry.example.com:5000');
      expect(result.repo).to.equal(
        'myregistry.example.com:5000/myimage'
      );
    });
  });

  describe('edge cases', () => {
    it('trims leading and trailing whitespace', () => {
      const result = extractRegistryAndRepoName(
        '  docker.cloudsmith.io/adi/repo/image:tag  '
      );
      expect(result.registry).to.equal('docker.cloudsmith.io');
    });
  });
});

describe('docker:pull command', () => {
  describe('argument validation', () => {
    it('errors when the image argument is missing', async () => {
      const {error} = await runCommand(['docker:pull'], {root: '..'});
      expect(error?.message).to.match(/Missing 1 required arg/);
    });
  });

  describe('help', () => {
    it('displays the command description and flags', async () => {
      const {stdout} = await runCommand(['help', 'docker:pull'], {
        root: '..'
      });
      expect(stdout).to.contain('Pull a Docker image');
      expect(stdout).to.contain('--update');
      expect(stdout).to.contain('--nocredential');
      expect(stdout).to.contain('--quiet');
    });
  });

  describe('run flow', () => {
    const image =
      'docker.cloudsmith.io/adi/codefusion-restricted/image:1.0';
    const mockApiClient = {isAnonymous: false} as CfsApiClient;
    let pulled = false;
    let credentialLookups = 0;
    let quietSeenByCreds: boolean | undefined;
    let quietSeenByPull: boolean | undefined;
    const originalDeps = {
      extractRegistryAndRepoName:
        dockerPullDeps.extractRegistryAndRepoName,
      getContainerUtility: dockerPullDeps.getContainerUtility,
      containerImageExists: dockerPullDeps.containerImageExists,
      getApiClient: dockerPullDeps.getApiClient,
      getCredentials: dockerPullDeps.getCredentials,
      pullImage: dockerPullDeps.pullImage
    };

    beforeEach(() => {
      pulled = false;
      credentialLookups = 0;
      quietSeenByCreds = undefined;
      quietSeenByPull = undefined;
      dockerPullDeps.extractRegistryAndRepoName = () => ({
        registry: 'docker.cloudsmith.io',
        repo: 'docker.cloudsmith.io/adi/codefusion-restricted/image'
      });
      dockerPullDeps.getContainerUtility = async () => 'docker';
      dockerPullDeps.containerImageExists = async () => false;
      dockerPullDeps.getApiClient = async () => mockApiClient;
      dockerPullDeps.getCredentials = async () => undefined;
      dockerPullDeps.pullImage = async () => undefined;
    });

    afterEach(() => {
      dockerPullDeps.extractRegistryAndRepoName =
        originalDeps.extractRegistryAndRepoName;
      dockerPullDeps.getContainerUtility =
        originalDeps.getContainerUtility;
      dockerPullDeps.containerImageExists =
        originalDeps.containerImageExists;
      dockerPullDeps.getApiClient = originalDeps.getApiClient;
      dockerPullDeps.getCredentials = originalDeps.getCredentials;
      dockerPullDeps.pullImage = originalDeps.pullImage;
    });

    it('gives a clear error when no container utility is found', async () => {
      dockerPullDeps.getContainerUtility = async () =>
        undefined as never;
      const {error} = await runCommand(['docker:pull', image], {
        root: '..'
      });
      expect(error?.message).to.match(/No container utility found/);
    });

    it('skips pull when image exists and --update is not provided', async () => {
      dockerPullDeps.containerImageExists = async () => true;
      dockerPullDeps.pullImage = async () => {
        throw new Error(
          'pull should not run when image exists without --update'
        );
      };
      const {stdout} = await runCommand(['docker:pull', image], {
        root: '..'
      });
      expect(stdout).to.contain(
        `Image ${image} already exists locally. Use --update flag to force pull.`
      );
    });

    it('runs pull when image exists and --update is provided', async () => {
      dockerPullDeps.containerImageExists = async () => true;
      dockerPullDeps.pullImage = async () => {
        pulled = true;
      };
      await runCommand(['docker:pull', image, '--update'], {
        root: '..'
      });
      expect(pulled).to.equal(true);
    });

    it('skips credential lookup when --nocredential is set', async () => {
      dockerPullDeps.getCredentials = async () => {
        credentialLookups++;
        return undefined;
      };
      dockerPullDeps.pullImage = async (options) => {
        expect(options.creds).to.equal(undefined);
      };
      await runCommand(['docker:pull', image, '--nocredential'], {
        root: '..'
      });
      expect(credentialLookups).to.equal(0);
    });

    it('suppresses missing-credential log output with --quiet', async () => {
      dockerPullDeps.getCredentials = async (
        _repo,
        apiClient,
        quiet
      ) => {
        expect(apiClient).to.equal(mockApiClient);
        quietSeenByCreds = quiet;
        return undefined;
      };
      dockerPullDeps.pullImage = async (options) => {
        quietSeenByPull = options.quiet;
      };
      const {stdout} = await runCommand(
        ['docker:pull', image, '--quiet'],
        {
          root: '..'
        }
      );
      expect(quietSeenByCreds).to.equal(true);
      expect(quietSeenByPull).to.equal(true);
      expect(stdout).not.to.contain(
        'No credentials available for registry'
      );
    });
  });
});
