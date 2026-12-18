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
import {Flags} from '@oclif/core';
import {getAiToolsPlugin} from 'cfs-lib';
import {
  AiCommandResult,
  CfsAiCompatibilityReport,
  CfsAiCompatMemoryIssue,
  CfsAiCompatOperatorIssue,
  CfsAiCompatUnsupportedTypeIssue,
  SocAi
} from 'cfs-types';

import {
  ensureOrTryInferCoreFlags,
  getAndEnsureDataModel,
  getModelFormat
} from '../../utils/ai-command-utils.js';
import {BaseAiCommand} from '../../utils/base-ai-command.js';
import {getDataModelManager} from '../../utils/data-model-manager.js';
import {getPackageManager} from '../../utils/package-manager.js';
import {RecoverableError} from '../../utils/recoverable-error.js';
import {
  getCfsaiPath,
  getVersionFromConfig
} from '../../utils/utils.js';

export default class Compat extends BaseAiCommand<
  typeof Compat,
  CfsAiCompatibilityReport
> {
  static useResponseEnvelope = true;

  static description = `Analyze model compatibility with target SoC and core.`;

  static examples: string[] = [
    '<%= config.bin %> <%= command.id %> --soc MAX32690 --core CM4 --model PATH_TO_MODEL'
  ];

  static flags = {
    soc: Flags.string({
      char: 's',
      summary: 'Target SoC',
      required: false
    }),
    package: Flags.string({
      char: 'p',
      summary: 'SoC Package',
      required: false
    }),
    core: Flags.string({
      char: 'c',
      summary: 'Target core',
      required: false
    }),
    acc: Flags.string({
      char: 'a',
      summary: 'Target accelerator',
      required: false
    }),
    model: Flags.string({
      char: 'm',
      summary: 'Path or URL to the model file',
      required: false
    }),
    'report-file': Flags.string({
      name: 'report-file',
      summary: 'Path to output JSON report file',
      required: false
    }),
    'search-path': Flags.string({
      char: 'x',
      summary:
        'Additional search path for templates and data models. Can be used multiple times',
      multiple: true
    }),
    'ignore-cache': Flags.boolean({
      name: 'ignore-cache',
      summary: 'Bypass cache and fetch latest remote files'
    }),
    dataset: Flags.string({
      char: 'd',
      summary:
        'Path or URL to the dataset file to use for compatibility analysis',
      required: false
    })
  };

  private formatBriefIssues(
    memoryIssues: CfsAiCompatMemoryIssue[],
    operatorIssues: CfsAiCompatOperatorIssue[],
    unsupportedTypeIssues: CfsAiCompatUnsupportedTypeIssue[]
  ): void {
    for (const issue of memoryIssues) {
      this.log(
        `Memory issue: ${issue.type} - ${issue.memory_type} memory`
      );
    }

    for (const issue of operatorIssues) {
      this.log(
        `Unsupported operator: ${issue.operator} in Layer(s) ${issue.layers.join(', ')}`
      );
    }

    for (const issue of unsupportedTypeIssues) {
      this.log(
        `Unsupported type: ${issue.data_type} in Layer(s) ${issue.layers.join(', ')}`
      );
    }

    this.log('\nRun with -v flag for detailed information.');
  }

  private logMemoryIssueDetails(issue: CfsAiCompatMemoryIssue): void {
    if (issue.detailed_info) {
      this.log(`Technical Details: ${issue.detailed_info}`);
    }

    if (issue.recommendations && issue.recommendations.length > 0) {
      this.log('Optimization Strategies:');
      for (let i = 0; i < issue.recommendations.length; i++) {
        const rec = issue.recommendations[i];
        const refText = rec.reference
          ? `\nReference: ${rec.reference}`
          : '';
        this.log(`${i + 1}. ${rec.method}${refText}`);
      }
    }

    if (
      issue.optimization_opportunities &&
      issue.optimization_opportunities.length > 0
    ) {
      this.log('Optimization Opportunities:');
      for (const opp of issue.optimization_opportunities) {
        this.log(
          `  - Layer ${opp.layer_index} (${opp.operation_type}): ${opp.optimization_method} ` +
            `- Potential savings: ${opp.potential_savings_kb} KB (Priority: ${opp.priority})`
        );
      }
    }
  }

  private formatVerboseIssues(
    memoryIssues: CfsAiCompatMemoryIssue[],
    operatorIssues: CfsAiCompatOperatorIssue[],
    unsupportedTypeIssues: CfsAiCompatUnsupportedTypeIssue[]
  ): void {
    if (memoryIssues.length > 0) {
      this.log(`Memory Constraint Issues (${memoryIssues.length}):`);
      this.log('Memory requirements exceed hardware limitations');

      for (const issue of memoryIssues) {
        this.log(
          `[${issue.severity.toUpperCase()}] ${issue.type} - ${issue.memory_type} memory`
        );
        this.logMemoryIssueDetails(issue);
      }

      this.log('');
    }

    if (operatorIssues.length > 0) {
      this.log(`Unsupported Operators (${operatorIssues.length}):`);

      for (const issue of operatorIssues) {
        const layers = issue.layers.join(', ');
        const alternativeText =
          issue.suggested_alternative &&
          issue.suggested_alternative !== 'None'
            ? ` may be swapped for ${issue.suggested_alternative}`
            : ' no hardware-compatible alternative identified';
        this.log(
          `[${issue.severity.toUpperCase()}] ${issue.operator} in Layer(s) ${layers}.${alternativeText}`
        );
      }

      this.log('');
    }

    if (unsupportedTypeIssues.length > 0) {
      this.log(
        `Unsupported Data Types (${unsupportedTypeIssues.length}):`
      );

      for (const issue of unsupportedTypeIssues) {
        const layers = issue.layers.join(', ');
        this.log(
          `[${issue.severity.toUpperCase()}] ${issue.operation_type} operation uses ${issue.data_type} in Layer(s) ${layers}`
        );
      }
    }
  }

  protected formatData(data: CfsAiCompatibilityReport): void {
    const memoryIssues = data.memory_issues ?? [];
    const unsupportedTypeIssues = data.unsupported_types ?? [];

    // Blocking issues decide the pass/fail verdict. Operators that the
    // compiler pushed to the Host DSP still execute, so they are reported
    // separately as informational notes and never fail the model.
    const operatorIssues: CfsAiCompatOperatorIssue[] = [];
    const pushedToHostIssues: CfsAiCompatOperatorIssue[] = [];

    for (const issue of data.operator_issues ?? []) {
      if (issue.type === 'pushed to host') {
        pushedToHostIssues.push(issue);
      } else {
        operatorIssues.push(issue);
      }
    }

    const totalIssues =
      memoryIssues.length +
      operatorIssues.length +
      unsupportedTypeIssues.length;

    if (totalIssues === 0) {
      this.log('Model compatibility checks pass.');
    }

    if (totalIssues > 0) {
      this.log(
        `\nModel incompatible - (${totalIssues}) issues identified:\n`
      );

      if (!this.flags.verbose) {
        this.formatBriefIssues(
          memoryIssues,
          operatorIssues,
          unsupportedTypeIssues
        );
      } else {
        this.formatVerboseIssues(
          memoryIssues,
          operatorIssues,
          unsupportedTypeIssues
        );
      }
    }

    if (pushedToHostIssues.length > 0) {
      this.log(
        `\nOperators pushed to Host (${pushedToHostIssues.length}) - these run on the DSP instead of the NPU:`
      );
      for (const issue of pushedToHostIssues) {
        const suggestion =
          issue.suggested_alternative &&
          issue.suggested_alternative !== 'None'
            ? issue.suggested_alternative
            : 'Switch to NPU friendly Operator';
        this.log(
          `   Pushed to Host: ${issue.operator} Layer(s) ${issue.layers.join(',')}. Suggested: ${suggestion}.`
        );
      }
    }
  }

  async run(): Promise<AiCommandResult<CfsAiCompatibilityReport>> {
    const {flags, config} = this;
    const warnings: string[] = [];

    if (flags.acc) {
      throw new RecoverableError(
        'Accelerators are not currently supported',
        {
          suggestion: 'Remove the --acc flag'
        }
      );
    }

    // validate inputs
    if (!flags.soc || !flags.model) {
      throw new RecoverableError('--soc and --model are required', {
        suggestion:
          'Provide both required flags to check model compatibility',
        example: 'cfsutil ai compat --soc MAX32690 --model <model>'
      });
    }

    const packageManager = await getPackageManager({
      acceptUndefined: true
    });

    const aiPlugin = getAiToolsPlugin(
      await getCfsaiPath(config),
      getVersionFromConfig(config),
      packageManager
    );

    const dmManager = await getDataModelManager(
      config,
      packageManager,
      flags['search-path']
    );

    if (!flags.package) {
      flags.package = await dmManager.getFirstPackageIdForSoc(
        flags.soc
      );
      if (!flags.package) {
        throw new RecoverableError(
          `No packages found for SoC '${flags.soc}'`,
          {
            suggestion:
              'Verify the SoC name is correct or required package is available',
            run: `cfsutil socs list`,
            code: 'SOC_PACKAGE_NOT_FOUND'
          }
        );
      }
    }

    const dataModel = await getAndEnsureDataModel(
      flags.soc,
      flags.package,
      dmManager
    );

    ensureOrTryInferCoreFlags(flags, dataModel, warnings);

    this.telemetryMetadata = {
      soc: flags.soc,
      core: flags.core,
      modelFormat: getModelFormat(flags.model)
    };

    const ai: SocAi | undefined = aiPlugin.getAIDataFromSOCModel(
      dataModel,
      flags.soc,
      flags.package,
      flags.core,
      flags.acc
    );
    if (!ai) {
      throw new RecoverableError(
        `AI data not found for SoC '${flags.soc}', Core '${flags.core}'${flags.acc ? `, Acc '${flags.acc}'` : ''}`,
        {
          suggestion: 'Verify --core is valid for this SoC',
          run: `cfsutil socs info ${flags.soc} --cores`,
          code: 'AI_TARGET_NOT_FOUND'
        }
      );
    }

    const output = await aiPlugin.runCompat(ai, flags.model, {
      reportFile: flags['report-file'],
      ignoreCache: flags['ignore-cache'],
      dataset: flags.dataset
    });

    return this.handleResult(output, warnings);
  }
}
