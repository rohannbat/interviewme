import { Message } from '../types';
import LoadingDots from './LoadingDots';

interface Props {
  message: Message;
  isStreaming?: boolean;
}

export default function ChatMessage({ message, isStreaming }: Props) {
  const isInterviewer = message.role === 'assistant';

  return (
    <div className={`flex gap-3 ${isInterviewer ? '' : 'flex-row-reverse'}`}>
      {/* Avatar */}
      <div
        className={`flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-sm font-semibold
          ${isInterviewer ? 'bg-blue-600 text-white' : 'bg-slate-300 text-slate-700'}`}
      >
        {isInterviewer ? 'I' : 'Y'}
      </div>

      {/* Bubble */}
      <div
        className={`max-w-[75%] rounded-2xl px-4 py-3 text-sm leading-relaxed
          ${isInterviewer
            ? 'bg-white border border-slate-200 text-slate-800 rounded-tl-sm shadow-sm'
            : 'bg-blue-600 text-white rounded-tr-sm'
          }`}
      >
        {isStreaming && message.content === '' ? (
          <LoadingDots />
        ) : (
          <p className="whitespace-pre-wrap">{message.content}</p>
        )}
      </div>
    </div>
  );
}
