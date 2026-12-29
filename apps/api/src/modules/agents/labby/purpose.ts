import { HttpError } from '#shared/lib';
import type { IssueRow } from '#modules/issues/service';
import { issueUrl } from '#modules/teams/ref';
import type { ProjectRow } from '#modules/projects/service';
import { listIssueDevelopmentLinks } from '#modules/git/development';

// What a person can start an agent on an issue for, other than its own work. Each follows a
// skill of VML, which the agent loads through the Labby it runs on.
export const SESSION_PURPOSES = ['review', 'qa'] as const;
export type SessionPurpose = (typeof SESSION_PURPOSES)[number];

const SKILLS: Record<SessionPurpose, string> = { review: 'fix-my-issue', qa: 'the-larry' };

const skillLines = (purpose: SessionPurpose) => [
  `Follow VML's skill ${SKILLS[purpose]}. Load it through Labby's codemode tool, with`,
  `callTool('vml::skill_load', { name: '${SKILLS[purpose]}' }), and read the files it names with`,
  'vml::skill_file. If you cannot load it, say so and stop.',
  '',
  'What the skill has you ask the person first, ask in this session, and wait for their answer.',
  'That holds for every comment and change on this issue too.',
  '',
  "VML's tools read one tracker, and the same key can be another issue's there. So use one of them",
  'with this key only after vml::linear_issue gave this very address for it. Otherwise read and',
  'write the issue with the tools of its own tracker alone.',
  '',
  'If your Labby has no upstream named vml, it reaches it through the one it lists: call',
  "vml's tools inside that upstream's own codemode tool.",
];

// The task of the first run. Members of the project can read it.
export async function purposeTask(
  purpose: SessionPurpose,
  issue: IssueRow,
  project: ProjectRow,
): Promise<string> {
  const url = issueUrl(
    `${project.workspaceSlug}/${project.teamRef}`,
    project.key,
    issue.sequenceNumber,
  );
  if (purpose === 'qa') {
    return [
      `Test the change made for issue ${issue.identifier} (${url}), as its dev handoff says.`,
      '',
      ...skillLines(purpose),
      '',
      "VML's own tracker does not have this issue. So claim nothing and record nothing there, and",
      'start no batch: work in this session, and give your suggested verdict and its evidence here.',
    ].join('\n');
  }
  const pulls = await linkedPulls(issue.id);
  if (pulls.length === 0) {
    throw new HttpError(409, 'Link a pull request to this issue first', 'LABBY_NO_PULL_REQUEST');
  }
  return [
    `Review the change made for issue ${issue.identifier} (${url}) before its QA. The person who`,
    'started you made it.',
    '',
    'Its pull requests:',
    ...pulls.map((pull) => `- ${pull}`),
    '',
    ...skillLines(purpose),
  ].join('\n');
}

async function linkedPulls(issueId: number): Promise<string[]> {
  const links = await listIssueDevelopmentLinks(issueId);
  return links
    .filter(({ kind }) => kind === 'pull_request')
    .map(({ url, repository, number }) => url ?? `${repository}#${number}`);
}
