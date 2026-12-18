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

import {BaseCommand} from '../../../utils/base-command.js';
import {getGitRemoteHelperPath} from '../../../git-remote/get-path.js';
import {
  toPosixShellPath,
  toPowerShellPath
} from '../../../git-remote/shell-paths.js';

const PATH_COMMENT = '# Add CFS git-remote helper to PATH';

export default class CfsPackageGitRemoteSetup extends BaseCommand<
  typeof CfsPackageGitRemoteSetup
> {
  // The output is meant to be sourced by the shell or appended to a
  // profile, so the inherited --format, --verbose, --quiet and --json
  // flags would only silence or alter it. Drop them for this command.
  // The cast only satisfies the static side of BaseCommand; BaseCommand
  // reads `flags.format` and `flags.quiet` as undefined, i.e. falsy.
  static baseFlags = {} as (typeof BaseCommand)['baseFlags'];
  static enableJsonFlag = false;

  static flags = {
    zsh: Flags.boolean({
      description: 'Output configuration script for zsh shell.',
      exclusive: ['bash', 'powershell']
    }),
    bash: Flags.boolean({
      description: 'Output configuration script for bash shell.',
      exclusive: ['zsh', 'powershell']
    }),
    powershell: Flags.boolean({
      description: 'Output configuration script for PowerShell.',
      exclusive: ['bash', 'zsh']
    })
  };

  static description =
    'Helper command to configure shell to consume CFS packages via cfspkg custom git transport.\n\n' +
    'The command can be used in two ways, both of which print to stdout:\n\n' +
    '  Without flags: prints the raw path to the directory containing the git-remote helper.\n' +
    '  Use it to add the helper to your PATH manually.\n\n' +
    '  With a shell flag (--bash, --zsh, --powershell): prints a configuration script for that\n' +
    '  shell that adds the git-remote helper directory to your PATH.\n\n' +
    'Using the configuration scripts:\n\n' +
    '  bash:\n' +
    '    # one-time\n' +
    '    source <(cfsutil pkg git-remote setup --bash)\n' +
    '    # permanent\n' +
    '    cfsutil pkg git-remote setup --bash >> ~/.bashrc\n' +
    '    # or, for login shells: append to the first existing login file\n' +
    '    for f in ~/.bash_profile ~/.bash_login ~/.profile; do [ -f "$f" ] && break; done\n' +
    '    cfsutil pkg git-remote setup --bash >> "$f"\n\n' +
    '  zsh:\n' +
    '    # one-time\n' +
    '    source <(cfsutil pkg git-remote setup --zsh)\n' +
    '    # permanent\n' +
    '    cfsutil pkg git-remote setup --zsh >> ~/.zshrc\n\n' +
    '  cmd (Windows):\n' +
    '    # Step 1: Get the git-remote helper path\n' +
    '    cfsutil pkg git-remote setup\n' +
    '    # Step 2a: One-time (current session only) - use the path from step 1\n' +
    '    set PATH=<path-from-step-1>;%PATH%\n' +
    '    # Step 2b: Permanent: add the path from step 1 to your user PATH\n' +
    '    # using the Windows Environment Variables settings. Keep existing entries.\n\n' +
    '  powershell (Windows):\n' +
    '    # one-time (current session only)\n' +
    '    cfsutil pkg git-remote setup --powershell | Out-String | Invoke-Expression\n' +
    '    # permanent (add to PowerShell profile)\n' +
    '    $d = [IO.Path]::GetDirectoryName($PROFILE)\n' +
    '    [IO.Directory]::CreateDirectory($d) | Out-Null\n' +
    '    if (!(Test-Path -LiteralPath $PROFILE)) {\n' +
    '      [IO.File]::WriteAllBytes($PROFILE, [byte[]](0xEF,0xBB,0xBF))\n' +
    '    }\n' +
    '    cfsutil pkg git-remote setup --powershell | Add-Content -LiteralPath $PROFILE';

  async run(): Promise<void> {
    const {flags} = this;

    const exclusiveFlagNames = ['zsh', 'bash', 'powershell'] as const;
    const activeFlag = exclusiveFlagNames.find((name) => flags[name]);

    const helperPath = getGitRemoteHelperPath();

    // The leading blank line keeps the comment from being joined to
    // the last line of a profile that has no trailing newline.
    switch (activeFlag) {
      case 'zsh':
      case 'bash':
        this.log('');
        this.log(PATH_COMMENT);
        this.log(
          `export PATH="${toPosixShellPath(helperPath)}:$PATH"`
        );
        return;
      case 'powershell':
        this.log('');
        this.log(PATH_COMMENT);
        this.log(
          `$env:PATH = "${toPowerShellPath(helperPath)};$env:PATH"`
        );
        return;
      default:
        this.log(helperPath);
        return;
    }
  }
}
