import { Chat } from '@ai-sdk/react';
import { createVacpChatTransport, defaultVacpAgentInstructions, vacpAgentDefaults } from '@ethivia/vacp-ai';
import { languageModel } from '../../../shared/src/chat/model.js';

// The authors' defaults, with more steps for the evaluation, since observe
// and progress calls take steps of their own.
const settings = { ...vacpAgentDefaults, maxSteps: 12 };

// The authors' instructions, plus what a developer would say about the data,
// in the words that Lumos uses.
const instructions = defaultVacpAgentInstructions +
  ' Temporal fields contain Unix milliseconds. Interpret dates in Europe/Berlin.';

// VACP declares the params field of vacp_execute without a type, and its
// actions accept only an object, so models of every provider can send it as a
// JSON string (Claude models always did). Decode only objects at dispatch,
// keeping the model's original call in chat.
function paramsBridge(runtime) {
  return {
    ...runtime,
    execute(call, options) {
      if (typeof call.params === 'string') {
        let params;
        try { params = JSON.parse(call.params); } catch { /* Leave invalid input to VACP. */ }
        if (params && typeof params === 'object' && !Array.isArray(params)) {
          call = { ...call, params };
        }
      }
      return runtime.execute(call, options);
    },
  };
}

function createSession(runtime, entry) {
  const model = languageModel(entry);
  const bridge = paramsBridge(runtime);
  const { agent, transport } = createVacpChatTransport({ runtime: bridge, model, instructions, maxSteps: settings.maxSteps });
  // useChat merges metadata for successive steps. Retain every usage record
  // from the official transport in the exported conversation as well.
  return {
    agent,
    transport: {
      ...transport,
      async sendMessages(options) {
        const stream = await transport.sendMessages(options);
        const steps = [];
        return stream.pipeThrough(new TransformStream({
          transform(chunk, controller) {
            if (chunk.messageMetadata?.stepUsage) {
              steps.push(chunk.messageMetadata.stepUsage);
              chunk = { ...chunk, messageMetadata: { ...chunk.messageMetadata, steps: [...steps] } };
            }
            controller.enqueue(chunk);
          },
        }));
      },
    },
  };
}

// Both callers submit through the same AI SDK chat, including the streaming
// model adapter, VACP tools, context handling and usage metadata.
export function createConversation(runtime, entry, onFinish) {
  const { transport } = createSession(runtime, entry);
  return new Chat({ transport, onFinish });
}

export function conversationTrace(page, model, messages) {
  return {
    dashboard: page.dashboard.site + '/' + page.dashboard.slug,
    revision: page.revision,
    snapshotDate: page.snapshotDate,
    model,
    settings: { ...settings },
    instructions,
    messages,
  };
}
