import { useRef, useState } from 'react';
import type { ChatProject } from './components/chats/ChatSubject';
import ChatScreen from './components/chats/ChatScreen';
import ChatsHome from './components/chats/ChatsHome';

// The person's chats with the agents of their Labby, in the side panel: the open one, or the
// start of a new one over the list of the others.
export default function LabbyChats({ project }: { project: ChatProject | null }) {
  const [openId, setOpenId] = useState<number | null>(null);
  // What is typed and not sent yet, by chat.
  const drafts = useRef(new Map<string, string>()).current;
  const back = () => setOpenId(null);
  return (
    <div className="session-frame @container/session relative isolate flex min-h-0 flex-1 flex-col bg-rail">
      {openId === null ? (
        <ChatsHome project={project} drafts={drafts} onOpen={setOpenId} />
      ) : (
        <ChatScreen key={openId} sessionId={openId} drafts={drafts} onBack={back} />
      )}
    </div>
  );
}
