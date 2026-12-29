import { type RefObject } from 'react';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { Attachment } from '@/lib/api/endpoints/attachments';
import type { IssueWithWatchers } from '@/lib/api/endpoints/issues';
import { usePermissions } from '@/hooks/usePermissions';
import { useProjectFeatures } from '@/hooks/useProjectFeatures';
import { IssueSectionExtras } from '@/cloud';
import IssueApprovals from './IssueApprovals';
import IssueSessionsPanel from '../sessions/IssueSessionsPanel';
import type { IssueAddTarget } from './IssueAddBar';
import IssueAttachmentsPanel from './IssueAttachmentsPanel';
import IssueChecklistsPanel from './IssueChecklistsPanel';
import IssueDevelopmentPanel from './IssueDevelopmentPanel';
import IssueDocumentsPanel from './IssueDocumentsPanel';
import IssueLinksPanel from './IssueLinksPanel';
import IssueSubtasksPanel from './IssueSubtasksPanel';
import IssueWorklogPanel from './IssueWorklogPanel';

// The collapsible sections under the written content: the person's agent sessions, which show
// for whoever may start one, the ones of the add bar in its order, then those a build adds. The
// others show only when they have something in them or are being added to; what is being added is
// held by the issue detail, which renders the add bar as well.
export default function IssueDetailSections({
  project,
  issue,
  adding,
  onAddingChange,
  fileInput,
  onInsertAttachment,
}: {
  project: ProjectDetail;
  issue: IssueWithWatchers;
  adding: IssueAddTarget | null;
  onAddingChange: (adding: IssueAddTarget | null) => void;
  fileInput: RefObject<HTMLInputElement | null>;
  onInsertAttachment: (attachment: Attachment) => void;
}) {
  const permissions = usePermissions(project);
  const features = useProjectFeatures();
  const canEdit = permissions.can('work_items', 'edit');

  return (
    <>
      <IssueSessionsPanel project={project} issue={issue} />

      <IssueAttachmentsPanel
        issueId={issue.id}
        fileInput={fileInput}
        onInsert={onInsertAttachment}
        readOnly={!canEdit}
      />

      {features.documents && (
        <IssueDocumentsPanel
          projectKey={project.project.ref}
          issueId={issue.id}
          canRead={permissions.can('documents', 'read')}
          canLink={canEdit && permissions.can('documents', 'edit')}
          adding={adding?.section === 'documents'}
          onAddingChange={(on) => onAddingChange(on ? { section: 'documents' } : null)}
        />
      )}

      {features.subtasks && (
        <IssueSubtasksPanel
          project={project}
          issue={issue}
          adding={adding?.section === 'subtasks' ? adding.mode : null}
          onAddingChange={(mode) => onAddingChange(mode ? { section: 'subtasks', mode } : null)}
        />
      )}

      {features.checklists && (
        <IssueChecklistsPanel
          issue={issue}
          adding={adding?.section === 'checklists'}
          onAddingChange={(on) => onAddingChange(on ? { section: 'checklists' } : null)}
        />
      )}

      <IssueLinksPanel
        project={project}
        issue={issue}
        adding={adding?.section === 'links' ? adding : null}
        onAddingChange={(link) => onAddingChange(link ? { section: 'links', ...link } : null)}
      />

      <IssueDevelopmentPanel
        issueId={issue.id}
        identifier={issue.identifier}
        issueTitle={issue.title}
        links={issue.development ?? []}
        canEdit={canEdit}
        canManage={canEdit && permissions.can('repositories', 'edit')}
        adding={adding?.section === 'development' ? adding.mode : null}
        onAddingChange={(mode) => onAddingChange(mode ? { section: 'development', mode } : null)}
      />

      {features.timeLogging && (
        <IssueWorklogPanel
          project={project}
          issue={issue}
          adding={adding?.section === 'worklog'}
          onAddingChange={(on) => onAddingChange(on ? { section: 'worklog' } : null)}
        />
      )}

      <IssueApprovals issueId={issue.id} />

      <IssueSectionExtras project={project} issue={issue} />
    </>
  );
}
