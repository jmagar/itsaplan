import { useRef } from 'react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { ChatRequest } from '@/context/shellContext';
import { cn } from '@/lib/utils';
import { useIsMobile } from '@/hooks/use-mobile';
import { useElementWidth } from '@/hooks/useElementWidth';
import type { SidePanelState, SidePanelTab } from '@/hooks/useSidePanel';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import SidePanel from '@/components/layout/SidePanel';
import { useAgentSessions } from '@/context/agentSessionsContext';
import { useChatSide } from '@/hooks/useChatSide';
import ChatSideSwitch from '@/components/layout/ChatSideSwitch';
import SidePanelHeader from '@/components/layout/SidePanelHeader';

// Their code, like their data, waits for the first open.
const ChatPanelBody = dynamic(() =>
  import('@/features/ai-chat/components/panel/ChatPanelBody').then((mod) => mod.ChatPanelBody),
);
const LabbyChats = dynamic(() => import('@/features/agent-sessions/LabbyChats'));
const RunnerQueuePanel = dynamic(() => import('@/features/runner-queue/RunnerQueuePanel'));

// The project's agents in the side panel: the chat with them and their runs, a tab each.
// The Shell mounts it for every project page, so it survives a move to a different page.
// On the home page (no project) it holds the agents and the runs of the workspace.
export default function AgentsPanel({
  project,
  projectKey,
  panel,
  onClose,
  chatRequest,
  onChatRequestHandled,
  runId,
  onOpenRun,
}: {
  project: ProjectDetail | null;
  projectKey: string | null;
  panel: SidePanelState;
  onClose: () => void;
  // A chat a page asked for: the chat starts it and reports back.
  chatRequest: ChatRequest | null;
  onChatRequestHandled: () => void;
  runId: number | null;
  onOpenRun: (runId: number | null) => void;
}) {
  const t = useTranslations('nav');
  const tChat = useTranslations('aiChat');
  const row = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const room = useElementWidth(row) - panel.width;
  const isMobile = useIsMobile();
  const wide = panel.fullscreen && !isMobile;

  // Someone who connected their Labby chats with its agents here, too.
  const hasLabby = useAgentSessions() !== null;
  const { side, setSide } = useChatSide(chatRequest !== null);
  const onLabby = hasLabby && side === 'labby';

  // The chat loads the agents, the sessions and their transcripts, so it waits for the
  // first open: a chat nobody opens costs no requests. Once mounted it stays, hidden, so
  // its sessions are kept and a reply running in one goes on.
  const chatOpened = useRef(false);
  if (panel.open && panel.tab === 'chat') chatOpened.current = true;
  const labbyOpened = useRef(false);
  if (!hasLabby) labbyOpened.current = false;
  else if (onLabby && chatOpened.current) labbyOpened.current = true;

  return (
    <>
      <div ref={row} aria-hidden className="pointer-events-none absolute inset-x-0 top-0" />
      <SidePanel
        ref={panelRef}
        label={t('agentsPanel')}
        resizeLabel={tChat('resizePanel')}
        open={panel.open}
        mode={panel.mode}
        fullscreen={panel.fullscreen}
        width={panel.width}
        onWidthChange={panel.setWidth}
      >
        <Tabs
          value={panel.tab}
          onValueChange={(tab) => panel.show(tab as SidePanelTab)}
          className="min-h-0 flex-1 gap-0"
        >
          <SidePanelHeader
            projectRef={project?.project.ref ?? null}
            panel={panel}
            onClose={onClose}
          />
          <TabsContent
            value="chat"
            forceMount
            className="flex min-h-0 flex-col data-[state=inactive]:hidden"
          >
            {chatOpened.current && (
              <>
                {hasLabby && <ChatSideSwitch side={side} onChange={setSide} />}
                {/* Kept as it is while the other one shows, like the chat behind the runs. */}
                <div className={cn('flex min-h-0 flex-1 flex-col', onLabby && 'hidden')}>
                  <ChatPanelBody
                    projectKey={projectKey}
                    wide={wide}
                    chatRequest={chatRequest}
                    onChatRequestHandled={onChatRequestHandled}
                  />
                </div>
                {labbyOpened.current && (
                  <div className={cn('flex min-h-0 flex-1 flex-col', !onLabby && 'hidden')}>
                    <LabbyChats
                      project={project && { ref: project.project.ref, name: project.project.name }}
                    />
                  </div>
                )}
              </>
            )}
          </TabsContent>
          <TabsContent value="runs" className="flex min-h-0 flex-col">
            {panel.open && (
              <RunnerQueuePanel
                key={projectKey}
                panelRef={panelRef}
                projectRef={project?.project.ref ?? null}
                wide={wide}
                room={room}
                runId={runId}
                onOpenRun={onOpenRun}
              />
            )}
          </TabsContent>
        </Tabs>
      </SidePanel>
    </>
  );
}
