import { Chat } from '@ai-sdk/react';
import { DirectChatTransport, ToolLoopAgent, isStepCount, tool } from 'ai';
import { z } from 'zod';
import { languageModel } from '../../shared/src/chat/model.js';
import { instructionPrompt } from './prompt.js';
import { interpreter } from './interpreter.js';

const settings = { maxSteps: 12, temperature: 0.2 };

export function createConversation(page, entry, onFinish) {
  const instructions = instructionPrompt(page);
  const python = interpreter(page.csv);
  const agent = new ToolLoopAgent({
    model: languageModel(entry), instructions,
    temperature: settings.temperature, stopWhen: isStepCount(settings.maxSteps),
    tools: {
      python: tool({
        description: 'Execute Python with pandas and NumPy. Files and variables persist within this conversation. Print results or end with an expression. No network access.',
        inputSchema: z.object({ code: z.string().min(1) }),
        execute: ({ code }, { abortSignal }) => python.run(code, abortSignal),
      }),
    },
  });
  let steps = [];
  const transport = new DirectChatTransport({
    agent,
    messageMetadata({ part }) {
      if (part.type === 'start') steps = [];
      if (part.type === 'finish-step') {
        steps.push(part.usage);
        return { steps: [...steps] };
      }
      if (part.type === 'finish') return { totalUsage: part.totalUsage };
    },
  });
  const chat = new Chat({ transport, onFinish });
  chat.instructions = instructions;
  chat.dispose = python.dispose;
  return chat;
}

export function conversationTrace(page, model, messages, chat) {
  return {
    dashboard: page.dashboard.site + '/' + page.dashboard.slug,
    revision: page.revision, snapshotDate: page.snapshotDate,
    model, settings, instructions: chat.instructions, messages,
  };
}
